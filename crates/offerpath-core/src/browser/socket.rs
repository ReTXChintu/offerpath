//! The extension's connection: only our extension may open it, and only the
//! profile the user paired gets to do anything.

use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::State;
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::sync::mpsc;

use super::{
    Browser, Connection, PairingRequest, Waiting, EXTENSION_ID, EXTENSION_VERSION, TOKEN_KEY,
};

/// Chrome stops an idle extension after 30 seconds; a message keeps it alive.
const PING_EVERY: Duration = Duration::from_secs(20);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Hello {
    version: String,
    install_id: String,
    #[serde(default)]
    email: String,
    token: Option<String>,
}

pub(super) async fn connect(
    State(browser): State<Arc<Browser>>,
    headers: HeaderMap,
    upgrade: WebSocketUpgrade,
) -> Response {
    let origin = headers
        .get(header::ORIGIN)
        .and_then(|o| o.to_str().ok())
        .unwrap_or_default();
    if origin != format!("chrome-extension://{EXTENSION_ID}") {
        return StatusCode::FORBIDDEN.into_response();
    }
    upgrade
        .max_message_size(32 * 1024 * 1024)
        .on_upgrade(move |socket| run(browser, socket))
}

async fn run(browser: Arc<Browser>, mut socket: WebSocket) {
    let Ok(Some(Ok(Message::Text(first)))) =
        tokio::time::timeout(Duration::from_secs(10), socket.recv()).await
    else {
        return;
    };
    let Ok(hello) = serde_json::from_str::<Hello>(&first) else {
        return;
    };
    let id = browser.next.fetch_add(1, Ordering::Relaxed);
    let (send, mut outgoing) = mpsc::unbounded_channel::<Value>();
    browser.welcome(id, hello, send);

    let mut ping = tokio::time::interval(PING_EVERY);
    loop {
        tokio::select! {
            message = outgoing.recv() => {
                let Some(message) = message else { break };
                if socket.send(Message::Text(message.to_string().into())).await.is_err() {
                    break;
                }
            }
            _ = ping.tick() => {
                let ping = json!({ "type": "ping" }).to_string();
                if socket.send(Message::Text(ping.into())).await.is_err() {
                    break;
                }
            }
            message = socket.recv() => match message {
                Some(Ok(Message::Text(text))) => browser.answered(id, &text),
                Some(Ok(Message::Close(_)) | Err(_)) | None => break,
                Some(Ok(_)) => {}
            },
        }
    }
    browser.gone(id);
}

impl Browser {
    fn welcome(&self, id: u64, hello: Hello, send: mpsc::UnboundedSender<Value>) {
        let known = self.secrets.get(TOKEN_KEY).ok().flatten();
        let mut state = self.state.lock().unwrap();
        if known.is_some() && known == hello.token {
            if hello.version != *EXTENSION_VERSION {
                // The files on disk are already the new ones.
                let _ = send.send(json!({ "type": "reload", "version": *EXTENSION_VERSION }));
            }
            let _ = send.send(json!({ "type": "ready" }));
            tracing::info!(version = %hello.version, "the Chrome extension connected");
            state.connection = Some(Connection {
                id,
                version: hello.version,
                send,
            });
            return;
        }
        // An old token, or none: it has to be approved (again).
        let code = format!("{:06}", uuid::Uuid::new_v4().as_u128() % 1_000_000);
        let _ = send.send(json!({ "type": "pair", "code": code }));
        state
            .waiting
            .retain(|_, w| w.request.install_id != hello.install_id);
        state.waiting.insert(
            id,
            Waiting {
                version: hello.version,
                request: PairingRequest {
                    install_id: hello.install_id,
                    email: crate::util::truncate(&hello.email, 200),
                    code,
                },
                send,
            },
        );
    }

    fn answered(&self, id: u64, text: &str) {
        let Ok(mut message) = serde_json::from_str::<Value>(text) else {
            return;
        };
        if message["type"] != "reply" {
            return;
        }
        let Some(call) = message["id"].as_u64() else {
            return;
        };
        let mut state = self.state.lock().unwrap();
        // Only the connection that was asked may answer.
        if state.calls.get(&call).map(|(c, _)| *c) != Some(id) {
            return;
        }
        if let Some((_, reply)) = state.calls.remove(&call) {
            let _ = reply.send(match message["error"].as_str() {
                Some(error) => Err(error.to_string()),
                None => Ok(message["result"].take()),
            });
        }
    }

    fn gone(&self, id: u64) {
        let mut state = self.state.lock().unwrap();
        state.waiting.remove(&id);
        // Dropping the senders tells the callers.
        state.calls.retain(|_, (connection, _)| *connection != id);
        if state.connection.as_ref().is_some_and(|c| c.id == id) {
            state.connection = None;
            tracing::info!("the Chrome extension disconnected");
        }
    }
}
