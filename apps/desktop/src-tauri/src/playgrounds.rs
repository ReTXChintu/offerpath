//! Learn's Node helper (docs/learn.md, "The Node helper"): the Tauri
//! commands the Learn pages call to install Node plugins (REST, Testing, ORM)
//! and run their checks. The work is in `offerpath_playgrounds`.
//!
//! Nothing here touches the job hunt: no Claude, no Chrome, no approvals.
//! Packs come only from this app's own server (`/api/v1/playgrounds/files/…`),
//! the Node runtime only from nodejs.org, both checked by sha256.

use std::collections::BTreeMap;
use std::sync::Arc;

use offerpath_core::backend_url;
use offerpath_core::error::UserFacingError;
use offerpath_playgrounds::manager::IDLE_STOP;
use offerpath_playgrounds::{
    HelperInfo, HelperStatus, InstallRequest, LocalPlugin, PackRef, Playgrounds, Progress,
    RunRequest,
};
use serde::Deserialize;
use tauri::ipc::Channel;
use tauri::State;

type Pg<'a> = State<'a, Arc<Playgrounds>>;
type R<T> = Result<T, UserFacingError>;

fn err(e: offerpath_playgrounds::Error) -> UserFacingError {
    UserFacingError {
        code: "PLAYGROUND".into(),
        message: e.to_string(),
        details: None,
        recoverable: true,
    }
}

/// Stops the helper after `IDLE_STOP` without a run (mongod and Vitest go with it).
pub fn spawn_idle_stop(pg: Arc<Playgrounds>) {
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(60)).await;
            pg.stop_if_idle(IDLE_STOP).await;
        }
    });
}

#[tauri::command]
pub async fn playground_status(pg: Pg<'_>) -> R<HelperStatus> {
    Ok(pg.status().await)
}

#[tauri::command]
pub async fn playground_helper_start(pg: Pg<'_>) -> R<HelperInfo> {
    pg.start_helper().await.map_err(err)
}

#[tauri::command]
pub async fn playground_helper_stop(pg: Pg<'_>) -> R<()> {
    pg.stop_helper().await;
    Ok(())
}

/// A dependency pack as the registry lists it; the URL is built here, on this app's server.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackInput {
    file: String,
    sha256: String,
    size: u64,
    deps: String,
}

/// Installs or updates a Node plugin on this computer: the pinned Node (once),
/// the dependency pack (when it changed) and the plugin's files.
#[tauri::command]
pub async fn playground_install(
    pg: Pg<'_>,
    plugin_id: String,
    version: String,
    files: BTreeMap<String, String>,
    pack: Option<PackInput>,
    on_progress: Channel<Progress>,
) -> R<LocalPlugin> {
    if let Some(p) = &pack {
        let plain = !p.file.is_empty()
            && p.file
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
            && !p.file.starts_with('.');
        if !plain {
            return Err(err(offerpath_playgrounds::Error::Invalid(
                "not a pack file name".into(),
            )));
        }
    }
    let pack = pack.map(|p| PackRef {
        url: format!(
            "{}/v1/playgrounds/files/{}",
            backend_url::api_base(&backend_url::configured()),
            p.file
        ),
        file: p.file,
        sha256: p.sha256,
        size: p.size,
        deps: p.deps,
    });
    let progress = Arc::new(move |p: Progress| {
        let _ = on_progress.send(p);
    });
    let id = plugin_id.clone();
    pg.install(
        InstallRequest {
            plugin_id,
            version,
            files,
            pack,
        },
        progress,
    )
    .await
    .map_err(|e| {
        tracing::warn!(plugin = %id, error = %e, "a Learn plugin did not install");
        err(e)
    })
}

#[tauri::command]
pub async fn playground_remove(pg: Pg<'_>, plugin_id: String) -> R<()> {
    pg.remove(&plugin_id).await.map_err(err)
}

/// Checks the learner's code for one step; resolves to a CheckRun.
#[tauri::command]
pub async fn playground_run(
    pg: Pg<'_>,
    plugin_id: String,
    step: serde_json::Value,
    code: String,
) -> R<serde_json::Value> {
    pg.run(RunRequest {
        plugin_id,
        step,
        code,
    })
    .await
    .map_err(err)
}
