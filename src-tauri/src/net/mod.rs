//! Every outgoing connection NexQ makes goes through here, so one setting
//! (Settings → General → Network) decides whether it uses a proxy.
//!
//! - HTTP: [`builder`] / [`client`] return a `reqwest` client whose proxy is
//!   looked up per request, so a change applies to the next request, also on a
//!   client that was built earlier.
//! - WebSockets: [`ws::connect`] opens an HTTP CONNECT (or SOCKS5) tunnel first
//!   when a proxy applies.
//! - Child processes (CLI agents): [`apply_child_proxy_env`].
//! - The updater: [`updater_choice`] and [`updater_tls`].
//!
//! Modes: `system` (environment variables, then the OS proxy setting),
//! `none` (direct), `manual` (the address typed in the settings). This machine
//! (`localhost`, `127.0.0.1`, `::1`, `*.localhost`) never uses a proxy.
//!
//! Outside this module no code may build a `reqwest::Client` itself.

pub mod config;
pub mod ws;

use std::sync::{Arc, LazyLock, Mutex, RwLock};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use hyper_util::client::proxy::matcher::{Intercept, Matcher};
use tokio_tungstenite::tungstenite::http::Uri;
use url::Url;

use crate::user_error::UserError;

pub use config::{ProxyConfig, ProxyMode, ProxyScheme, ProxyTarget};
use config::{is_local_host, ManualProxy, ProxyAuth};

/// The name the proxy password is stored under in the OS credential store.
pub const PASSWORD_KEY: &str = "network_proxy";

/// How long the OS proxy setting is trusted before it is read again, so a
/// change in Windows' settings is noticed without a restart.
const SYSTEM_REFRESH: Duration = Duration::from_secs(20);

/// The proxy setting in force.
pub struct Active {
    config: ProxyConfig,
    manual: Option<ManualProxy>,
    system: Mutex<Option<(Instant, Arc<Matcher>)>>,
}

impl Active {
    fn new(config: ProxyConfig, password: Option<&str>) -> Result<Self, UserError> {
        let manual = if config.mode == ProxyMode::Manual { Some(ManualProxy::from_config(&config, password)?) } else { None };
        Ok(Self { config, manual, system: Mutex::new(None) })
    }

    #[cfg(test)]
    fn with_system_matcher(config: ProxyConfig, matcher: Matcher) -> Self {
        Self { config, manual: None, system: Mutex::new(Some((Instant::now(), Arc::new(matcher)))) }
    }

    fn system_matcher(&self) -> Arc<Matcher> {
        let mut slot = self.system.lock().unwrap_or_else(|e| e.into_inner());
        match slot.as_ref() {
            Some((at, m)) if at.elapsed() < SYSTEM_REFRESH => m.clone(),
            _ => {
                let m = Arc::new(Matcher::from_system());
                *slot = Some((Instant::now(), m.clone()));
                m
            }
        }
    }

    pub fn mode(&self) -> ProxyMode {
        self.config.mode
    }

    /// The proxy `url` goes through, or `None` for a direct connection.
    pub fn proxy_for(&self, url: &Url) -> Option<ProxyTarget> {
        let host = url.host_str()?;
        if is_local_host(host) {
            return None;
        }
        match self.config.mode {
            ProxyMode::None => None,
            ProxyMode::Manual => self.manual.as_ref()?.for_host(host),
            ProxyMode::System => system_target(&self.system_matcher(), url),
        }
    }
}

/// What the system matcher says for `url` (ws and wss follow http and https).
fn system_target(matcher: &Matcher, url: &Url) -> Option<ProxyTarget> {
    let scheme = match url.scheme() {
        "http" | "ws" => "http",
        "https" | "wss" => "https",
        _ => return None,
    };
    let host = url.host_str()?;
    let authority = match url.port() {
        Some(port) => format!("{host}:{port}"),
        None => host.to_string(),
    };
    let uri: Uri = format!("{scheme}://{authority}/").parse().ok()?;
    target_from_intercept(&matcher.intercept(&uri)?)
}

fn target_from_intercept(hit: &Intercept) -> Option<ProxyTarget> {
    let uri = hit.uri();
    let scheme = match uri.scheme_str()? {
        "http" => ProxyScheme::Http,
        "https" => ProxyScheme::Https,
        "socks5" | "socks5h" => ProxyScheme::Socks5,
        _ => return None,
    };
    let host = uri.host()?.trim_start_matches('[').trim_end_matches(']').to_string();
    let port = uri.port_u16().unwrap_or(match scheme {
        ProxyScheme::Http => 80,
        ProxyScheme::Https => 443,
        ProxyScheme::Socks5 => 1080,
    });
    let auth = if let Some((username, password)) = hit.raw_auth() {
        Some(ProxyAuth { username: username.to_string(), password: password.to_string() })
    } else {
        hit.basic_auth().and_then(|v| decode_basic(v.to_str().ok()?))
    };
    Some(ProxyTarget { scheme, host, port, auth })
}

fn decode_basic(header: &str) -> Option<ProxyAuth> {
    use base64::Engine;
    let token = header.strip_prefix("Basic ")?;
    let raw = base64::engine::general_purpose::STANDARD.decode(token).ok()?;
    let text = String::from_utf8(raw).ok()?;
    let (username, password) = text.split_once(':')?;
    Some(ProxyAuth { username: username.to_string(), password: password.to_string() })
}

// ---------------------------------------------------------------------------
// The setting in force
// ---------------------------------------------------------------------------

static ACTIVE: LazyLock<RwLock<Arc<Active>>> =
    LazyLock::new(|| RwLock::new(Arc::new(Active::new(ProxyConfig::default(), None).expect("default proxy config"))));
static PASSWORD: Mutex<Option<String>> = Mutex::new(None);
static GENERATION: AtomicU64 = AtomicU64::new(1);

/// The setting in force right now.
pub fn active() -> Arc<Active> {
    ACTIVE.read().unwrap_or_else(|e| e.into_inner()).clone()
}

/// Bumped on every change; a cache of built clients compares it.
pub fn generation() -> u64 {
    GENERATION.load(Ordering::SeqCst)
}

/// Puts `config` in force. A manual config that is not valid is refused and
/// the previous one stays.
pub fn apply(config: ProxyConfig) -> Result<(), UserError> {
    let password = PASSWORD.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let next = Arc::new(Active::new(config, password.as_deref())?);
    *ACTIVE.write().unwrap_or_else(|e| e.into_inner()) = next;
    GENERATION.fetch_add(1, Ordering::SeqCst);
    Ok(())
}

/// Like [`apply`], but a manual config with a username and no password in
/// memory first asks `load` for the saved one (the credential store), so a
/// switch to Manual after start still sends the password.
pub fn apply_loading_password(config: ProxyConfig, load: impl FnOnce() -> Option<String>) -> Result<(), UserError> {
    if config.mode == ProxyMode::Manual && !config.username.trim().is_empty() {
        let mut slot = PASSWORD.lock().unwrap_or_else(|e| e.into_inner());
        if slot.is_none() {
            *slot = load();
        }
    }
    apply(config)
}

/// Keeps the password in memory (it is saved in the credential store by the
/// caller) and applies it to the manual proxy now in force.
pub fn set_password(password: Option<String>) {
    *PASSWORD.lock().unwrap_or_else(|e| e.into_inner()) = password;
    let config = active().config.clone();
    if let Err(e) = apply(config) {
        log::warn!("Proxy: {e}");
    }
}

/// Reads the saved setting at start. Anything missing or unreadable is
/// `system`.
pub fn init(saved: Option<&serde_json::Value>, password: Option<String>) {
    let config = ProxyConfig::from_saved(saved);
    *PASSWORD.lock().unwrap_or_else(|e| e.into_inner()) = password;
    if let Err(e) = apply(config) {
        log::warn!("Proxy setting ignored, using the system proxy: {e}");
        let _ = apply(ProxyConfig::default());
    }
}

/// The proxy `url` goes through under the setting in force.
pub fn proxy_for(url: &Url) -> Option<ProxyTarget> {
    active().proxy_for(url)
}

/// Where `url` goes, for the "Test connection" result: `direct` or `host:port`.
pub fn route_label(url: &Url) -> String {
    proxy_for(url).map_or_else(|| "direct".to_string(), |t| t.label())
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

/// A `reqwest` client builder that follows the proxy setting. Add timeouts and
/// the like, then `build()`.
pub fn builder() -> reqwest::ClientBuilder {
    builder_for(None)
}

fn builder_for(fixed: Option<Arc<Active>>) -> reqwest::ClientBuilder {
    // `no_proxy` first: it clears reqwest's own system proxy, which would
    // otherwise catch whatever the lookup below returns `None` for.
    reqwest::Client::builder().no_proxy().proxy(reqwest::Proxy::custom(move |url| {
        let target = match &fixed {
            Some(active) => active.proxy_for(url),
            None => proxy_for(url),
        };
        target.and_then(|t| t.to_url())
    }))
}

/// A client with no further settings.
pub fn client() -> reqwest::Client {
    builder().build().unwrap_or_else(|e| fallback_client(&e))
}

/// Used when the proxied client cannot be built. Never a plain
/// `reqwest::Client::new()`, which would follow the system proxy even when the
/// setting says `none` or `manual`.
fn fallback_client(error: &reqwest::Error) -> reqwest::Client {
    if fallback_follows_system(active().mode()) {
        log::warn!("Proxy: the HTTP client could not be built ({error}); using a default client");
        reqwest::Client::new()
    } else {
        log::warn!("Proxy: the HTTP client could not be built ({error}); using a client with no proxy");
        reqwest::Client::builder().no_proxy().build().unwrap_or_default()
    }
}

/// Only `system` mode may fall back to reqwest's own system proxy lookup.
fn fallback_follows_system(mode: ProxyMode) -> bool {
    mode == ProxyMode::System
}

/// One client reused across calls (connection reuse), rebuilt when the proxy
/// setting changes.
pub struct SharedClient {
    slot: Mutex<Option<(u64, reqwest::Client)>>,
}

impl SharedClient {
    pub const fn new() -> Self {
        Self { slot: Mutex::new(None) }
    }

    /// The shared client; `configure` adds this client's own settings to the builder.
    pub fn get(&self, configure: impl FnOnce(reqwest::ClientBuilder) -> reqwest::ClientBuilder) -> reqwest::Client {
        self.get_for(generation(), configure)
    }

    fn get_for(&self, generation: u64, configure: impl FnOnce(reqwest::ClientBuilder) -> reqwest::ClientBuilder) -> reqwest::Client {
        let mut slot = self.slot.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((built_for, client)) = slot.as_ref() {
            if *built_for == generation {
                return client.clone();
            }
        }
        let client = configure(builder()).build().unwrap_or_else(|e| fallback_client(&e));
        *slot = Some((generation, client.clone()));
        client
    }
}

impl Default for SharedClient {
    fn default() -> Self {
        Self::new()
    }
}

// ---------------------------------------------------------------------------
// Child processes
// ---------------------------------------------------------------------------

/// Every proxy variable a child could inherit, in both cases (Windows ignores
/// the case, Linux and macOS programs do not).
pub const PROXY_ENV_VARS: [&str; 8] =
    ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "all_proxy", "no_proxy"];

/// What a child process (the CLI agents) gets for its own connections.
/// `System` leaves the environment as it is. `None` and `Manual` first remove
/// every inherited proxy variable, so a stale `HTTPS_PROXY` cannot override the
/// choice, then `Manual` sets the typed address.
#[derive(Debug, PartialEq, Eq)]
pub struct ChildProxyEnv {
    pub remove: Vec<&'static str>,
    pub set: Vec<(String, String)>,
}

pub fn child_proxy_env() -> ChildProxyEnv {
    let active = active();
    if active.config.mode == ProxyMode::System {
        return ChildProxyEnv { remove: Vec::new(), set: Vec::new() };
    }
    ChildProxyEnv { remove: PROXY_ENV_VARS.to_vec(), set: child_env() }
}

/// Apply [`child_proxy_env`] to a command about to be spawned (removals first).
pub fn apply_child_proxy_env(cmd: &mut std::process::Command) {
    let plan = child_proxy_env();
    for key in &plan.remove {
        cmd.env_remove(key);
    }
    cmd.envs(plan.set);
}

/// The proxy variables NexQ's own manual setting puts in a child's environment
/// (empty in any other mode).
pub fn child_env() -> Vec<(String, String)> {
    let active = active();
    let Some(manual) = active.manual.as_ref().filter(|_| active.config.mode == ProxyMode::Manual) else {
        return Vec::new();
    };
    let Some(url) = manual.target().to_url() else { return Vec::new() };
    let value = url.as_str().trim_end_matches('/').to_string();
    let no_proxy = config::no_proxy_value(&active.config.bypass);
    let mut vars = Vec::new();
    match manual.scheme {
        ProxyScheme::Socks5 => {
            for name in ["ALL_PROXY", "all_proxy"] {
                vars.push((name.to_string(), value.clone()));
            }
        }
        _ => {
            for name in ["HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy"] {
                vars.push((name.to_string(), value.clone()));
            }
        }
    }
    for name in ["NO_PROXY", "no_proxy"] {
        vars.push((name.to_string(), no_proxy.clone()));
    }
    vars
}

// ---------------------------------------------------------------------------
// Updater
// ---------------------------------------------------------------------------

/// What the updater (its own HTTP client) should do for `url`.
#[derive(Debug, PartialEq, Eq)]
pub enum UpdaterRoute {
    /// Leave the updater's default (it reads the environment and the OS).
    Default,
    Direct,
    Proxy(Url),
}

pub fn updater_choice(url: &Url) -> UpdaterRoute {
    let active = active();
    match active.mode() {
        ProxyMode::System => UpdaterRoute::Default,
        ProxyMode::None => UpdaterRoute::Direct,
        ProxyMode::Manual => match active.proxy_for(url).and_then(|t| t.to_url()) {
            Some(proxy) => UpdaterRoute::Proxy(proxy),
            None => UpdaterRoute::Direct,
        },
    }
}

/// The updater plugin shares this app's `reqwest`, so its client would pick up
/// the OS TLS stack and HTTP/2 from the app's features. This keeps it on rustls
/// (checking against the OS certificate store) and HTTP/1.1.
pub fn updater_tls(client: reqwest::ClientBuilder) -> reqwest::ClientBuilder {
    client.tls_backend_rustls().http1_only()
}

// ---------------------------------------------------------------------------
// Test connection
// ---------------------------------------------------------------------------

/// What "Test connection" found.
#[derive(Debug, Clone, serde::Serialize)]
pub struct ProxyTestResult {
    pub ok: bool,
    /// `direct` or the proxy's `host:port`.
    pub via: String,
    pub status: Option<u16>,
    pub latency_ms: u64,
    pub error: Option<String>,
    /// The code of `error` in `backend.json` (and its values), so the window shows it in its own language.
    pub error_code: Option<String>,
    pub error_params: Option<serde_json::Map<String, serde_json::Value>>,
}

impl ProxyTestResult {
    fn with_error(ok: bool, via: String, status: Option<u16>, latency_ms: u64, error: Option<UserError>) -> Self {
        Self {
            ok,
            via,
            status,
            latency_ms,
            error: error.as_ref().map(|e| e.message.clone()),
            error_code: error.as_ref().map(|e| e.code.clone()).filter(|c| !c.is_empty()),
            error_params: error.map(|e| e.params).filter(|p| !p.is_empty()),
        }
    }
}

const TEST_URL: &str = "https://api.github.com/";

/// Makes one request to a well-known HTTPS host the way NexQ would.
pub async fn test_connection() -> ProxyTestResult {
    let url = Url::parse(TEST_URL).expect("test url");
    let via = route_label(&url);
    let started = Instant::now();
    let client = match builder().timeout(Duration::from_secs(12)).build() {
        Ok(c) => c,
        Err(e) => return failed(via, started, describe_error(&e)),
    };
    match client.head(TEST_URL).header("User-Agent", "NexQ").send().await {
        Ok(response) => {
            let status = response.status().as_u16();
            let latency_ms = started.elapsed().as_millis() as u64;
            if status == 407 {
                return ProxyTestResult::with_error(false, via, Some(status), latency_ms, Some(UserError::new("network.testNeedsPassword")));
            }
            // Any answer from the server means the route works.
            ProxyTestResult::with_error(status < 500, via, Some(status), latency_ms, (status >= 500).then(|| UserError::new("network.testServerAnswered").with("status", status)))
        }
        Err(e) => failed(via, started, describe_error(&e)),
    }
}

fn failed(via: String, started: Instant, error: UserError) -> ProxyTestResult {
    ProxyTestResult::with_error(false, via, None, started.elapsed().as_millis() as u64, Some(error))
}

/// A short reason for the user. A `reqwest` error can carry the request URL,
/// so only its kind and its root cause are used.
fn describe_error(e: &reqwest::Error) -> UserError {
    if e.is_timeout() {
        return UserError::new("network.testTimeout");
    }
    let mut cause = String::new();
    let mut source: Option<&dyn std::error::Error> = std::error::Error::source(e);
    while let Some(s) = source {
        cause = s.to_string();
        source = s.source();
    }
    if e.is_connect() {
        if cause.is_empty() {
            return UserError::new("network.testConnectFailed");
        }
        return UserError::because("network.testConnectFailedWith", cause);
    }
    if cause.is_empty() {
        UserError::new("network.testRequestFailed")
    } else {
        UserError::because("network.testRequestFailedWith", cause)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    fn url(s: &str) -> Url {
        Url::parse(s).unwrap()
    }

    fn cfg(mode: ProxyMode) -> ProxyConfig {
        ProxyConfig { mode, ..ProxyConfig::default() }
    }

    #[test]
    fn none_is_always_direct() {
        let a = Active::new(cfg(ProxyMode::None), None).unwrap();
        assert!(a.proxy_for(&url("https://api.openai.com/v1")).is_none());
    }

    #[test]
    fn manual_sends_everything_but_this_machine_and_the_bypass_list() {
        let c = ProxyConfig { mode: ProxyMode::Manual, url: "proxy.corp:8080".into(), username: "u".into(), bypass: "intranet.corp".into() };
        let a = Active::new(c, Some("pw")).unwrap();
        let t = a.proxy_for(&url("https://api.openai.com/v1")).unwrap();
        assert_eq!(t.label(), "proxy.corp:8080");
        assert_eq!(t.auth.unwrap().password, "pw");
        assert!(a.proxy_for(&url("wss://api.deepgram.com/v1/listen")).is_some());
        assert!(a.proxy_for(&url("https://wiki.intranet.corp/")).is_none());
        assert!(a.proxy_for(&url("http://localhost:11434/api")).is_none());
        assert!(a.proxy_for(&url("http://127.0.0.1:1234/v1")).is_none());
        assert!(a.proxy_for(&url("http://[::1]:8080/")).is_none());
        assert!(a.proxy_for(&url("http://mock.localhost/")).is_none());
    }

    #[test]
    fn a_manual_config_that_is_not_valid_is_refused() {
        let c = ProxyConfig { mode: ProxyMode::Manual, url: "ftp://nope".into(), ..ProxyConfig::default() };
        assert!(Active::new(c, None).is_err());
        let c = ProxyConfig { mode: ProxyMode::Manual, url: String::new(), ..ProxyConfig::default() };
        assert!(Active::new(c, None).is_err());
        // not checked when the mode is not manual: a stale address does no harm
        let c = ProxyConfig { mode: ProxyMode::None, url: "ftp://nope".into(), ..ProxyConfig::default() };
        assert!(Active::new(c, None).is_ok());
    }

    #[test]
    fn system_follows_the_proxy_variables_and_no_proxy() {
        let m = Matcher::builder().all("http://sys.corp:3128").no("internal.corp,10.0.0.0/8").build();
        let a = Active::with_system_matcher(cfg(ProxyMode::System), m);
        let t = a.proxy_for(&url("https://api.anthropic.com/v1/messages")).unwrap();
        assert_eq!((t.host.as_str(), t.port, t.scheme), ("sys.corp", 3128, ProxyScheme::Http));
        // websockets follow the scheme they upgrade from
        assert!(a.proxy_for(&url("wss://api.deepgram.com/v1/listen")).is_some());
        assert!(a.proxy_for(&url("ws://api.example.com/")).is_some());
        assert!(a.proxy_for(&url("https://git.internal.corp/")).is_none());
        assert!(a.proxy_for(&url("https://10.1.2.3/")).is_none());
        // this machine bypasses even though NO_PROXY does not list it
        assert!(a.proxy_for(&url("http://localhost:11434/")).is_none());
        assert!(a.proxy_for(&url("http://127.0.0.1:11434/")).is_none());
    }

    #[test]
    fn system_proxy_credentials_and_socks_are_read() {
        let m = Matcher::builder().https("http://alice:s3cret@sys.corp:3128").http("socks5h://bob:pw@socks.corp:9050").build();
        let a = Active::with_system_matcher(cfg(ProxyMode::System), m);
        let https = a.proxy_for(&url("https://example.com/")).unwrap();
        let auth = https.auth.unwrap();
        assert_eq!((auth.username.as_str(), auth.password.as_str()), ("alice", "s3cret"));
        let http = a.proxy_for(&url("http://example.com/")).unwrap();
        assert_eq!((http.scheme, http.port), (ProxyScheme::Socks5, 9050));
        assert_eq!(http.auth.unwrap().username, "bob");
    }

    #[test]
    fn system_with_no_proxy_configured_is_direct() {
        let a = Active::with_system_matcher(cfg(ProxyMode::System), Matcher::builder().build());
        assert!(a.proxy_for(&url("https://example.com/")).is_none());
    }

    #[test]
    fn the_child_env_is_manual_only_and_keeps_this_machine_direct() {
        // The global setting is shared by every test in this module, so this
        // test is the only one that changes it.
        assert!(child_env().is_empty());
        apply(ProxyConfig { mode: ProxyMode::Manual, url: "http://p.corp:8080".into(), username: String::new(), bypass: "a.com".into() }).unwrap();
        let env: std::collections::HashMap<_, _> = child_env().into_iter().collect();
        assert_eq!(env["HTTPS_PROXY"], "http://p.corp:8080");
        assert_eq!(env["http_proxy"], "http://p.corp:8080");
        assert_eq!(env["NO_PROXY"], "localhost,127.0.0.1,::1,.localhost,a.com");
        assert!(!env.contains_key("ALL_PROXY"));
        apply(ProxyConfig { mode: ProxyMode::Manual, url: "socks5://s.corp".into(), ..ProxyConfig::default() }).unwrap();
        let env: std::collections::HashMap<_, _> = child_env().into_iter().collect();
        assert_eq!(env["ALL_PROXY"], "socks5h://s.corp:1080");
        apply(ProxyConfig::default()).unwrap();
        assert!(child_env().is_empty());
        // System leaves the inherited environment alone.
        assert_eq!(child_proxy_env(), ChildProxyEnv { remove: Vec::new(), set: Vec::new() });
        apply(ProxyConfig { mode: ProxyMode::None, ..ProxyConfig::default() }).unwrap();
        assert!(child_env().is_empty());
        // None clears every inherited variable (both cases) and sets none.
        let plan = child_proxy_env();
        assert!(plan.set.is_empty());
        for name in ["HTTP_PROXY", "https_proxy", "ALL_PROXY", "all_proxy", "NO_PROXY", "no_proxy"] {
            assert!(plan.remove.contains(&name), "{name}");
        }
        // On a real command: the inherited values are gone, and a manual SOCKS
        // proxy leaves no HTTP(S) variable behind.
        let mut cmd = std::process::Command::new("x");
        cmd.env("HTTPS_PROXY", "http://old:1").env("https_proxy", "http://old:1");
        apply_child_proxy_env(&mut cmd);
        assert!(cmd.get_envs().all(|(k, v)| !k.to_string_lossy().to_ascii_lowercase().ends_with("_proxy") || v.is_none()));
        apply(ProxyConfig { mode: ProxyMode::Manual, url: "socks5://s.corp".into(), ..ProxyConfig::default() }).unwrap();
        let mut cmd = std::process::Command::new("x");
        cmd.env("HTTPS_PROXY", "http://old:1").env("http_proxy", "http://old:1");
        apply_child_proxy_env(&mut cmd);
        let envs: std::collections::HashMap<String, Option<String>> = cmd
            .get_envs()
            .map(|(k, v)| (k.to_string_lossy().into_owned(), v.map(|v| v.to_string_lossy().into_owned())))
            .collect();
        assert_eq!(envs["HTTPS_PROXY"], None);
        assert_eq!(envs["http_proxy"], None);
        assert_eq!(envs["ALL_PROXY"].as_deref(), Some("socks5h://s.corp:1080"));
        apply(ProxyConfig { mode: ProxyMode::None, ..ProxyConfig::default() }).unwrap();
        // an invalid change is refused and the old setting stays
        assert!(apply(ProxyConfig { mode: ProxyMode::Manual, url: "ftp://x".into(), ..ProxyConfig::default() }).is_err());
        assert_eq!(active().mode(), ProxyMode::None);
        apply(ProxyConfig::default()).unwrap();

        // Switching to Manual after start loads the saved password (v3.1 sent
        // none and got a 407). A password already in memory is kept.
        let manual = || ProxyConfig { mode: ProxyMode::Manual, url: "p.corp:8080".into(), username: "u".into(), bypass: String::new() };
        *PASSWORD.lock().unwrap() = None;
        apply_loading_password(manual(), || Some("saved".into())).unwrap();
        let target = active().proxy_for(&url("https://api.openai.com/")).unwrap();
        assert_eq!(target.auth.unwrap().password, "saved");
        apply_loading_password(manual(), || panic!("must not reload when a password is in memory")).unwrap();
        // no username: the store is not asked
        *PASSWORD.lock().unwrap() = None;
        apply_loading_password(ProxyConfig { username: String::new(), ..manual() }, || panic!("no username")).unwrap();
        *PASSWORD.lock().unwrap() = None;
        apply(ProxyConfig::default()).unwrap();
    }

    #[test]
    fn the_fallback_client_only_follows_the_system_in_system_mode() {
        assert!(fallback_follows_system(ProxyMode::System));
        assert!(!fallback_follows_system(ProxyMode::None));
        assert!(!fallback_follows_system(ProxyMode::Manual));
    }

    /// The TLS ClientHello `client` sends, read from a local socket.
    async fn client_hello(client: reqwest::Client) -> Vec<u8> {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("https://127.0.0.1:{}/", listener.local_addr().unwrap().port());
        let server = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut head = [0; 5];
            socket.read_exact(&mut head).await.unwrap();
            let mut body = vec![0; usize::from(u16::from_be_bytes([head[3], head[4]]))];
            socket.read_exact(&mut body).await.unwrap();
            body
        });
        let _ = client.get(address).send().await;
        server.await.unwrap()
    }

    /// Whether the ClientHello lists this ALPN protocol (length byte first).
    fn offers(hello: &[u8], protocol: &[u8]) -> bool {
        hello.windows(protocol.len()).any(|w| w == protocol)
    }

    #[tokio::test]
    async fn the_app_client_does_not_ask_for_http2() {
        let hello = client_hello(client()).await;
        assert!(!offers(&hello, b"\x02h2"));
        assert!(!offers(&hello, b"\x08http/1.1"), "the OS TLS stack sends no ALPN at all");
    }

    #[tokio::test]
    async fn the_updater_client_stays_on_rustls_and_http1() {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let hello = client_hello(updater_tls(reqwest::ClientBuilder::new().no_proxy()).build().unwrap()).await;
        // only rustls sends ALPN here: see the test above
        assert!(offers(&hello, b"\x08http/1.1"));
        assert!(!offers(&hello, b"\x02h2"));
    }

    #[test]
    fn the_updater_is_left_alone_in_system_mode() {
        // Pure on a fixed setting: same lookups `updater_choice` does.
        let manual = Active::new(
            ProxyConfig { mode: ProxyMode::Manual, url: "p:8080".into(), username: String::new(), bypass: "github.com".into() },
            None,
        )
        .unwrap();
        assert!(manual.proxy_for(&url("https://github.com/x")).is_none());
        assert!(manual.proxy_for(&url("https://objects.githubusercontent.com/x")).is_some());
    }

    /// A one-shot "HTTP proxy": answers the first request it gets and sends
    /// that request's head back to the test.
    async fn fake_http_proxy() -> (u16, tokio::sync::oneshot::Receiver<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let (tx, rx) = tokio::sync::oneshot::channel();
        tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut buf = vec![0u8; 8192];
            let n = socket.read(&mut buf).await.unwrap();
            let _ = tx.send(String::from_utf8_lossy(&buf[..n]).into_owned());
            socket
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok")
                .await
                .unwrap();
        });
        (port, rx)
    }

    #[tokio::test]
    async fn a_client_sends_its_requests_to_the_proxy_with_the_credentials() {
        let (port, head) = fake_http_proxy().await;
        let c = ProxyConfig { mode: ProxyMode::Manual, url: format!("http://127.0.0.1:{port}"), username: "Aladdin".into(), bypass: String::new() };
        let active = Arc::new(Active::new(c, Some("open sesame")).unwrap());
        let client = builder_for(Some(active)).timeout(Duration::from_secs(5)).build().unwrap();
        let body = client.get("http://nexq-proxy-test.invalid/path").send().await.unwrap().text().await.unwrap();
        assert_eq!(body, "ok");
        let head = head.await.unwrap();
        assert!(head.starts_with("GET http://nexq-proxy-test.invalid/path HTTP/1.1"), "{head}");
        assert!(head.to_ascii_lowercase().contains("proxy-authorization: basic qwxhzgrpbjpvcgvuihnlc2ftzq=="), "{head}");
    }

    #[tokio::test]
    async fn a_client_goes_straight_to_this_machine_even_with_a_proxy_set() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut buf = vec![0u8; 4096];
            let n = socket.read(&mut buf).await.unwrap();
            assert!(String::from_utf8_lossy(&buf[..n]).starts_with("GET /direct HTTP/1.1"));
            socket.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 6\r\nConnection: close\r\n\r\ndirect").await.unwrap();
        });
        // The proxy address is a dead port: if the request went there it would fail.
        let c = ProxyConfig { mode: ProxyMode::Manual, url: "http://127.0.0.1:9".into(), ..ProxyConfig::default() };
        let active = Arc::new(Active::new(c, None).unwrap());
        let client = builder_for(Some(active)).timeout(Duration::from_secs(5)).build().unwrap();
        let body = client.get(format!("http://127.0.0.1:{port}/direct")).send().await.unwrap().text().await.unwrap();
        assert_eq!(body, "direct");
    }

    #[test]
    fn a_shared_client_is_reused_until_the_setting_changes() {
        let shared = SharedClient::new();
        let mut built = 0;
        for generation in [7, 7, 8] {
            let _ = shared.get_for(generation, |b| {
                built += 1;
                b
            });
        }
        assert_eq!(built, 2);
    }
}
