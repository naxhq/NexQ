//! Google transcription (English and Amharic). The key, the login and the provider; `pieces` does the listening.
use super::{
    deepgram::ConnectionStatusEvent,
    provider::{STTProvider, STTProviderType, TranscriptResult, TurnSignal},
};
use crate::{audio::AudioChunk, user_error::UserError};
use async_trait::async_trait;
use base64::{
    engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD},
    Engine,
};
use futures::StreamExt;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::VecDeque,
    sync::{Arc, OnceLock},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::sync::{mpsc, watch, Mutex};

type Error = Box<dyn std::error::Error + Send + Sync>;
mod pieces;
mod scope;
use pieces::run;
pub(crate) use pieces::STOPPED;

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
fn refused() -> UserError {
    UserError::new("stt.googleLiveLoginRefused")
}
fn connection_failed() -> UserError {
    UserError::because("stt.connectFailed", "Connection unavailable or timed out")
        .with("provider", "Google transcription")
}

#[derive(Deserialize)]
struct Key {
    client_email: String,
    private_key: String,
    private_key_id: String,
    token_uri: String,
    project_id: String,
}
fn load_key(raw: &str) -> Result<Key, UserError> {
    let value: Value =
        serde_json::from_str(raw).map_err(|_| UserError::new("stt.googleLiveKeyMissing"))?;
    if value["type"] != "service_account" {
        return Err(UserError::new("stt.googleLiveKeyMissing"));
    }
    let key: Key =
        serde_json::from_value(value).map_err(|_| UserError::new("stt.googleLiveKeyMissing"))?;
    if key.project_id.is_empty()
        || !key
            .project_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        || key.client_email.is_empty()
    {
        return Err(UserError::new("stt.googleLiveKeyMissing"));
    }
    Ok(key)
}

struct Token {
    value: String,
    project: String,
    expires: u64,
}
async fn credentials(config: &Credentials) -> Result<(String, String), UserError> {
    let mut cache = config.token.lock().await;
    if let Some(t) = cache.as_ref().filter(|t| t.expires > now() + 300_000) {
        return Ok((t.value.clone(), t.project.clone()));
    }
    let mut failed = config.failed.lock().await;
    let recent = failed.as_ref().filter(|(at, _)| now() < at + 2000);
    let error = match recent {
        Some((_, error)) => error.clone(),
        None => match login(config).await {
            Ok(token) => {
                let answer = (token.value.clone(), token.project.clone());
                *cache = Some(token);
                *failed = None;
                return Ok(answer);
            }
            Err(error) => {
                *failed = Some((now(), error.clone()));
                error
            }
        },
    };
    match cache.as_ref().filter(|t| t.expires > now() + 10_000) {
        Some(t) => Ok((t.value.clone(), t.project.clone())),
        None => Err(error),
    }
}
async fn login(config: &Credentials) -> Result<Token, UserError> {
    let key = load_key(&config.raw)?;
    // Only Google OAuth endpoints may receive the signed assertion.
    if key.token_uri != "https://oauth2.googleapis.com/token"
        && key.token_uri != "https://accounts.google.com/o/oauth2/token"
    {
        return Err(refused());
    }
    let der = STANDARD
        .decode(
            key.private_key
                .lines()
                .filter(|l| !l.starts_with("-----"))
                .collect::<String>(),
        )
        .map_err(|_| refused())?;
    let pair = ring::signature::RsaKeyPair::from_pkcs8(&der).map_err(|_| refused())?;
    let seconds = now() / 1000;
    let header = URL_SAFE_NO_PAD
        .encode(json!({"alg":"RS256","typ":"JWT","kid":key.private_key_id}).to_string());
    let claims = URL_SAFE_NO_PAD.encode(json!({"iss":key.client_email,"scope":"https://www.googleapis.com/auth/cloud-platform","aud":key.token_uri,"iat":seconds,"exp":seconds+3600}).to_string());
    let assertion = format!("{header}.{claims}");
    let mut signature = vec![0; pair.public().modulus_len()];
    pair.sign(
        &ring::signature::RSA_PKCS1_SHA256,
        &ring::rand::SystemRandom::new(),
        assertion.as_bytes(),
        &mut signature,
    )
    .map_err(|_| refused())?;
    let (value, seconds) = exchange_assertion(
        &key.token_uri,
        format!("{assertion}.{}", URL_SAFE_NO_PAD.encode(signature)),
    )
    .await?;
    Ok(Token {
        value,
        project: key.project_id,
        expires: now() + seconds * 1000,
    })
}

async fn exchange_assertion(endpoint: &str, assertion: String) -> Result<(String, u64), UserError> {
    let response = crate::net::builder()
        .build()
        .map_err(|_| connection_failed())?
        .post(endpoint)
        .timeout(Duration::from_secs(10))
        .form(&[
            (
                "grant_type",
                "urn:ietf:params:oauth:grant-type:jwt-bearer".to_string(),
            ),
            ("assertion", assertion),
        ])
        .send()
        .await
        .map_err(|_| connection_failed())?;
    if matches!(response.status().as_u16(), 400 | 401 | 403) {
        return Err(refused());
    }
    if !response.status().is_success() {
        return Err(connection_failed());
    }
    let v: Value = response.json().await.map_err(|_| connection_failed())?;
    let value = v["access_token"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or_else(connection_failed)?
        .to_string();
    Ok((value, v["expires_in"].as_u64().unwrap_or(3600)))
}

#[derive(Default)]
struct Credentials {
    raw: String,
    token: Mutex<Option<Token>>,
    failed: Mutex<Option<(u64, UserError)>>,
    scope: Option<scope::MeetingScope>,
    #[cfg(test)]
    endpoint: String,
}
impl Credentials {
    async fn get(&self) -> Result<(String, String), UserError> {
        #[cfg(test)]
        if !self.endpoint.is_empty() {
            let cache = self.token.lock().await;
            let token = cache.as_ref().ok_or_else(refused)?;
            return Ok((token.value.clone(), token.project.clone()));
        }
        credentials(self).await
    }
    async fn invalidate(&self, refused: &str) {
        self.token.lock().await.take_if(|t| t.value == refused);
    }
}

pub const ID: &str = "google_live";
pub const SUPPORTED_LANGUAGES: &[&str] = &["en", "am"];

fn status(app: &Option<tauri::AppHandle>, party: &str, state: &str, error: Option<&UserError>) {
    if let Some(app) = app {
        let event = match error {
            Some(e) => ConnectionStatusEvent::with_error("google_live", party, state, e),
            None => ConnectionStatusEvent::new("google_live", party, state, None),
        };
        let _ = tauri::Emitter::emit(app, "stt_connection_status", event);
    }
}
pub struct GoogleLiveSTT {
    credentials: Arc<Credentials>,
    party: String,
    app: Option<tauri::AppHandle>,
    /// Samples and when the last of them was captured.
    audio: Option<mpsc::Sender<(Vec<i16>, u64)>>,
    mute: Option<watch::Sender<bool>>,
    paused: bool,
    task: Option<tokio::task::JoinHandle<()>>,
}
impl GoogleLiveSTT {
    pub fn new() -> Self {
        Self::with_service_account("")
    }
    pub fn with_service_account(raw: &str) -> Self {
        Self {
            credentials: Arc::new(Credentials {
                raw: raw.into(),
                ..Credentials::default()
            }),
            party: "Them".into(),
            app: None,
            audio: None,
            mute: None,
            paused: false,
            task: None,
        }
    }
    pub fn set_party(&mut self, party: &str) {
        self.party = party.into();
    }
    pub fn set_app_handle(&mut self, app: tauri::AppHandle) {
        Arc::get_mut(&mut self.credentials)
            .expect("provider not started")
            .scope = scope::MeetingScope::capture(Some(app.clone()));
        self.app = Some(app);
    }
}
impl Drop for GoogleLiveSTT {
    fn drop(&mut self) {
        if let Some(task) = self.task.take() {
            task.abort();
        }
    }
}

#[async_trait]
impl STTProvider for GoogleLiveSTT {
    fn provider_name(&self) -> &str {
        "Google (English and Amharic)"
    }
    fn provider_type(&self) -> STTProviderType {
        STTProviderType::GoogleLive
    }
    fn set_language(&mut self, _: &str) {}
    fn transcribes_after_stop(&self) -> bool {
        true
    }
    fn set_muted(&mut self, muted: bool) {
        self.paused = muted;
        if let Some(tx) = &self.mute {
            let _ = tx.send(muted);
        }
    }
    async fn test_connection(&self) -> Result<bool, Error> {
        pieces::check(&self.credentials).await?;
        Ok(true)
    }
    async fn start_stream(&mut self, tx: mpsc::Sender<TranscriptResult>) -> Result<(), Error> {
        if self.task.is_some() {
            return Err("Stream already active".into());
        }
        load_key(&self.credentials.raw)?;
        let (audio, rx) = mpsc::channel(500);
        let (mute, muted) = watch::channel(self.paused);
        self.audio = Some(audio);
        self.mute = Some(mute);
        self.task = Some(tokio::spawn(run(
            rx,
            muted,
            tx,
            self.party.clone(),
            self.app.clone(),
            self.credentials.clone(),
        )));
        Ok(())
    }
    async fn feed_audio(&mut self, chunk: AudioChunk) -> Result<(), Error> {
        if !self.paused {
            if let Some(tx) = &self.audio {
                let _ = tx.try_send((chunk.pcm_data, chunk.timestamp_ms));
            }
        }
        Ok(())
    }
    async fn stop_stream(&mut self) -> Result<(), Error> {
        self.audio = None;
        if let Some(task) = self.task.take() {
            let abort = task.abort_handle();
            if tokio::time::timeout(STOPPED, task).await.is_err() {
                abort.abort();
            }
        }
        self.mute = None;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_failed_login_is_shared_for_two_seconds() {
        let config = Credentials::default();
        *config.failed.lock().await = Some((now(), refused()));
        let (first, second) = tokio::join!(credentials(&config), credentials(&config));
        assert_eq!(first.unwrap_err().code, "stt.googleLiveLoginRefused");
        assert_eq!(second.unwrap_err().code, "stt.googleLiveLoginRefused");
        *config.failed.lock().await = Some((now() - 2001, refused()));
        assert_eq!(
            credentials(&config).await.unwrap_err().code,
            "stt.googleLiveKeyMissing"
        );
    }

    #[tokio::test]
    async fn a_valid_token_survives_a_failed_refresh_and_belongs_to_its_provider() {
        let config = Credentials::default();
        *config.token.lock().await = Some(Token {
            value: "still-valid".into(),
            project: "test-project".into(),
            expires: now() + 60_000,
        });
        assert_eq!(credentials(&config).await.unwrap().0, "still-valid");
        assert!(credentials(&Credentials::default()).await.is_err());
        config.invalidate("older-token").await;
        assert!(config.token.lock().await.is_some());
        config.invalidate("still-valid").await;
        assert!(config.token.lock().await.is_none());
    }

    #[test]
    fn key_input_is_pasted_json_and_rejects_invalid_project_ids() {
        assert!(load_key("").is_err());
        assert!(load_key(r#"{"type":"service_account","client_email":"test-account","private_key":"unused","private_key_id":"unused","token_uri":"https://oauth2.googleapis.com/token","project_id":"../invalid"}"#).is_err());
        let provider = GoogleLiveSTT::with_service_account("pasted-json");
        assert_eq!(provider.credentials.raw, "pasted-json");
        assert!(provider.transcribes_after_stop());
    }

    #[test]
    fn credentials_are_explicit_and_invalid_errors_contain_no_input() {
        let error = load_key("invalid fake secret").err().unwrap();
        assert!(!error.to_string().contains("invalid fake secret"));
        assert!(load_key(r#"{"type":"service_account","client_email":"test-account","private_key":"fake-key","private_key_id":"fake-id","token_uri":"https://oauth2.googleapis.com/token","project_id":"client-a"}"#).is_ok());
        assert!(load_key(r#"{"type":"authorized_user"}"#).is_err());
    }

    #[tokio::test]
    async fn oauth_response_errors_are_safe_and_transient_failures_can_retry() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        for (status, body, expected) in [
            (
                200,
                r#"{"access_token":"fake-token","expires_in":3600}"#,
                None,
            ),
            (
                403,
                r#"{"error":"invalid_client"}"#,
                Some("stt.googleLiveLoginRefused"),
            ),
            (503, "temporary failure", Some("stt.connectFailed")),
            (
                200,
                r#"{"error":"temporary response"}"#,
                Some("stt.connectFailed"),
            ),
        ] {
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let endpoint = format!("http://{}", listener.local_addr().unwrap());
            let server = tokio::spawn(async move {
                let (mut tcp, _) = listener.accept().await.unwrap();
                let mut request = Vec::new();
                let mut buffer = [0; 1024];
                loop {
                    let n = tcp.read(&mut buffer).await.unwrap();
                    assert_ne!(n, 0);
                    request.extend_from_slice(&buffer[..n]);
                    if let Some(end) = request.windows(4).position(|p| p == b"\r\n\r\n") {
                        let headers = String::from_utf8_lossy(&request[..end]).to_lowercase();
                        let length: usize = headers
                            .lines()
                            .find_map(|l| l.strip_prefix("content-length:"))
                            .unwrap()
                            .trim()
                            .parse()
                            .unwrap();
                        if request.len() >= end + 4 + length {
                            break;
                        }
                    }
                }
                let response = format!("HTTP/1.1 {status} Response\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
                tcp.write_all(response.as_bytes()).await.unwrap();
            });
            let result = exchange_assertion(&endpoint, "fake-assertion".into()).await;
            match expected {
                Some(code) => assert_eq!(result.err().unwrap().code, code),
                None => assert_eq!(result.unwrap(), ("fake-token".into(), 3600)),
            }
            server.await.unwrap();
        }
    }

    pub(super) fn fake_credentials(endpoint: String) -> Arc<Credentials> {
        Arc::new(Credentials {
            endpoint,
            token: Mutex::new(Some(Token {
                value: "fake-token".into(),
                project: "client-a".into(),
                expires: now() + 3_600_000,
            })),
            ..Credentials::default()
        })
    }
}
