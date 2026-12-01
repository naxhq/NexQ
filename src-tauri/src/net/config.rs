//! The proxy setting and the pure rules that decide whether a connection uses
//! a proxy. No I/O here, so every rule is unit tested.
//!
//! The setting is saved by the webview in `config.json` (key `proxy`, without
//! the password) and pushed here; the password lives in the OS credential
//! store. A config saved by an older version has no `proxy` key and means
//! `system`.

use std::net::IpAddr;

use serde::{Deserialize, Serialize};
use url::Url;

/// How NexQ reaches the network.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProxyMode {
    /// The proxy the OS and the environment set (HTTPS_PROXY, NO_PROXY,
    /// the Windows "Proxy server" setting, macOS network settings).
    #[default]
    System,
    /// Always direct.
    None,
    /// The proxy typed in the settings.
    Manual,
}

/// The saved proxy setting. Never holds the password.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct ProxyConfig {
    pub mode: ProxyMode,
    /// `http://host:port`, `https://...`, `socks5://...` or `host:port` (http).
    pub url: String,
    pub username: String,
    /// Hosts that skip the proxy: comma or space separated.
    pub bypass: String,
}

impl Default for ProxyConfig {
    fn default() -> Self {
        Self { mode: ProxyMode::System, url: String::new(), username: String::new(), bypass: String::new() }
    }
}

impl ProxyConfig {
    /// Reads a saved value; anything missing or unreadable is the default
    /// (`system`), so an old or damaged config never stops the app from loading.
    pub fn from_saved(value: Option<&serde_json::Value>) -> Self {
        value
            .and_then(|v| serde_json::from_value::<ProxyConfig>(v.clone()).ok())
            .unwrap_or_default()
    }
}

/// How the proxy is spoken to.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProxyScheme {
    Http,
    Https,
    Socks5,
}

/// Credentials for a proxy.
#[derive(Clone, PartialEq, Eq)]
pub struct ProxyAuth {
    pub username: String,
    pub password: String,
}

impl std::fmt::Debug for ProxyAuth {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "ProxyAuth({}, ***)", self.username)
    }
}

/// A proxy a connection goes through.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProxyTarget {
    pub scheme: ProxyScheme,
    pub host: String,
    pub port: u16,
    pub auth: Option<ProxyAuth>,
}

impl ProxyTarget {
    /// `host:port`, safe to show and to log (no credentials).
    pub fn label(&self) -> String {
        if self.host.contains(':') {
            format!("[{}]:{}", self.host, self.port)
        } else {
            format!("{}:{}", self.host, self.port)
        }
    }

    /// The proxy as a URL for `reqwest::Proxy::custom`, credentials included.
    /// Never log this.
    pub fn to_url(&self) -> Option<Url> {
        let scheme = match self.scheme {
            ProxyScheme::Http => "http",
            ProxyScheme::Https => "https",
            ProxyScheme::Socks5 => "socks5h",
        };
        let host = if self.host.contains(':') { format!("[{}]", self.host) } else { self.host.clone() };
        let mut url = Url::parse(&format!("{scheme}://{host}:{}", self.port)).ok()?;
        if let Some(auth) = &self.auth {
            url.set_username(&auth.username).ok()?;
            url.set_password(Some(&auth.password)).ok()?;
        }
        Some(url)
    }
}

/// A validated manual proxy.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ManualProxy {
    pub scheme: ProxyScheme,
    pub host: String,
    pub port: u16,
    pub auth: Option<ProxyAuth>,
    pub bypass: Vec<BypassRule>,
}

/// Checks and splits a manual proxy URL. A bare `host:port` means http.
pub fn parse_proxy_url(input: &str) -> Result<(ProxyScheme, String, u16), String> {
    let input = input.trim();
    if input.is_empty() {
        return Err("Enter the proxy address, like http://proxy.company.com:8080".into());
    }
    let with_scheme = if input.contains("://") { input.to_string() } else { format!("http://{input}") };
    let url = Url::parse(&with_scheme)
        .map_err(|_| "That doesn't look like a proxy address. Try http://host:port".to_string())?;
    let scheme = match url.scheme() {
        "http" => ProxyScheme::Http,
        "https" => ProxyScheme::Https,
        "socks5" | "socks5h" => ProxyScheme::Socks5,
        other => return Err(format!("\"{other}\" proxies are not supported. Use http, https or socks5.")),
    };
    if !url.username().is_empty() || url.password().is_some() {
        return Err("Put the user name and password in their own fields, not in the address.".into());
    }
    if url.query().is_some() || url.fragment().is_some() || !(url.path().is_empty() || url.path() == "/") {
        return Err("The proxy address is only host and port, like http://host:8080".into());
    }
    let host = match url.host() {
        Some(url::Host::Domain(d)) => d.to_string(),
        Some(url::Host::Ipv4(ip)) => ip.to_string(),
        Some(url::Host::Ipv6(ip)) => ip.to_string(),
        None => return Err("The proxy address needs a host name.".into()),
    };
    let port = url.port().unwrap_or(match scheme {
        ProxyScheme::Http => 80,
        ProxyScheme::Https => 443,
        ProxyScheme::Socks5 => 1080,
    });
    Ok((scheme, host, port))
}

impl ManualProxy {
    /// `password` comes from the credential store.
    pub fn from_config(config: &ProxyConfig, password: Option<&str>) -> Result<Self, String> {
        let (scheme, host, port) = parse_proxy_url(&config.url)?;
        let username = config.username.trim();
        let auth = (!username.is_empty()).then(|| ProxyAuth {
            username: username.to_string(),
            password: password.unwrap_or("").to_string(),
        });
        Ok(Self { scheme, host, port, auth, bypass: parse_bypass(&config.bypass) })
    }

    pub fn target(&self) -> ProxyTarget {
        ProxyTarget { scheme: self.scheme, host: self.host.clone(), port: self.port, auth: self.auth.clone() }
    }

    /// The proxy for `host`, or `None` when it is bypassed.
    pub fn for_host(&self, host: &str) -> Option<ProxyTarget> {
        if is_local_host(host) || bypass_matches(&self.bypass, host) {
            None
        } else {
            Some(self.target())
        }
    }
}

/// Hosts that never use a proxy: this machine (Ollama, LM Studio, local MCP,
/// mock servers).
pub fn is_local_host(host: &str) -> bool {
    let host = host.trim().trim_start_matches('[').trim_end_matches(']').trim_end_matches('.').to_ascii_lowercase();
    if host == "localhost" || host.ends_with(".localhost") {
        return true;
    }
    match host.parse::<IpAddr>() {
        Ok(ip) => ip.is_loopback(),
        Err(_) => false,
    }
}

/// One entry of a bypass list.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BypassRule {
    /// `*`
    All,
    /// `<local>`: a name without a dot.
    LocalNames,
    /// `example.com`, `.example.com` or `*.example.com`: the host and its subdomains.
    Domain(String),
    Ip(IpAddr),
    /// `10.0.0.0/8`
    Network(IpAddr, u8),
}

/// Splits a bypass list (commas, semicolons or spaces) into rules. Entries
/// that mean nothing are dropped. A `:port` suffix is ignored.
pub fn parse_bypass(list: &str) -> Vec<BypassRule> {
    list.split(|c: char| c == ',' || c == ';' || c.is_whitespace())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .filter_map(parse_bypass_entry)
        .collect()
}

fn parse_bypass_entry(entry: &str) -> Option<BypassRule> {
    let entry = entry.to_ascii_lowercase();
    if entry == "*" {
        return Some(BypassRule::All);
    }
    if entry == "<local>" {
        return Some(BypassRule::LocalNames);
    }
    if let Some((net, bits)) = entry.split_once('/') {
        let ip: IpAddr = net.trim_matches(|c| c == '[' || c == ']').parse().ok()?;
        let bits: u8 = bits.parse().ok()?;
        let max = if ip.is_ipv4() { 32 } else { 128 };
        return (bits <= max).then_some(BypassRule::Network(ip, bits));
    }
    // A bare IPv6 address has colons of its own.
    if let Ok(ip) = entry.trim_matches(|c| c == '[' || c == ']').parse::<IpAddr>() {
        return Some(BypassRule::Ip(ip));
    }
    let host = match entry.rsplit_once(':') {
        Some((h, port)) if port.chars().all(|c| c.is_ascii_digit()) => h,
        _ => entry.as_str(),
    };
    let host = host.trim_start_matches("*.").trim_start_matches('.').trim_end_matches('.');
    if host.is_empty() {
        return None;
    }
    if let Ok(ip) = host.parse::<IpAddr>() {
        return Some(BypassRule::Ip(ip));
    }
    Some(BypassRule::Domain(host.to_string()))
}

fn in_network(ip: IpAddr, net: IpAddr, bits: u8) -> bool {
    match (ip, net) {
        (IpAddr::V4(ip), IpAddr::V4(net)) => {
            let mask = if bits == 0 { 0 } else { u32::MAX << (32 - u32::from(bits)) };
            u32::from(ip) & mask == u32::from(net) & mask
        }
        (IpAddr::V6(ip), IpAddr::V6(net)) => {
            let mask = if bits == 0 { 0 } else { u128::MAX << (128 - u32::from(bits)) };
            u128::from(ip) & mask == u128::from(net) & mask
        }
        _ => false,
    }
}

/// Whether `host` is on the bypass list.
pub fn bypass_matches(rules: &[BypassRule], host: &str) -> bool {
    let host = host.trim().trim_start_matches('[').trim_end_matches(']').trim_end_matches('.').to_ascii_lowercase();
    let ip = host.parse::<IpAddr>().ok();
    rules.iter().any(|rule| match rule {
        BypassRule::All => true,
        BypassRule::LocalNames => ip.is_none() && !host.contains('.'),
        BypassRule::Domain(d) => {
            ip.is_none() && (host == *d || host.strip_suffix(d.as_str()).is_some_and(|rest| rest.ends_with('.')))
        }
        BypassRule::Ip(r) => ip == Some(*r),
        BypassRule::Network(net, bits) => ip.is_some_and(|ip| in_network(ip, *net, *bits)),
    })
}

/// The bypass list as a NO_PROXY value for a child process: this machine,
/// then the user's entries.
pub fn no_proxy_value(bypass: &str) -> String {
    let mut parts = vec!["localhost".to_string(), "127.0.0.1".to_string(), "::1".to_string(), ".localhost".to_string()];
    parts.extend(
        bypass
            .split(|c: char| c == ',' || c == ';' || c.is_whitespace())
            .map(str::trim)
            .filter(|s| !s.is_empty() && *s != "<local>")
            .map(str::to_string),
    );
    parts.join(",")
}

/// The request an HTTP proxy gets to open a tunnel to `host:port`.
pub fn connect_request(host: &str, port: u16, auth: Option<&ProxyAuth>) -> String {
    use base64::Engine;
    let authority = if host.contains(':') { format!("[{host}]:{port}") } else { format!("{host}:{port}") };
    let mut req = format!("CONNECT {authority} HTTP/1.1\r\nHost: {authority}\r\nProxy-Connection: Keep-Alive\r\n");
    if let Some(a) = auth {
        let token = base64::engine::general_purpose::STANDARD.encode(format!("{}:{}", a.username, a.password));
        req.push_str(&format!("Proxy-Authorization: Basic {token}\r\n"));
    }
    req.push_str("\r\n");
    req
}

/// The status code of a proxy's answer to CONNECT (`HTTP/1.1 200 ...`).
pub fn parse_connect_status(head: &str) -> Option<u16> {
    let line = head.lines().next()?;
    let mut parts = line.split_whitespace();
    let version = parts.next()?;
    if !version.starts_with("HTTP/") {
        return None;
    }
    parts.next()?.parse().ok()
}

/// Turns what a proxy said into a short message for the user.
pub fn connect_failure_message(status: u16, proxy: &str) -> String {
    match status {
        407 => format!("The proxy {proxy} wants a user name and password (407). Check them in Settings."),
        403 => format!("The proxy {proxy} refused this connection (403). Ask your network admin to allow it."),
        502..=504 => format!("The proxy {proxy} could not reach the server ({status})."),
        other => format!("The proxy {proxy} answered {other} instead of opening a tunnel."),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn manual(url: &str, bypass: &str) -> ManualProxy {
        let cfg = ProxyConfig { mode: ProxyMode::Manual, url: url.into(), username: String::new(), bypass: bypass.into() };
        ManualProxy::from_config(&cfg, None).unwrap()
    }

    #[test]
    fn a_missing_or_old_saved_value_means_system() {
        assert_eq!(ProxyConfig::from_saved(None).mode, ProxyMode::System);
        assert_eq!(ProxyConfig::from_saved(Some(&serde_json::json!({}))).mode, ProxyMode::System);
        // a value from a future version, or damaged
        assert_eq!(ProxyConfig::from_saved(Some(&serde_json::json!({ "mode": "pac" }))), ProxyConfig::default());
        assert_eq!(ProxyConfig::from_saved(Some(&serde_json::json!("nonsense"))), ProxyConfig::default());
    }

    #[test]
    fn a_saved_manual_config_round_trips() {
        let saved = serde_json::json!({ "mode": "manual", "url": "http://p:8080", "username": "u", "bypass": "a.com" });
        let cfg = ProxyConfig::from_saved(Some(&saved));
        assert_eq!(cfg.mode, ProxyMode::Manual);
        assert_eq!(cfg.url, "http://p:8080");
        assert_eq!(serde_json::to_value(&cfg).unwrap(), saved);
    }

    #[test]
    fn manual_urls_are_checked() {
        assert_eq!(parse_proxy_url("http://proxy.corp:8080").unwrap(), (ProxyScheme::Http, "proxy.corp".into(), 8080));
        assert_eq!(parse_proxy_url(" proxy.corp:3128 ").unwrap(), (ProxyScheme::Http, "proxy.corp".into(), 3128));
        assert_eq!(parse_proxy_url("https://p.corp").unwrap(), (ProxyScheme::Https, "p.corp".into(), 443));
        assert_eq!(parse_proxy_url("socks5://10.0.0.1").unwrap(), (ProxyScheme::Socks5, "10.0.0.1".into(), 1080));
        assert_eq!(parse_proxy_url("socks5h://[::1]:9050").unwrap(), (ProxyScheme::Socks5, "::1".into(), 9050));
        assert_eq!(parse_proxy_url("http://p:8080/").unwrap().2, 8080);
        assert!(parse_proxy_url("").is_err());
        assert!(parse_proxy_url("   ").is_err());
        assert!(parse_proxy_url("ftp://p:21").is_err());
        assert!(parse_proxy_url("socks4://p").is_err());
        assert!(parse_proxy_url("http://u:pw@p:8080").is_err(), "credentials go in their own fields");
        assert!(parse_proxy_url("http://p:8080/path?x=1").is_err());
        assert!(parse_proxy_url("http://p:notaport").is_err());
        assert!(parse_proxy_url("http://").is_err());
    }

    #[test]
    fn this_machine_always_bypasses() {
        for host in ["localhost", "LOCALHOST", "127.0.0.1", "127.9.9.9", "::1", "[::1]", "foo.localhost", "localhost."] {
            assert!(is_local_host(host), "{host}");
            assert!(manual("http://p:8080", "").for_host(host).is_none(), "{host}");
        }
        for host in ["example.com", "10.0.0.5", "notlocalhost", "localhost.example.com"] {
            assert!(!is_local_host(host), "{host}");
        }
    }

    #[test]
    fn a_manual_proxy_applies_except_to_bypassed_hosts() {
        let m = manual("http://p:8080", "internal.corp, *.lan; 10.0.0.0/8 192.168.1.7 .svc");
        let hit = m.for_host("api.openai.com").unwrap();
        assert_eq!((hit.host.as_str(), hit.port, hit.scheme), ("p", 8080, ProxyScheme::Http));
        for host in ["internal.corp", "git.internal.corp", "box.lan", "10.20.30.40", "192.168.1.7", "a.svc"] {
            assert!(m.for_host(host).is_none(), "{host}");
        }
        for host in ["notinternal.corp", "corp", "11.0.0.1", "192.168.1.8", "lan.example.com"] {
            assert!(m.for_host(host).is_some(), "{host}");
        }
    }

    #[test]
    fn bypass_rules_follow_the_usual_forms() {
        let rules = parse_bypass("*");
        assert!(bypass_matches(&rules, "anything.example"));
        let rules = parse_bypass("<local>");
        assert!(bypass_matches(&rules, "intranet"));
        assert!(!bypass_matches(&rules, "intranet.corp"));
        assert!(!bypass_matches(&rules, "10.0.0.1"));
        let rules = parse_bypass("example.com:8443");
        assert!(bypass_matches(&rules, "example.com"));
        assert!(bypass_matches(&rules, "API.Example.com"));
        let rules = parse_bypass("fd00::/8, [fe80::1]");
        assert!(bypass_matches(&rules, "fd12::1"));
        assert!(bypass_matches(&rules, "fe80::1"));
        assert!(!bypass_matches(&rules, "2001:db8::1"));
        let rules = parse_bypass("172.16.0.0/12");
        assert!(bypass_matches(&rules, "172.31.255.1"));
        assert!(!bypass_matches(&rules, "172.32.0.1"));
        // junk is dropped, not fatal
        assert!(parse_bypass("10.0.0.0/99, ,,").is_empty());
    }

    #[test]
    fn credentials_never_show_in_a_label_or_a_debug_print() {
        let cfg = ProxyConfig { mode: ProxyMode::Manual, url: "p:8080".into(), username: "alice".into(), bypass: String::new() };
        let m = ManualProxy::from_config(&cfg, Some("s3cret")).unwrap();
        let target = m.for_host("example.com").unwrap();
        assert_eq!(target.label(), "p:8080");
        assert!(!format!("{target:?}").contains("s3cret"));
        let url = target.to_url().unwrap();
        assert_eq!(url.username(), "alice");
        assert_eq!(url.password(), Some("s3cret"));
    }

    #[test]
    fn a_proxy_url_keeps_odd_characters_in_the_password() {
        let target = ProxyTarget {
            scheme: ProxyScheme::Http,
            host: "p".into(),
            port: 8080,
            auth: Some(ProxyAuth { username: "dom\\alice".into(), password: "p@ss:w/rd".into() }),
        };
        let url = target.to_url().unwrap();
        // Escaped, so the host and port still read back right.
        assert_eq!(url.host_str(), Some("p"));
        assert_eq!(url.port(), Some(8080));
        let pw = url.password().unwrap();
        assert!(!pw.contains('@') && !pw.contains('/') && !pw.contains(':'), "{pw}");
    }

    #[test]
    fn the_connect_request_names_the_target_and_signs_in_when_asked() {
        let plain = connect_request("api.deepgram.com", 443, None);
        assert_eq!(
            plain,
            "CONNECT api.deepgram.com:443 HTTP/1.1\r\nHost: api.deepgram.com:443\r\nProxy-Connection: Keep-Alive\r\n\r\n"
        );
        let auth = ProxyAuth { username: "Aladdin".into(), password: "open sesame".into() };
        let signed = connect_request("api.deepgram.com", 443, Some(&auth));
        assert!(signed.contains("Proxy-Authorization: Basic QWxhZGRpbjpvcGVuIHNlc2FtZQ==\r\n"), "{signed}");
        assert!(signed.ends_with("\r\n\r\n"));
        assert!(connect_request("::1", 80, None).starts_with("CONNECT [::1]:80 HTTP/1.1\r\n"));
    }

    #[test]
    fn the_proxy_answer_is_read_and_explained() {
        assert_eq!(parse_connect_status("HTTP/1.1 200 Connection established\r\n\r\n"), Some(200));
        assert_eq!(parse_connect_status("HTTP/1.0 407 Proxy Authentication Required\r\nX: y\r\n\r\n"), Some(407));
        assert_eq!(parse_connect_status("garbage"), None);
        assert_eq!(parse_connect_status(""), None);
        assert!(connect_failure_message(407, "p:8080").contains("user name and password"));
        assert!(connect_failure_message(403, "p:8080").contains("refused"));
        assert!(connect_failure_message(418, "p:8080").contains("418"));
    }

    #[test]
    fn a_child_process_gets_no_proxy_for_this_machine_plus_the_list() {
        assert_eq!(no_proxy_value(""), "localhost,127.0.0.1,::1,.localhost");
        assert_eq!(no_proxy_value("a.com; *.b.com <local>"), "localhost,127.0.0.1,::1,.localhost,a.com,*.b.com");
    }
}
