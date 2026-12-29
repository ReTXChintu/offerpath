//! The Offerpath extension's side of the desktop: a small server on
//! `127.0.0.1` that the extension connects to (a WebSocket) and that a Claude
//! run uses as its browser tools (MCP over HTTP). See
//! `docs/browser-extension.md`.
//!
//! Chrome can have several profiles, each with its own accounts. The
//! extension is paired from exactly one of them, by the user, so a run can
//! never end up in another one (on 2026-12-29 it did, through Claude's
//! extension, and three applications went out from a work account).
//!
//! What a run may do is decided here, not in the page or the prompt: which
//! tools ([`Access`]), which files it may upload, and which Gmail account.

mod files;
mod mcp;
pub mod rules;
mod socket;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::{mpsc, oneshot};

use crate::error::{CoreError, CoreResult};
use crate::secrets::SecretStore;
use crate::util::new_id;

pub use files::{write_extension, EXTENSION_VERSION};

/// The extension's id, fixed by the public key in its manifest. Chrome sends
/// it as the connection's `Origin`, which no web page can fake.
pub const EXTENSION_ID: &str = "dlohclecfdehamgephgmpaljbofgpnmh";
/// Tried in turn; the extension looks at the same ones.
const PORTS: [u16; 3] = [47651, 47652, 47653];
/// The name of the MCP server in a Claude run.
pub const SERVER_NAME: &str = "offerpath-chrome";
pub const TOOL_PREFIX: &str = "mcp__offerpath-chrome__";
/// Contains the words [`crate::claude::protocol`] looks for, so a run without
/// a browser waits for it and is repeated.
const NOT_CONNECTED: &str = "Browser extension is not connected. Open Chrome with the profile that has the Offerpath extension.";

const TOKEN_KEY: &str = "browser-extension-token";
const PROFILE_KEY: &str = "browser-extension-profile";

/// The Chrome profile the user paired.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairedProfile {
    /// The Google account of the Chrome profile; empty when it has none.
    pub email: String,
    pub install_id: String,
}

/// A Chrome profile that asks to be paired.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingRequest {
    pub install_id: String,
    pub email: String,
    /// Shown here and in the extension, so the user approves the right one.
    pub code: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserStatus {
    /// Whether the app is listening for the extension at all.
    pub listening: bool,
    pub paired: Option<PairedProfile>,
    pub connected: bool,
    pub extension_version: Option<String>,
    /// The version this app ships.
    pub latest_version: String,
    pub requests: Vec<PairingRequest>,
    /// The folder to load in `chrome://extensions`.
    pub folder: String,
}

/// What one Claude run may do in the browser.
#[derive(Debug, Clone, Default)]
pub struct Access {
    /// Fill in forms and upload files, besides looking and clicking.
    pub fill_forms: bool,
    /// The only folders files may be uploaded from.
    pub upload_dirs: Vec<PathBuf>,
    /// The only Gmail account that may be used: the candidate's own.
    pub gmail_account: String,
}

struct Connection {
    id: u64,
    version: String,
    send: mpsc::UnboundedSender<Value>,
}

struct Waiting {
    version: String,
    request: PairingRequest,
    send: mpsc::UnboundedSender<Value>,
}

type Reply = Result<Value, String>;

#[derive(Default)]
struct State {
    port: Option<u16>,
    connection: Option<Connection>,
    /// Keyed by connection id.
    waiting: HashMap<u64, Waiting>,
    /// Calls the extension hasn't answered yet, with their connection.
    calls: HashMap<u64, (u64, oneshot::Sender<Reply>)>,
    /// The runs that may use the browser now, by their token.
    runs: HashMap<String, Access>,
}

pub struct Browser {
    secrets: Arc<dyn SecretStore>,
    folder: PathBuf,
    state: Mutex<State>,
    next: AtomicU64,
}

impl Browser {
    pub fn new(secrets: Arc<dyn SecretStore>, folder: PathBuf) -> Arc<Self> {
        Arc::new(Self {
            secrets,
            folder,
            state: Mutex::default(),
            next: AtomicU64::new(1),
        })
    }

    /// Start listening. Failing (every port taken) leaves the app working
    /// without the extension, and `listening: false` in the status.
    pub async fn start(self: &Arc<Self>) {
        if let Err(error) = write_extension(&self.folder) {
            tracing::warn!(%error, "could not write the Chrome extension's files");
        }
        for port in PORTS {
            match tokio::net::TcpListener::bind(("127.0.0.1", port)).await {
                Ok(listener) => {
                    self.serve(listener);
                    return;
                }
                Err(error) => tracing::debug!(port, %error, "browser port not free"),
            }
        }
        tracing::warn!("no free port for the Offerpath extension");
    }

    /// Serve on a listener that is already bound (tests use a free port).
    pub fn serve(self: &Arc<Self>, listener: tokio::net::TcpListener) {
        self.state.lock().unwrap().port = listener.local_addr().ok().map(|a| a.port());
        let app = axum::Router::new()
            .route("/extension", axum::routing::get(socket::connect))
            .route("/mcp", axum::routing::post(mcp::handle))
            .with_state(self.clone());
        tokio::spawn(async move {
            if let Err(error) = axum::serve(listener, app).await {
                tracing::error!(%error, "the browser server stopped");
            }
        });
    }

    // ---- pairing ------------------------------------------------------------------

    pub fn paired(&self) -> Option<PairedProfile> {
        self.secrets.get(TOKEN_KEY).ok().flatten()?;
        let saved = self.secrets.get(PROFILE_KEY).ok().flatten()?;
        serde_json::from_str(&saved).ok()
    }

    pub fn connected(&self) -> bool {
        self.state.lock().unwrap().connection.is_some()
    }

    pub fn status(&self) -> BrowserStatus {
        let paired = self.paired();
        let state = self.state.lock().unwrap();
        let mut requests: Vec<_> = state.waiting.values().map(|w| w.request.clone()).collect();
        requests.sort_by(|a, b| a.email.cmp(&b.email));
        BrowserStatus {
            listening: state.port.is_some(),
            paired,
            connected: state.connection.is_some(),
            extension_version: state.connection.as_ref().map(|c| c.version.clone()),
            latest_version: EXTENSION_VERSION.clone(),
            requests,
            folder: self.folder.to_string_lossy().to_string(),
        }
    }

    /// The user approved a profile: it replaces any profile paired before.
    pub fn approve(&self, install_id: &str) -> CoreResult<()> {
        let mut state = self.state.lock().unwrap();
        let Some(id) = state
            .waiting
            .iter()
            .find(|(_, w)| w.request.install_id == install_id)
            .map(|(id, _)| *id)
        else {
            return Err(CoreError::Validation(
                "That Chrome profile isn't waiting any more. Open the extension and click Connect."
                    .into(),
            ));
        };
        let profile = PairedProfile {
            email: state.waiting[&id].request.email.clone(),
            install_id: install_id.to_string(),
        };
        let token = format!("{}{}", new_id(), new_id());
        self.secrets.set(TOKEN_KEY, &token)?;
        self.secrets
            .set(PROFILE_KEY, &serde_json::to_string(&profile)?)?;
        let waiting = state.waiting.remove(&id).expect("found above");
        if let Some(old) = state.connection.take() {
            let _ = old.send.send(json!({ "type": "refused" }));
        }
        let _ = waiting
            .send
            .send(json!({ "type": "paired", "token": token }));
        if waiting.version != *EXTENSION_VERSION {
            let _ = waiting
                .send
                .send(json!({ "type": "reload", "version": *EXTENSION_VERSION }));
        }
        let _ = waiting.send.send(json!({ "type": "ready" }));
        state.connection = Some(Connection {
            id,
            version: waiting.version,
            send: waiting.send,
        });
        tracing::info!("a Chrome profile was paired");
        Ok(())
    }

    pub fn refuse(&self, install_id: &str) {
        let mut state = self.state.lock().unwrap();
        state.waiting.retain(|_, w| {
            let keep = w.request.install_id != install_id;
            if !keep {
                let _ = w.send.send(json!({ "type": "refused" }));
            }
            keep
        });
    }

    pub fn unpair(&self) -> CoreResult<()> {
        self.secrets.delete(TOKEN_KEY)?;
        self.secrets.delete(PROFILE_KEY)?;
        if let Some(old) = self.state.lock().unwrap().connection.take() {
            let _ = old.send.send(json!({ "type": "refused" }));
        }
        Ok(())
    }

    // ---- a Claude run ---------------------------------------------------------------

    /// Let one run use the browser until the returned guard is dropped.
    pub fn open(self: &Arc<Self>, access: Access) -> CoreResult<RunAccess> {
        let mut state = self.state.lock().unwrap();
        let port = state.port.ok_or_else(|| CoreError::ChromeNotConnected {
            details: "Offerpath couldn't open a local port for its Chrome extension".into(),
        })?;
        let token = format!("{}{}", new_id(), new_id());
        state.runs.insert(token.clone(), access);
        Ok(RunAccess {
            browser: self.clone(),
            token,
            port,
        })
    }

    fn access(&self, token: &str) -> Option<Access> {
        self.state.lock().unwrap().runs.get(token).cloned()
    }

    /// Ask the extension to do one thing.
    async fn call(&self, method: &str, params: Value) -> Reply {
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        let (tx, rx) = oneshot::channel();
        {
            let mut state = self.state.lock().unwrap();
            let Some(connection) = &state.connection else {
                return Err(NOT_CONNECTED.into());
            };
            let message = json!({ "type": "call", "id": id, "method": method, "params": params });
            if connection.send.send(message).is_err() {
                return Err(NOT_CONNECTED.into());
            }
            let connection = connection.id;
            state.calls.insert(id, (connection, tx));
        }
        match tokio::time::timeout(Duration::from_secs(60), rx).await {
            Ok(Ok(reply)) => reply,
            Ok(Err(_)) => Err(NOT_CONNECTED.into()),
            Err(_) => {
                self.state.lock().unwrap().calls.remove(&id);
                Err("The browser took too long. Take a screenshot to see where the page is.".into())
            }
        }
    }
}

/// A run's permission to use the browser; dropping it takes it away.
pub struct RunAccess {
    browser: Arc<Browser>,
    token: String,
    port: u16,
}

impl RunAccess {
    /// The `--mcp-config` that gives a Claude run these tools.
    pub fn mcp_config(&self) -> Value {
        json!({ "mcpServers": { SERVER_NAME: {
            "type": "http",
            "url": format!("http://127.0.0.1:{}/mcp", self.port),
            "headers": { "Authorization": format!("Bearer {}", self.token) },
        }}})
    }
}

impl Drop for RunAccess {
    fn drop(&mut self) {
        self.browser.state.lock().unwrap().runs.remove(&self.token);
    }
}
