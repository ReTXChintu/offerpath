//! [`Playgrounds`]: what the Tauri commands call. It owns the helper process
//! (started on the first run, stopped when idle, on request, or when the app
//! quits), installs and removes Node plugins, and turns a run request from
//! the Learn page into a helper job. The page never names a path: the
//! plugin's folder, harness and limits come from its installed files.

use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::Mutex;

use crate::helper::{write_scripts, HelperInfo, Limits, NodeHelper};
use crate::store::{self, InstallRequest, LocalPlugin, OnProgress, Progress};
use crate::{runtime, valid_id, Error, Paths, Result};

/// The helper stops after this long without a run (mongod and friends go with it).
pub const IDLE_STOP: Duration = Duration::from_secs(15 * 60);

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunRequest {
    pub plugin_id: String,
    /// The step as the page has it: id, key, title, check, starter, solution, checks, extra.
    pub step: Value,
    pub code: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HelperStatus {
    /// `win32-x64` and so on.
    pub platform: String,
    /// Whether a Node build is pinned for this computer.
    pub supported: bool,
    pub node_installed: bool,
    pub node_version: String,
    /// The pinned Node's download size, when known.
    pub node_download_size: Option<u64>,
    pub running: Option<HelperInfo>,
    pub plugins: Vec<LocalPlugin>,
}

struct Running {
    helper: Arc<NodeHelper>,
    last_used: Arc<std::sync::Mutex<Instant>>,
}

impl Running {
    fn touch(&self) {
        if let Ok(mut t) = self.last_used.lock() {
            *t = Instant::now();
        }
    }
    fn idle_for(&self) -> Duration {
        self.last_used
            .lock()
            .map(|t| t.elapsed())
            .unwrap_or_default()
    }
}

pub struct Playgrounds {
    pub paths: Paths,
    http: reqwest::Client,
    helper: Mutex<Option<Running>>,
    /// One install or removal at a time: they share Node's download and the helper.
    installing: Mutex<()>,
    limits: Limits,
}

/// The node runtime fields of an installed plugin's manifest.
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct NodeRuntime {
    kind: String,
    harness: Option<String>,
    services: Option<String>,
    timeout_ms: Option<u64>,
    memory_mb: Option<u64>,
}

impl Playgrounds {
    pub fn new(root: impl Into<PathBuf>) -> Arc<Self> {
        Self::with_limits(root, Limits::default())
    }

    pub fn with_limits(root: impl Into<PathBuf>, limits: Limits) -> Arc<Self> {
        Arc::new(Self {
            paths: Paths::new(root),
            http: crate::download::http_client(),
            helper: Mutex::new(None),
            installing: Mutex::new(()),
            limits,
        })
    }

    pub async fn status(&self) -> HelperStatus {
        let pin = runtime::pin();
        let platform = runtime::platform_key();
        let build = pin.builds.get(&platform);
        let mut guard = self.helper.lock().await;
        if let Some(r) = guard.as_ref() {
            if !r.helper.is_running().await {
                *guard = None;
            }
        }
        HelperStatus {
            supported: build.is_some(),
            node_installed: runtime::installed_node(&self.paths).is_some(),
            node_version: pin.version.clone(),
            node_download_size: build.and_then(|b| b.size),
            running: guard.as_ref().map(|r| r.helper.info.clone()),
            plugins: store::list(&self.paths),
            platform,
        }
    }

    /// Downloads the pinned Node if needed.
    pub async fn ensure_node(&self, progress: OnProgress) -> Result<PathBuf> {
        let p = progress.clone();
        runtime::ensure_node(&self.http, &self.paths, &move |done, total| {
            p(Progress {
                stage: "node",
                done,
                total,
            })
        })
        .await
    }

    /// Installs or updates a plugin (with the Node runtime when it has a pack).
    pub async fn install(&self, req: InstallRequest, progress: OnProgress) -> Result<LocalPlugin> {
        let _one = self.installing.lock().await;
        if req.pack.is_some() {
            self.ensure_node(progress.clone()).await?;
        }
        // Runs must not read a pack while it is swapped.
        self.stop_helper().await;
        store::install(&self.http, &self.paths, req, progress).await
    }

    /// Removes a plugin from this computer (progress stays on the server).
    pub async fn remove(&self, plugin_id: &str) -> Result<()> {
        let _one = self.installing.lock().await;
        self.stop_helper().await;
        store::remove(&self.paths, plugin_id).await
    }

    /// Starts the helper unless it runs, and returns it.
    pub async fn start_helper(&self) -> Result<HelperInfo> {
        let mut guard = self.helper.lock().await;
        self.ensure_running(&mut guard).await?;
        Ok(guard
            .as_ref()
            .map(|r| r.helper.info.clone())
            .expect("running"))
    }

    async fn ensure_running(&self, guard: &mut Option<Running>) -> Result<()> {
        if let Some(r) = guard.as_ref() {
            if r.helper.is_running().await {
                return Ok(());
            }
            tracing::warn!(stderr = %r.helper.stderr_tail(), "the Node helper had stopped");
            *guard = None;
        }
        let node = runtime::installed_node(&self.paths)
            .ok_or_else(|| Error::NotInstalled("Node for Learn's desktop helper".to_string()))?;
        let script = write_scripts(&self.paths.helper_dir())?;
        let roots: Vec<PathBuf> = store::list(&self.paths)
            .into_iter()
            .map(|p| self.paths.plugin_root(&p.plugin_id))
            .collect();
        let helper = NodeHelper::start(&node, &script, &roots, self.limits).await?;
        tracing::info!(pid = helper.info.pid, node = %helper.info.node, "started Learn's Node helper");
        *guard = Some(Running {
            helper: Arc::new(helper),
            last_used: Arc::new(std::sync::Mutex::new(Instant::now())),
        });
        Ok(())
    }

    /// Stops the helper and everything it started. Safe to call when it isn't running.
    pub async fn stop_helper(&self) {
        let running = self.helper.lock().await.take();
        if let Some(r) = running {
            r.helper.stop(Duration::from_secs(8)).await;
            tracing::info!("stopped Learn's Node helper");
        }
    }

    /// Stops the helper if no run used it for `idle`. Call it now and then.
    pub async fn stop_if_idle(&self, idle: Duration) -> bool {
        let idle_for = self.helper.lock().await.as_ref().map(Running::idle_for);
        if idle_for.is_some_and(|d| d >= idle) {
            self.stop_helper().await;
            return true;
        }
        false
    }

    /// Checks the learner's code for one step of an installed Node plugin.
    /// Resolves to a CheckRun (docs/learn.md); a helper that hangs is killed
    /// and the run reported as stopped.
    pub async fn run(&self, req: RunRequest) -> Result<Value> {
        if !valid_id(&req.plugin_id) {
            return Err(Error::Invalid("not a plugin id".into()));
        }
        let local = store::read_local(&self.paths, &req.plugin_id)
            .ok_or_else(|| Error::NotInstalled(format!("The {} plugin", req.plugin_id)))?;
        let root = self.paths.plugin_root(&req.plugin_id);
        let content = self.paths.content_dir(&req.plugin_id, &local.version);
        let manifest: Value =
            serde_json::from_str(&tokio::fs::read_to_string(content.join("plugin.json")).await?)
                .map_err(|e| Error::Invalid(format!("plugin.json: {e}")))?;
        let rt: NodeRuntime =
            serde_json::from_value(manifest.get("runtime").cloned().unwrap_or_default())
                .unwrap_or_default();
        if rt.kind != "node" {
            return Err(Error::Invalid(format!(
                "{} is not a Node plugin",
                req.plugin_id
            )));
        }
        let harness = rt
            .harness
            .ok_or_else(|| Error::Invalid("the plugin names no harness".into()))?;
        let timeout_ms = rt.timeout_ms.unwrap_or(10_000).clamp(500, 120_000);
        let job = json!({
            "root": root,
            "content": content,
            "harness": harness,
            "services": rt.services,
            "timeoutMs": timeout_ms,
            "memoryMb": rt.memory_mb.unwrap_or(256),
            "setupTimeoutMs": 60_000,
            "step": req.step,
            "code": req.code,
        });
        // The helper keeps its own limits; this only catches a helper that hangs.
        // Services (an in-memory MongoDB) may take minutes to start the first time.
        let backstop = Duration::from_millis(timeout_ms)
            + Duration::from_secs(if rt.services.is_some() { 6 * 60 } else { 75 });

        // The lock is held only to find the helper: status and other runs don't wait for this one.
        let (helper, last_used) = {
            let mut guard = self.helper.lock().await;
            self.ensure_running(&mut guard).await?;
            let running = guard.as_ref().expect("running");
            running.touch();
            (running.helper.clone(), running.last_used.clone())
        };
        let result = helper.run(job, backstop).await;
        if let Ok(mut t) = last_used.lock() {
            *t = Instant::now();
        }
        match result {
            Ok(run) => Ok(run),
            Err(e) => {
                tracing::warn!(error = %e, stderr = %helper.stderr_tail(), "Learn's Node helper failed a run");
                helper.kill().await;
                let mut guard = self.helper.lock().await;
                if guard
                    .as_ref()
                    .is_some_and(|r| Arc::ptr_eq(&r.helper, &helper))
                {
                    *guard = None;
                }
                Ok(stopped_run(&format!(
                    "The desktop helper stopped answering, so it was restarted ({e}). Check again."
                )))
            }
        }
    }
}

/// A run that was stopped, in the CheckRun shape the page shows.
pub fn stopped_run(message: &str) -> Value {
    json!({
        "passed": false,
        "stopped": true,
        "checks": [{ "id": "run", "label": "Your code finishes in time", "ok": false, "message": message }],
        "output": [{ "type": "text", "tone": "error", "text": message }],
        "ms": 0,
    })
}
