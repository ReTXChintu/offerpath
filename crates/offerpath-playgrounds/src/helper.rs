//! The Node helper process (`packages/playgrounds/node-helper/helper.mjs`).
//!
//! One long-lived `node helper.mjs`, started with a minimal environment (no
//! tokens, keys or `.env` values), `--max-old-space-size`, and on Windows
//! inside a Job Object that caps each process's memory and kills them all
//! when the helper goes. It speaks one JSON message per line on stdin and
//! stdout; each check run gets its own child process with the plugin's time
//! limit (the helper enforces it; [`NodeHelper::run`] has a backstop).

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::oneshot;

use crate::{Error, Result};

/// The helper's scripts, from this build. Written next to each other on start.
pub const HELPER_JS: &str = include_str!("../../../packages/playgrounds/node-helper/helper.mjs");
pub const RUN_CHILD_JS: &str =
    include_str!("../../../packages/playgrounds/node-helper/run-child.mjs");

/// Writes the helper's scripts to `dir` (only when they changed) and returns helper.mjs.
pub fn write_scripts(dir: &Path) -> Result<PathBuf> {
    std::fs::create_dir_all(dir)?;
    for (name, text) in [("helper.mjs", HELPER_JS), ("run-child.mjs", RUN_CHILD_JS)] {
        let path = dir.join(name);
        if std::fs::read_to_string(&path).ok().as_deref() != Some(text) {
            std::fs::write(&path, text)?;
        }
    }
    Ok(dir.join("helper.mjs"))
}

#[derive(Debug, Clone, Copy)]
pub struct Limits {
    /// V8 heap of the helper process itself.
    pub helper_heap_mb: u64,
    /// Hard cap per process in the job (Windows): runs, Vitest, mongod.
    pub process_memory_mb: u64,
    /// How long the helper may take to say it is ready.
    pub start_timeout: Duration,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            helper_heap_mb: 256,
            process_memory_mb: 2048,
            start_timeout: Duration::from_secs(30),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HelperInfo {
    pub pid: u32,
    /// Node's version, e.g. "v22.24.0".
    pub node: String,
}

type Pending = Arc<Mutex<HashMap<String, oneshot::Sender<Value>>>>;

pub struct NodeHelper {
    child: tokio::sync::Mutex<Child>,
    stdin: tokio::sync::Mutex<ChildStdin>,
    pending: Pending,
    stderr: Arc<Mutex<String>>,
    next_id: AtomicU64,
    pub info: HelperInfo,
    #[cfg(windows)]
    job: std::sync::Mutex<Option<crate::job::Job>>,
}

/// Only what Node and Windows need to start processes: nothing of the user's.
fn minimal_env() -> Vec<(String, String)> {
    const KEEP: &[&str] = &[
        "PATH",
        "Path",
        "SystemRoot",
        "SYSTEMROOT",
        "windir",
        "COMSPEC",
        "PATHEXT",
        "LANG",
    ];
    std::env::vars()
        .filter(|(k, _)| KEEP.contains(&k.as_str()))
        .collect()
}

impl NodeHelper {
    /// Starts `node helper.mjs <roots…>` and waits for its "ready" line.
    /// `roots` are plugin folders whose old work folders it may clear.
    pub async fn start(
        node: &Path,
        helper_js: &Path,
        roots: &[PathBuf],
        limits: Limits,
    ) -> Result<Self> {
        let mut cmd = Command::new(node);
        cmd.arg(format!("--max-old-space-size={}", limits.helper_heap_mb))
            .arg(helper_js)
            .args(roots)
            .env_clear()
            .envs(minimal_env())
            .current_dir(helper_js.parent().unwrap_or(Path::new(".")))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);
        #[cfg(windows)]
        {
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        let mut child = cmd
            .spawn()
            .map_err(|e| Error::Helper(format!("could not start Node: {e}")))?;
        let pid = child.id().unwrap_or(0);

        #[cfg(windows)]
        let job = match crate::job::Job::new(limits.process_memory_mb) {
            Ok(job) => match job.assign(pid) {
                Ok(()) => Some(job),
                Err(e) => {
                    tracing::warn!(error = %e, "could not put the Node helper in a job object");
                    None
                }
            },
            Err(e) => {
                tracing::warn!(error = %e, "could not create a job object for the Node helper");
                None
            }
        };

        let stdin = child.stdin.take().expect("piped stdin");
        let stdout = child.stdout.take().expect("piped stdout");
        let stderr_pipe = child.stderr.take().expect("piped stderr");
        let pending: Pending = Arc::default();
        let stderr = Arc::new(Mutex::new(String::new()));

        let (ready_tx, ready_rx) = oneshot::channel::<Value>();
        {
            let pending = pending.clone();
            tokio::spawn(async move {
                let mut ready = Some(ready_tx);
                let mut lines = BufReader::new(stdout).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let Ok(msg) = serde_json::from_str::<Value>(&line) else {
                        continue;
                    };
                    match msg.get("type").and_then(Value::as_str) {
                        Some("ready") => {
                            if let Some(tx) = ready.take() {
                                let _ = tx.send(msg);
                            }
                        }
                        _ => {
                            if let Some(id) = msg.get("id").and_then(Value::as_str) {
                                let tx = pending.lock().ok().and_then(|mut p| p.remove(id));
                                if let Some(tx) = tx {
                                    let _ = tx.send(msg);
                                }
                            }
                        }
                    }
                }
                // The helper is gone: every waiting run gets an answer now.
                if let Ok(mut p) = pending.lock() {
                    p.clear();
                }
            });
        }
        {
            let stderr = stderr.clone();
            tokio::spawn(async move {
                let mut lines = BufReader::new(stderr_pipe).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    tracing::debug!(target: "learn_node_helper", "{line}");
                    if let Ok(mut s) = stderr.lock() {
                        s.push_str(&line);
                        s.push('\n');
                        if s.len() > 20_000 {
                            let cut = s.len() - 10_000;
                            let cut = (cut..s.len()).find(|i| s.is_char_boundary(*i)).unwrap_or(0);
                            s.drain(..cut);
                        }
                    }
                }
            });
        }

        let ready = match tokio::time::timeout(limits.start_timeout, ready_rx).await {
            Ok(Ok(msg)) => msg,
            _ => {
                let _ = child.start_kill();
                let err = stderr.lock().map(|s| s.clone()).unwrap_or_default();
                return Err(Error::Helper(format!(
                    "it did not start{}",
                    if err.is_empty() {
                        String::new()
                    } else {
                        format!(": {}", err.trim())
                    }
                )));
            }
        };
        let info = HelperInfo {
            pid,
            node: ready
                .get("node")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
        };
        Ok(Self {
            child: tokio::sync::Mutex::new(child),
            stdin: tokio::sync::Mutex::new(stdin),
            pending,
            stderr,
            next_id: AtomicU64::new(1),
            info,
            #[cfg(windows)]
            job: std::sync::Mutex::new(job),
        })
    }

    pub async fn is_running(&self) -> bool {
        matches!(self.child.lock().await.try_wait(), Ok(None))
    }

    /// The last lines the helper wrote to stderr, for diagnostics.
    pub fn stderr_tail(&self) -> String {
        self.stderr.lock().map(|s| s.clone()).unwrap_or_default()
    }

    async fn request(&self, mut msg: Value, timeout: Duration) -> Result<Value> {
        let id = format!("r{}", self.next_id.fetch_add(1, Ordering::Relaxed));
        msg["id"] = json!(id);
        let (tx, rx) = oneshot::channel();
        self.pending
            .lock()
            .map_err(|_| Error::Helper("lock poisoned".into()))?
            .insert(id.clone(), tx);
        let line = format!("{msg}\n");
        {
            let mut stdin = self.stdin.lock().await;
            if let Err(e) = stdin.write_all(line.as_bytes()).await {
                self.pending.lock().ok().map(|mut p| p.remove(&id));
                return Err(Error::Helper(format!("it has stopped ({e})")));
            }
            let _ = stdin.flush().await;
        }
        match tokio::time::timeout(timeout, rx).await {
            Ok(Ok(reply)) => Ok(reply),
            Ok(Err(_)) => Err(Error::Helper("it stopped during the run".into())),
            Err(_) => {
                self.pending.lock().ok().map(|mut p| p.remove(&id));
                Err(Error::Helper(format!(
                    "no answer in {} seconds",
                    timeout.as_secs()
                )))
            }
        }
    }

    /// Runs one check. `job` is the helper's run message without `type` and
    /// `id`; `timeout` is the backstop past the helper's own limits.
    pub async fn run(&self, mut job: Value, timeout: Duration) -> Result<Value> {
        job["type"] = json!("run");
        let reply = self.request(job, timeout).await?;
        reply
            .get("run")
            .cloned()
            .ok_or_else(|| Error::Helper("an answer without a result".into()))
    }

    /// How many runs are in flight.
    pub async fn ping(&self) -> Result<u64> {
        let reply = self
            .request(json!({ "type": "ping" }), Duration::from_secs(5))
            .await?;
        Ok(reply.get("running").and_then(Value::as_u64).unwrap_or(0))
    }

    /// Asks the helper to stop (it ends its runs and services), then kills
    /// whatever is left after `grace`.
    pub async fn stop(&self, grace: Duration) {
        {
            let mut stdin = self.stdin.lock().await;
            let _ = stdin.write_all(b"{\"type\":\"stop\"}\n").await;
            let _ = stdin.flush().await;
        }
        let exited = {
            let mut child = self.child.lock().await;
            tokio::time::timeout(grace, child.wait()).await.is_ok()
        };
        if !exited {
            self.kill().await;
        }
        #[cfg(windows)]
        if let Some(job) = self.job.lock().ok().and_then(|mut j| j.take()) {
            // mongod or a Vitest worker that outlived the helper.
            job.terminate();
        }
    }

    /// Ends the helper and everything it started, now.
    pub async fn kill(&self) {
        #[cfg(windows)]
        if let Ok(job) = self.job.lock() {
            if let Some(job) = job.as_ref() {
                job.terminate();
            }
        }
        let mut child = self.child.lock().await;
        let _ = child.start_kill();
        let _ = tokio::time::timeout(Duration::from_secs(5), child.wait()).await;
    }
}
