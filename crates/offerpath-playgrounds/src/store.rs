//! Node plugins on disk: their files and their dependency packs.
//!
//! Install writes the plugin's files to `content/<version>/` and, when the
//! pack changed, downloads it (sha256 checked), unpacks it next to the old
//! one and only then swaps it in. So an update keeps the old version working
//! until the new one is ready, and a failed download changes nothing.
//! Remove deletes the plugin's folder; progress lives on the server and stays.

use std::collections::BTreeMap;
use std::path::{Component, Path, PathBuf};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::download::download_verified;
use crate::{valid_id, valid_version, Error, Paths, Result};

/// A dependency pack to install: the archive's name on the server, its
/// sha256 and size (from the registry), and its version.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackRef {
    pub url: String,
    pub file: String,
    pub sha256: String,
    pub size: u64,
    pub deps: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallRequest {
    pub plugin_id: String,
    pub version: String,
    /// The plugin's files: path (relative, `/`-separated) → text.
    pub files: BTreeMap<String, String>,
    pub pack: Option<PackRef>,
}

/// What is installed on this computer, kept in `plugins/<id>/installed.json`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LocalPlugin {
    pub plugin_id: String,
    pub version: String,
    pub deps: Option<String>,
    pub pack_sha256: Option<String>,
    /// Bytes on disk: files and pack.
    pub installed_size: u64,
    /// Seconds since 1970.
    pub installed_at: u64,
}

/// Install progress for the Learn page.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    /// `node`, `download`, `unpack`, `files` or `done`.
    pub stage: &'static str,
    pub done: u64,
    pub total: Option<u64>,
}

pub type OnProgress = Arc<dyn Fn(Progress) + Send + Sync>;

const STATE_FILE: &str = "installed.json";

pub fn read_local(paths: &Paths, id: &str) -> Option<LocalPlugin> {
    let text = std::fs::read_to_string(paths.plugin_root(id).join(STATE_FILE)).ok()?;
    serde_json::from_str(&text).ok()
}

/// Every plugin installed on this computer.
pub fn list(paths: &Paths) -> Vec<LocalPlugin> {
    let Ok(dirs) = std::fs::read_dir(paths.plugins_dir()) else {
        return Vec::new();
    };
    let mut out: Vec<LocalPlugin> = dirs
        .flatten()
        .filter_map(|d| read_local(paths, &d.file_name().to_string_lossy()))
        .collect();
    out.sort_by(|a, b| a.plugin_id.cmp(&b.plugin_id));
    out
}

/// A plugin file's path, refused if it could leave the plugin's folder.
fn safe_relative(path: &str) -> Result<PathBuf> {
    let p = Path::new(path);
    let ok = !path.is_empty()
        && !path.contains('\\')
        && !path.contains(':')
        && p.components().all(|c| matches!(c, Component::Normal(_)));
    if !ok {
        return Err(Error::Invalid(format!("not a plugin file path: {path}")));
    }
    Ok(p.to_path_buf())
}

fn dir_size(dir: &Path) -> u64 {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return 0;
    };
    entries
        .flatten()
        .map(|e| match e.file_type() {
            Ok(t) if t.is_dir() => dir_size(&e.path()),
            Ok(_) => e.metadata().map(|m| m.len()).unwrap_or(0),
            Err(_) => 0,
        })
        .sum()
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Removes a folder; on Windows a file can stay locked for a moment after
/// its process ends, so try a few times.
pub async fn remove_dir(dir: &Path) -> Result<()> {
    for attempt in 0..5 {
        match tokio::fs::remove_dir_all(dir).await {
            Ok(()) => return Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) if attempt == 4 => return Err(e.into()),
            Err(_) => tokio::time::sleep(std::time::Duration::from_millis(300)).await,
        }
    }
    Ok(())
}

/// Unpacks a `.tar.gz` into `dest` (entries can't leave it: `tar` refuses `..`).
pub fn unpack(archive: &Path, dest: &Path) -> Result<()> {
    std::fs::create_dir_all(dest)?;
    let file = std::fs::File::open(archive)?;
    let mut tar = tar::Archive::new(flate2::read::GzDecoder::new(file));
    tar.set_preserve_permissions(cfg!(unix));
    tar.set_overwrite(true);
    tar.unpack(dest)
        .map_err(|e| Error::Invalid(format!("the pack does not unpack: {e}")))?;
    Ok(())
}

/// Installs or updates a plugin. See the module docs for the order of things.
pub async fn install(
    http: &reqwest::Client,
    paths: &Paths,
    req: InstallRequest,
    progress: OnProgress,
) -> Result<LocalPlugin> {
    if !valid_id(&req.plugin_id) || !valid_version(&req.version) {
        return Err(Error::Invalid("not a plugin id and version".into()));
    }
    if !req.files.contains_key("plugin.json") {
        return Err(Error::Invalid("the plugin has no plugin.json".into()));
    }
    let root = paths.plugin_root(&req.plugin_id);
    tokio::fs::create_dir_all(&root).await?;
    let current = read_local(paths, &req.plugin_id);

    // 1. The dependency pack, unless the same one is already there.
    let mut pack_sha = current.as_ref().and_then(|c| c.pack_sha256.clone());
    let mut deps = current.as_ref().and_then(|c| c.deps.clone());
    if let Some(pack) = &req.pack {
        let same = pack_sha
            .as_deref()
            .is_some_and(|s| s.eq_ignore_ascii_case(&pack.sha256))
            && root.join("node_modules").is_dir();
        if !same {
            if pack.file.contains('/') || pack.file.contains('\\') || pack.file.contains("..") {
                return Err(Error::Invalid("not a pack file name".into()));
            }
            let archive = root.join(".download").join(&pack.file);
            let p = progress.clone();
            download_verified(
                http,
                &pack.url,
                &archive,
                &pack.sha256,
                Some(pack.size),
                &move |done, total| {
                    p(Progress {
                        stage: "download",
                        done,
                        total,
                    })
                },
            )
            .await?;
            progress(Progress {
                stage: "unpack",
                done: 0,
                total: None,
            });
            let staging = root.join(".staging");
            remove_dir(&staging).await?;
            let (a, s) = (archive.clone(), staging.clone());
            let unpacked = tokio::task::spawn_blocking(move || unpack(&a, &s))
                .await
                .map_err(|e| Error::Invalid(e.to_string()))?;
            if let Err(e) = unpacked {
                let _ = remove_dir(&staging).await;
                let _ = tokio::fs::remove_file(&archive).await;
                return Err(e);
            }
            // Swap: the old pack stays until the new one is in place.
            for name in ["node_modules", "pack-data"] {
                let old = root.join(format!(".old-{name}"));
                remove_dir(&old).await?;
                if root.join(name).exists() {
                    tokio::fs::rename(root.join(name), &old).await?;
                }
                if staging.join(name).exists() {
                    tokio::fs::rename(staging.join(name), root.join(name)).await?;
                }
            }
            for name in ["node_modules", "pack-data"] {
                let _ = remove_dir(&root.join(format!(".old-{name}"))).await;
            }
            let _ = remove_dir(&staging).await;
            let _ = remove_dir(&root.join(".download")).await;
            pack_sha = Some(pack.sha256.to_lowercase());
            deps = Some(pack.deps.clone());
        }
    }

    // 2. The plugin's files, written aside and then moved in.
    progress(Progress {
        stage: "files",
        done: 0,
        total: Some(req.files.len() as u64),
    });
    let content = root.join("content");
    let tmp = content.join(format!(".new-{}", req.version));
    remove_dir(&tmp).await?;
    for (path, text) in &req.files {
        let rel = safe_relative(path)?;
        let full = tmp.join(rel);
        if let Some(dir) = full.parent() {
            tokio::fs::create_dir_all(dir).await?;
        }
        tokio::fs::write(&full, text).await?;
    }
    let target = paths.content_dir(&req.plugin_id, &req.version);
    remove_dir(&target).await?;
    tokio::fs::rename(&tmp, &target).await?;
    // Older versions go once the new one is in place.
    if let Ok(mut entries) = tokio::fs::read_dir(&content).await {
        while let Ok(Some(e)) = entries.next_entry().await {
            if e.file_name().to_string_lossy() != req.version.as_str() {
                let _ = remove_dir(&e.path()).await;
            }
        }
    }

    let local = LocalPlugin {
        plugin_id: req.plugin_id.clone(),
        version: req.version.clone(),
        deps,
        pack_sha256: pack_sha,
        installed_size: dir_size(&root),
        installed_at: now(),
    };
    tokio::fs::write(
        root.join(STATE_FILE),
        serde_json::to_string_pretty(&local).unwrap_or_default(),
    )
    .await?;
    progress(Progress {
        stage: "done",
        done: 1,
        total: Some(1),
    });
    Ok(local)
}

/// Removes a plugin's files and pack from this computer.
pub async fn remove(paths: &Paths, id: &str) -> Result<()> {
    if !valid_id(id) {
        return Err(Error::Invalid("not a plugin id".into()));
    }
    remove_dir(&paths.plugin_root(id)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plugin_file_paths_stay_inside() {
        assert!(safe_relative("lessons/01-a/lesson.md").is_ok());
        assert!(safe_relative("../x").is_err());
        assert!(safe_relative("/etc/passwd").is_err());
        assert!(safe_relative("C:/x").is_err());
        assert!(safe_relative("a\\b").is_err());
        assert!(safe_relative("").is_err());
    }
}
