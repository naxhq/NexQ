//! WebSockets through a proxy: open a tunnel (HTTP CONNECT or SOCKS5) to the
//! server, then run the normal TLS and WebSocket handshakes over it.

use std::io;
use std::time::Duration;

use tokio::io::{AsyncRead, AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio_tungstenite::tungstenite::handshake::client::{Request, Response};
use tokio_tungstenite::tungstenite::Error as WsError;
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream};
use url::Url;

use super::config::{connect_failure_message, connect_request, parse_connect_status, ProxyScheme, ProxyTarget};
use super::Active;

/// The socket every streaming speech provider uses.
pub type WsStream = WebSocketStream<MaybeTlsStream<TcpStream>>;

/// How long reaching the proxy and opening the tunnel may take.
const TUNNEL_TIMEOUT: Duration = Duration::from_secs(10);
/// A proxy's answer to CONNECT is a few hundred bytes; more is not a proxy.
const MAX_HEAD: usize = 16 * 1024;

/// `tokio_tungstenite::connect_async` that goes through the proxy when the
/// setting says so.
pub async fn connect(request: Request) -> Result<(WsStream, Response), WsError> {
    connect_with(&super::active(), request).await
}

pub(super) async fn connect_with(active: &Active, request: Request) -> Result<(WsStream, Response), WsError> {
    let target_url = Url::parse(&request.uri().to_string()).ok();
    let proxy = target_url.as_ref().and_then(|u| active.proxy_for(u));
    let (Some(proxy), Some(url)) = (proxy, target_url) else {
        return tokio_tungstenite::connect_async(request).await;
    };
    let host = url.host_str().unwrap_or_default().trim_start_matches('[').trim_end_matches(']').to_string();
    let port = url.port_or_known_default().unwrap_or(443);
    let stream = tokio::time::timeout(TUNNEL_TIMEOUT, open_tunnel(&proxy, &host, port))
        .await
        .map_err(|_| io_error(format!("The proxy {} didn't answer within {} s.", proxy.label(), TUNNEL_TIMEOUT.as_secs())))?
        .map_err(WsError::Io)?;
    tokio_tungstenite::client_async_tls(request, stream).await
}

fn io_error(message: String) -> WsError {
    WsError::Io(io::Error::other(message))
}

async fn open_tunnel(proxy: &ProxyTarget, host: &str, port: u16) -> io::Result<TcpStream> {
    match proxy.scheme {
        ProxyScheme::Http => {
            let mut tcp = TcpStream::connect((proxy.host.as_str(), proxy.port)).await.map_err(|e| {
                io::Error::new(e.kind(), format!("Couldn't reach the proxy {}: {e}", proxy.label()))
            })?;
            tcp.write_all(connect_request(host, port, proxy.auth.as_ref()).as_bytes()).await?;
            let head = read_head(&mut tcp).await?;
            match parse_connect_status(&head) {
                Some(200..=299) => Ok(tcp),
                Some(status) => Err(io::Error::other(connect_failure_message(status, &proxy.label()))),
                None => Err(io::Error::other(format!("The proxy {} sent an answer NexQ can't read.", proxy.label()))),
            }
        }
        ProxyScheme::Https => Err(io::Error::other(
            "Streaming connections can't go through an https:// proxy. Use an http:// or socks5:// address.",
        )),
        ProxyScheme::Socks5 => {
            let addr = (proxy.host.as_str(), proxy.port);
            let target = (host, port);
            let stream = match &proxy.auth {
                Some(a) => {
                    tokio_socks::tcp::Socks5Stream::connect_with_password(addr, target, &a.username, &a.password).await
                }
                None => tokio_socks::tcp::Socks5Stream::connect(addr, target).await,
            }
            .map_err(|e| io::Error::other(format!("The SOCKS proxy {} refused the connection: {e}", proxy.label())))?;
            Ok(stream.into_inner())
        }
    }
}

/// Reads up to the blank line that ends an HTTP head. One byte at a time so
/// nothing past it (the first bytes of the tunnelled stream) is consumed.
async fn read_head<R: AsyncRead + Unpin>(reader: &mut R) -> io::Result<String> {
    let mut head = Vec::with_capacity(256);
    while !head.ends_with(b"\r\n\r\n") {
        if head.len() >= MAX_HEAD {
            return Err(io::Error::other("The proxy's answer was too long."));
        }
        let byte = reader.read_u8().await.map_err(|e| {
            if e.kind() == io::ErrorKind::UnexpectedEof {
                io::Error::other("The proxy closed the connection without answering.")
            } else {
                e
            }
        })?;
        head.push(byte);
    }
    Ok(String::from_utf8_lossy(&head).into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::net::config::{ProxyConfig, ProxyMode};
    use futures::{SinkExt, StreamExt};
    use tokio::net::TcpListener;
    use tokio_tungstenite::tungstenite::client::IntoClientRequest;
    use tokio_tungstenite::tungstenite::Message;

    fn manual(port: u16, username: &str, password: Option<&str>) -> Active {
        let cfg = ProxyConfig {
            mode: ProxyMode::Manual,
            url: format!("http://127.0.0.1:{port}"),
            username: username.into(),
            bypass: String::new(),
        };
        Active::new(cfg, password).unwrap()
    }

    /// An HTTP proxy that answers CONNECT with `status`, then (on 200) is the
    /// WebSocket server itself and echoes one message. Reports the CONNECT head.
    async fn fake_proxy(status: &'static str) -> (u16, tokio::sync::oneshot::Receiver<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let (tx, rx) = tokio::sync::oneshot::channel();
        tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let head = read_head(&mut socket).await.unwrap();
            let _ = tx.send(head);
            socket.write_all(format!("HTTP/1.1 {status}\r\nContent-Length: 0\r\n\r\n").as_bytes()).await.unwrap();
            if status.starts_with("200") {
                let mut ws = tokio_tungstenite::accept_async(socket).await.unwrap();
                if let Some(Ok(Message::Text(text))) = ws.next().await {
                    ws.send(Message::Text(format!("echo:{text}").into())).await.unwrap();
                }
            }
        });
        (port, rx)
    }

    #[tokio::test]
    async fn a_websocket_opens_through_a_connect_tunnel_with_the_credentials() {
        let (port, head) = fake_proxy("200 Connection established").await;
        let active = manual(port, "Aladdin", Some("open sesame"));
        let request = "ws://nexq-ws-test.invalid/v1/listen".into_client_request().unwrap();
        let (mut ws, _) = connect_with(&active, request).await.unwrap();
        ws.send(Message::Text("hi".into())).await.unwrap();
        match ws.next().await {
            Some(Ok(Message::Text(text))) => assert_eq!(text.as_str(), "echo:hi"),
            other => panic!("unexpected {other:?}"),
        }
        let head = head.await.unwrap();
        assert!(head.starts_with("CONNECT nexq-ws-test.invalid:80 HTTP/1.1\r\n"), "{head}");
        assert!(head.contains("Proxy-Authorization: Basic QWxhZGRpbjpvcGVuIHNlc2FtZQ==\r\n"), "{head}");
    }

    #[tokio::test]
    async fn a_proxy_that_refuses_is_reported_in_plain_words() {
        let (port, _head) = fake_proxy("407 Proxy Authentication Required").await;
        let active = manual(port, "", None);
        let request = "wss://api.example.invalid/stream".into_client_request().unwrap();
        let err = connect_with(&active, request).await.expect_err("refused");
        let text = err.to_string();
        assert!(text.contains("user name and password"), "{text}");
        assert!(text.contains(&format!("127.0.0.1:{port}")), "{text}");
    }

    #[tokio::test]
    async fn a_websocket_to_this_machine_skips_the_proxy() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        tokio::spawn(async move {
            let (socket, _) = listener.accept().await.unwrap();
            let _ws = tokio_tungstenite::accept_async(socket).await.unwrap();
            tokio::time::sleep(Duration::from_millis(200)).await;
        });
        // The proxy is a dead port: going there would fail.
        let active = manual(9, "", None);
        let request = format!("ws://127.0.0.1:{port}/").into_client_request().unwrap();
        assert!(connect_with(&active, request).await.is_ok());
    }

    #[tokio::test]
    async fn an_https_proxy_is_refused_for_streaming_with_a_clear_message() {
        let cfg = ProxyConfig { mode: ProxyMode::Manual, url: "https://p.invalid:8443".into(), ..ProxyConfig::default() };
        let active = Active::new(cfg, None).unwrap();
        let request = "wss://api.example.invalid/".into_client_request().unwrap();
        let err = connect_with(&active, request).await.err().unwrap().to_string();
        assert!(err.contains("http:// or socks5://"), "{err}");
    }

    #[tokio::test]
    async fn the_head_stops_at_the_blank_line() {
        let mut data: &[u8] = b"HTTP/1.1 200 OK\r\nA: b\r\n\r\nTUNNELED";
        let head = read_head(&mut data).await.unwrap();
        assert_eq!(head, "HTTP/1.1 200 OK\r\nA: b\r\n\r\n");
        assert_eq!(data, b"TUNNELED");
        let mut short: &[u8] = b"HTTP/1.1 200";
        assert!(read_head(&mut short).await.is_err());
    }
}
