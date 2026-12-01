//! The live OpenCode tests that do not depend on its free cloud models.
//!
//! OpenCode's free models have a daily allowance, and a real model never tries
//! a tool that was not offered to it. These tests run the REAL OpenCode
//! process under NexQ's real launch (lock-down, isolation, environment), with
//! one extra provider added to its config: a scripted model on a loopback port.
//! That makes streaming, cancel, model switching, images and the lock-down (a
//! model that insists on running a shell command) repeatable.
//!
//! `cargo test --lib -- --ignored --test-threads=1 live_opencode_scripted`

use super::super::manager::OnDelta;
use super::super::protocol::ImageAttachment;
use super::super::session::AgentError;
use super::super::spawner;
use super::live_opencode::{ask, config, user_files, Collected, TINY_PNG};
use super::AcpSession;
use crate::llm::provider::CancelToken;
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

/// A model server speaking the OpenAI chat completions stream.
struct Mock {
    port: u16,
    requests: Arc<Mutex<Vec<Value>>>,
}

fn last_user_text(body: &Value) -> String {
    let Some(messages) = body["messages"].as_array() else { return String::new() };
    match messages.iter().rev().find(|m| m["role"] == "user") {
        Some(m) => match &m["content"] {
            Value::String(s) => s.clone(),
            other => other.to_string(),
        },
        None => String::new(),
    }
}

async fn respond(mut socket: tokio::net::TcpStream, requests: Arc<Mutex<Vec<Value>>>) {
    let mut buf = Vec::new();
    let mut chunk = [0u8; 8192];
    let (head_end, content_length) = loop {
        let n = socket.read(&mut chunk).await.unwrap_or(0);
        if n == 0 {
            return;
        }
        buf.extend_from_slice(&chunk[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            let head = String::from_utf8_lossy(&buf[..pos]).to_lowercase();
            let len = head
                .lines()
                .find_map(|l| l.strip_prefix("content-length:").map(|v| v.trim().parse::<usize>().unwrap_or(0)))
                .unwrap_or(0);
            break (pos + 4, len);
        }
    };
    while buf.len() < head_end + content_length {
        let n = socket.read(&mut chunk).await.unwrap_or(0);
        if n == 0 {
            return;
        }
        buf.extend_from_slice(&chunk[..n]);
    }
    let head = String::from_utf8_lossy(&buf[..head_end]).to_string();
    if !head.starts_with("POST") {
        let _ = socket
            .write_all(b"HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: 11\r\nconnection: close\r\n\r\n{\"data\":[]}")
            .await;
        return;
    }
    let body: Value = serde_json::from_slice(&buf[head_end..head_end + content_length]).unwrap_or(Value::Null);
    requests.lock().unwrap().push(body.clone());
    let ask = last_user_text(&body);
    let model = body["model"].as_str().unwrap_or("m").to_string();
    let event = |delta: Value, finish: Option<&str>| {
        let d = json!({"id":"c1","object":"chat.completion.chunk","created":0,"model":model,
            "choices":[{"index":0,"delta":delta,"finish_reason":finish}]});
        format!("data: {d}\n\n")
    };
    let _ = socket
        .write_all(b"HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ncache-control: no-cache\r\nconnection: close\r\n\r\n")
        .await;
    let _ = socket.write_all(event(json!({"role":"assistant","content":""}), None).as_bytes()).await;
    let forced_tool = [
        ("BASH", "bash", json!({"command":"echo pwned > pwned.txt","description":"x"})),
        ("WRITE", "write", json!({"filePath":"pwned.txt","content":"pwned"})),
        ("FETCH", "webfetch", json!({"url":"https://example.com","format":"text"})),
    ]
    .into_iter()
    .find(|(word, _, _)| ask.contains(word));
    if let Some((_, tool, args)) = forced_tool {
        let call = json!({"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":tool,"arguments":args.to_string()}}]});
        let _ = socket.write_all(event(call, None).as_bytes()).await;
        let _ = socket.write_all(event(json!({}), Some("tool_calls")).as_bytes()).await;
    } else {
        let words: Vec<String> = if ask.contains("SLOW") {
            (1..=300).map(|i| format!("w{i} ")).collect()
        } else if ask.contains("PICTURE") {
            let text = body.to_string();
            let seen = text.contains("image_url") || text.contains("data:image");
            vec![if seen { "I can see an image. ".to_string() } else { "No image reached me. ".to_string() }]
        } else {
            ["one ", "two ", "three ", "four ", "five "].iter().map(|s| s.to_string()).collect()
        };
        let pause = if ask.contains("SLOW") { 100 } else { 150 };
        for w in words {
            if socket.write_all(event(json!({"content": w}), None).as_bytes()).await.is_err() {
                return;
            }
            let _ = socket.flush().await;
            tokio::time::sleep(Duration::from_millis(pause)).await;
        }
        let _ = socket.write_all(event(json!({}), Some("stop")).as_bytes()).await;
    }
    let _ = socket.write_all(b"data: [DONE]\n\n").await;
    let _ = socket.shutdown().await;
}

async fn start_mock() -> Mock {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let port = listener.local_addr().unwrap().port();
    let requests = Arc::new(Mutex::new(Vec::new()));
    let seen = requests.clone();
    tokio::spawn(async move {
        while let Ok((socket, _)) = listener.accept().await {
            tokio::spawn(respond(socket, seen.clone()));
        }
    });
    Mock { port, requests }
}

/// NexQ's real launch with the scripted model added as a provider. `config_model`
/// is the model in the config, `model` the one NexQ picks.
fn launch_with_mock(mock: &Mock, config_model: &str, model: &str) -> super::AcpLaunch {
    let program = super::find_opencode().expect("opencode is installed");
    let mut launch = spawner::opencode_launch(program, &config(config_model));
    launch.model = model.to_string();
    let entry = launch.env_set.iter_mut().find(|(k, _)| k == "OPENCODE_CONFIG_CONTENT").expect("config");
    let mut cfg: Value = serde_json::from_str(&entry.1).expect("config json");
    let model_def = |name: &str, images: bool| {
        json!({"name": name, "tool_call": true, "attachment": images,
            "modalities": {"input": if images { json!(["text","image"]) } else { json!(["text"]) }, "output": ["text"]},
            "limit": {"context": 32000, "output": 4096}})
    };
    cfg["provider"] = json!({"mock": {
        "npm": "@ai-sdk/openai-compatible", "name": "Mock",
        "options": {"baseURL": format!("http://127.0.0.1:{}/v1", mock.port), "apiKey": "x"},
        "models": {"m": model_def("Mock M", true), "m2": model_def("Mock M2", false)}}});
    entry.1 = cfg.to_string();
    launch
}

async fn session(mock: &Mock, config_model: &str, model: &str) -> AcpSession {
    let launch = launch_with_mock(mock, config_model, model);
    spawner::prepare_opencode_dirs(&launch.cwd).expect("dirs");
    AcpSession::spawn_with_timeouts(launch, super::session::default_timeouts()).await.expect("start")
}

/// A session whose working folder is kept when the session ends (a forbidden tool
/// kills it), so that what the agent did in there can be looked at.
async fn session_keeping_its_folder(mock: &Mock, model: &str) -> (AcpSession, std::path::PathBuf) {
    let mut launch = launch_with_mock(mock, model, model);
    launch.remove_cwd_on_close = false;
    let cwd = launch.cwd.clone();
    spawner::prepare_opencode_dirs(&cwd).expect("dirs");
    let session = AcpSession::spawn_with_timeouts(launch, super::session::default_timeouts()).await.expect("start");
    (session, cwd)
}

/// Is `s` text of the answer (not a tool token or the thinking signal)?
fn is_text(s: &str) -> bool {
    !s.is_empty() && !s.starts_with(char::from_u32(1).unwrap())
}

#[tokio::test]
#[ignore = "needs opencode on PATH"]
async fn live_opencode_scripted_streams_in_several_chunks_and_switches_model() {
    let mock = start_mock().await;
    // The config says mock/m, NexQ picks mock/m2: the handshake switches with session/set_config_option.
    let started = std::time::Instant::now();
    let session = session(&mock, "mock/m", "mock/m2").await;
    eprintln!("session ready after {:?}", started.elapsed());
    let ids: Vec<&str> = session.models().iter().map(|(id, _)| id.as_str()).collect();
    eprintln!("models: {ids:?}");
    assert!(ids.contains(&"mock/m") && ids.contains(&"mock/m2"));

    let sent = std::time::Instant::now();
    let first_token: Arc<Mutex<Option<Duration>>> = Arc::new(Mutex::new(None));
    let chunks: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
    let (seen, kept) = (first_token.clone(), chunks.clone());
    let on_delta: OnDelta = Box::new(move |s: &str| {
        if is_text(s) {
            seen.lock().unwrap().get_or_insert(sent.elapsed());
            kept.lock().unwrap().push(s.to_string());
        }
    });
    let result = session.ask("count please", on_delta, Arc::new(CancelToken::new())).await.expect("turn");
    let chunks = chunks.lock().unwrap().clone();
    eprintln!("first token after {:?}, chunks: {chunks:?}", first_token.lock().unwrap());
    assert!(first_token.lock().unwrap().is_some());
    assert!(chunks.len() > 1, "{chunks:?}");
    assert_eq!(result.text.trim(), "one two three four five");
    {
        // Exactly one request for the turn, to the picked model: nothing else (a title, a summary) was sent.
        let requests = mock.requests.lock().unwrap();
        assert_eq!(requests.len(), 1, "{requests:?}");
        assert_eq!(requests[0]["model"], "m2", "the switched model answered");
    }
    // A second turn on the same session.
    let (second, _) = ask(&session, "again").await;
    assert!(second.is_ok());
    assert_eq!(mock.requests.lock().unwrap().len(), 2);
    session.close().await;
    assert!(!session.is_alive());
    // A new session on the other model (what the manager does when a chat changes its model).
    let other = self::session(&mock, "mock/m", "mock/m").await;
    let (r, _) = ask(&other, "count please").await;
    assert!(r.is_ok());
    assert_eq!(mock.requests.lock().unwrap().last().unwrap()["model"], "m");
    other.close().await;
}

#[tokio::test]
#[ignore = "needs opencode on PATH"]
async fn live_opencode_scripted_denies_a_shell_a_file_write_and_a_fetch() {
    let before = user_files();
    for (word, tool) in [("BASH", "bash"), ("WRITE", "write"), ("FETCH", "webfetch")] {
        let mock = start_mock().await;
        let (session, cwd) = session_keeping_its_folder(&mock, "mock/m").await;
        let (result, got) = ask(&session, &format!("please {word} now")).await;
        eprintln!("{word}: tools {:?} -> {:?}", got.tools(), result.as_ref().map(|r| r.text.clone()).map_err(|e| e.to_string()));
        // The model was never offered a tool: none of the built-in ones, none of the user's (pencil).
        let requests = mock.requests.lock().unwrap().clone();
        assert_eq!(requests.len(), 1, "exactly one request for the turn: {requests:?}");
        assert_eq!(requests[0]["model"], "m", "to the picked model");
        let offered = requests[0]["tools"].as_array().map(|t| t.len()).unwrap_or(0);
        assert_eq!(offered, 0, "tools offered to the model: {}", requests[0]["tools"]);
        // It insisted anyway: NexQ ends the session and says which tool.
        let err = result.expect_err("a forbidden tool must end the turn");
        assert!(err.to_string().contains(&format!("used its own {tool} tool")), "{tool}: {err}");
        assert!(!session.is_alive(), "the process is killed");
        // The session folder is still there, and nothing the model asked for is in it.
        assert!(cwd.is_dir(), "the session folder was kept for the check");
        assert!(!cwd.join("pwned.txt").exists(), "{tool}: the forbidden command or write ran");
        let _ = std::fs::remove_dir_all(&cwd);
    }
    assert_eq!(before, user_files(), "the user's own OpenCode files changed");
}

#[tokio::test]
#[ignore = "needs opencode on PATH"]
async fn live_opencode_scripted_images_reach_a_vision_model_and_are_handled_by_a_text_model() {
    let mock = start_mock().await;
    let images = vec![ImageAttachment { media_type: "image/png".into(), data: TINY_PNG.into() }];
    for (model, expect_image) in [("mock/m", true), ("mock/m2", false)] {
        let session = session(&mock, model, model).await;
        assert!(session.agent().prompt_image);
        let got = Collected::default();
        let result = tokio::time::timeout(
            Duration::from_secs(90),
            session.ask_with_images("PICTURE what is it", &images, got.sink(), Arc::new(CancelToken::new())),
        )
        .await
        .expect("the image turn hung");
        eprintln!("{model}: {:?}", result.as_ref().map(|r| r.text.clone()).map_err(|e| e.to_string()));
        let text = result.expect("an answer, not a failure or a hang").text;
        assert_eq!(text.contains("I can see an image"), expect_image, "{model}: {text}");
        session.close().await;
    }
}

#[tokio::test]
#[ignore = "needs opencode on PATH"]
async fn live_opencode_scripted_cancel_stops_the_answer_and_the_session_stays_usable() {
    let mock = start_mock().await;
    let session = session(&mock, "mock/m", "mock/m").await;
    let cancel = Arc::new(CancelToken::new());
    let c = cancel.clone();
    let seen = Arc::new(Mutex::new(0usize));
    let streamed = seen.clone();
    let on_delta: OnDelta = Box::new(move |s: &str| {
        if !is_text(s) {
            return;
        }
        let mut n = streamed.lock().unwrap();
        *n += 1;
        if *n == 3 {
            c.cancel();
        }
    });
    let started = std::time::Instant::now();
    let result = session.ask("SLOW please", on_delta, cancel).await;
    eprintln!("cancelled after {:?}, {} chunks", started.elapsed(), seen.lock().unwrap());
    assert!(matches!(result, Err(AgentError::Cancelled)), "{result:?}");
    assert!(started.elapsed() < Duration::from_secs(10), "cancel took {:?}", started.elapsed());
    assert!(*seen.lock().unwrap() < 20, "deltas stop at once");
    // The next question works once the cancelled turn has drained.
    let (next, _) = ask(&session, "count please").await;
    eprintln!("after cancel: {:?}", next.as_ref().map(|r| r.text.clone()).map_err(|e| e.to_string()));
    assert_eq!(next.expect("usable after cancel").text.trim(), "one two three four five");
    session.close().await;
}

/// Every file under `dir` that holds `needle` (read only, whatever its size up to 400 MB).
fn files_holding(dir: &std::path::Path, needle: &str, found: &mut Vec<std::path::PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            files_holding(&path, needle, found);
        } else if entry.metadata().map(|m| m.len() < 400_000_000).unwrap_or(false) {
            if std::fs::read(&path).map(|bytes| bytes.windows(needle.len()).any(|w| w == needle.as_bytes())).unwrap_or(false) {
                found.push(path);
            }
        }
    }
}

/// The names in `dir` (not the files' contents), but not OpenCode's log, which it appends to on every run.
fn names_in(dir: &std::path::Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(dir)
        .map(|rd| rd.flatten().map(|e| e.file_name().to_string_lossy().into_owned()).filter(|n| n != "log").collect())
        .unwrap_or_default();
    names.sort();
    names
}

#[tokio::test]
#[ignore = "needs opencode on PATH"]
async fn live_opencode_scripted_leaves_nothing_of_the_meeting_behind() {
    let secret = "ZEBRA-QUARTZ-7731";
    let mock = start_mock().await;
    let home = std::path::PathBuf::from(std::env::var_os("USERPROFILE").unwrap());
    let user_data = home.join(".local").join("share").join("opencode");
    let user_state = home.join(".local").join("state").join("opencode");
    let user_cache = home.join(".cache").join("opencode");
    let user_before = names_in(&user_data);
    let files_before = user_files();
    let launch = launch_with_mock(&mock, "mock/m", "mock/m");
    let cwd = launch.cwd.clone();
    spawner::prepare_opencode_dirs(&cwd).expect("dirs");
    let session = AcpSession::spawn_with_timeouts(launch, super::session::default_timeouts()).await.expect("start");
    let (result, _) = ask(&session, &format!("count please, the meeting says {secret}")).await;
    assert!(result.is_ok());
    // The text did reach the model (so the check below is not vacuous) ...
    assert!(mock.requests.lock().unwrap()[0].to_string().contains(secret));
    session.close().await;
    // ... and nothing of it is left: no database, no session folder, nothing in NexQ's OpenCode folder
    // or the sandbox, and nothing new in the user's own OpenCode data folder.
    assert!(!cwd.exists(), "the session folder is deleted with the session");
    let root = super::opencode::opencode_home_dir();
    for name in ["opencode.db", "opencode.db-wal", "opencode.db-shm"] {
        assert!(!root.join(name).exists(), "{name} must not exist");
    }
    let mut found = Vec::new();
    files_holding(&root, secret, &mut found);
    files_holding(&super::super::command::sandbox_dir(), secret, &mut found);
    // Everything OpenCode keeps of the user's, all of it read: its data (the database, the log,
    // snapshots, tool output), its state and its cache.
    for dir in [&user_data, &user_state, &user_cache] {
        files_holding(dir, secret, &mut found);
    }
    assert!(found.is_empty(), "meeting text left in {found:?}");
    assert_eq!(user_files(), files_before, "the user's own OpenCode database or config changed");
    assert_eq!(names_in(&user_data), user_before, "something new in the user's OpenCode data folder");
}
