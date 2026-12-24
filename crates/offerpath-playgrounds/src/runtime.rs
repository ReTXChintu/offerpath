//! The pinned Node runtime (`runtime-node22`). Decision (plan section 10,
//! Q7): a pinned download, not the Node on the PC, so plugins behave the same
//! everywhere. The pin is `plugins/runtime-node.json`, shared with the script
//! that builds the dependency packs; the archive comes from nodejs.org and is
//! refused unless its sha256 matches. Only the `node` binary is kept.
//!
//! `OFFERPATH_PLAYGROUND_NODE` (a path to a node binary) overrides it, for
//! development.

use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};

use serde::Deserialize;

use crate::download::download_verified;
use crate::{Error, Paths, Result};

const PIN: &str = include_str!("../../../plugins/runtime-node.json");

#[derive(Debug, Clone, Deserialize)]
pub struct NodePin {
    pub version: String,
    pub major: u32,
    pub builds: HashMap<String, NodeBuild>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct NodeBuild {
    pub url: String,
    pub sha256: String,
    #[serde(default)]
    pub size: Option<u64>,
    /// The binary's path inside the archive.
    pub binary: String,
}

pub fn pin() -> NodePin {
    serde_json::from_str(PIN).expect("plugins/runtime-node.json is valid")
}

/// This computer as the pin names it: `win32-x64`, `darwin-arm64`, `linux-x64`.
pub fn platform_key() -> String {
    let os = match std::env::consts::OS {
        "windows" => "win32",
        "macos" => "darwin",
        other => other,
    };
    let arch = match std::env::consts::ARCH {
        "x86_64" => "x64",
        "aarch64" => "arm64",
        other => other,
    };
    format!("{os}-{arch}")
}

/// The pinned build for this computer, or why there is none.
pub fn build_for_this_platform() -> Result<(NodePin, NodeBuild)> {
    let pin = pin();
    let key = platform_key();
    let build = pin
        .builds
        .get(&key)
        .cloned()
        .ok_or_else(|| Error::Unsupported(format!("no Node build is pinned for {key}")))?;
    Ok((pin, build))
}

fn exe_name() -> &'static str {
    if cfg!(windows) {
        "node.exe"
    } else {
        "node"
    }
}

/// Where the pinned Node lives once installed.
pub fn node_path(paths: &Paths) -> PathBuf {
    let pin = pin();
    paths
        .runtime_dir()
        .join(format!("node-v{}", pin.version))
        .join(exe_name())
}

/// The node to run the helper with: the override, else the pinned one if installed.
pub fn installed_node(paths: &Paths) -> Option<PathBuf> {
    if let Some(custom) = std::env::var_os("OFFERPATH_PLAYGROUND_NODE") {
        let p = PathBuf::from(custom);
        if p.is_file() {
            return Some(p);
        }
    }
    let p = node_path(paths);
    p.is_file().then_some(p)
}

/// Downloads and unpacks the pinned Node unless it is there.
pub async fn ensure_node(
    http: &reqwest::Client,
    paths: &Paths,
    progress: &(dyn Fn(u64, Option<u64>) + Send + Sync),
) -> Result<PathBuf> {
    if let Some(p) = installed_node(paths) {
        return Ok(p);
    }
    let (pin, build) = build_for_this_platform()?;
    let dir = paths.runtime_dir();
    let archive = dir.join(build.url.rsplit('/').next().unwrap_or("node-archive"));
    download_verified(
        http,
        &build.url,
        &archive,
        &build.sha256,
        build.size,
        progress,
    )
    .await?;
    let target = node_path(paths);
    let tmp = target.with_extension("unpacking");
    let (archive2, tmp2, inner) = (archive.clone(), tmp.clone(), build.binary.clone());
    tokio::task::spawn_blocking(move || extract_binary(&archive2, &inner, &tmp2))
        .await
        .map_err(|e| Error::Invalid(e.to_string()))??;
    tokio::fs::rename(&tmp, &target).await?;
    let _ = tokio::fs::remove_file(&archive).await;
    tracing::info!(version = %pin.version, path = %target.display(), "installed the pinned Node for Learn");
    Ok(target)
}

/// Copies one file (`inner`) out of a `.zip` or `.tar.gz` archive to `out`.
pub fn extract_binary(archive: &Path, inner: &str, out: &Path) -> Result<()> {
    if let Some(dir) = out.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let name = archive.to_string_lossy().to_lowercase();
    let mut found = false;
    if name.ends_with(".zip") {
        let file = std::fs::File::open(archive)?;
        let mut zip =
            zip::ZipArchive::new(file).map_err(|e| Error::Invalid(format!("bad zip: {e}")))?;
        let mut entry = zip
            .by_name(inner)
            .map_err(|_| Error::Invalid(format!("{inner} is not in the Node archive")))?;
        let mut dest = std::fs::File::create(out)?;
        std::io::copy(&mut entry, &mut dest)?;
        found = true;
    } else {
        let file = std::fs::File::open(archive)?;
        let mut tar = tar::Archive::new(flate2::read::GzDecoder::new(file));
        for entry in tar.entries()? {
            let mut entry = entry?;
            if entry.path()?.to_string_lossy().replace('\\', "/") == inner {
                let mut bytes = Vec::new();
                entry.read_to_end(&mut bytes)?;
                std::fs::write(out, bytes)?;
                found = true;
                break;
            }
        }
    }
    if !found {
        return Err(Error::Invalid(format!(
            "{inner} is not in the Node archive"
        )));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(out, std::fs::Permissions::from_mode(0o755))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_pin_covers_windows_with_a_checksum() {
        let pin = pin();
        assert!(pin.version.starts_with(&format!("{}.", pin.major)));
        let win = &pin.builds["win32-x64"];
        assert_eq!(win.sha256.len(), 64);
        assert!(win.url.starts_with("https://nodejs.org/dist/"));
        assert!(win.binary.ends_with("node.exe"));
    }

    #[test]
    fn extracts_one_file_from_a_zip() {
        let dir = tempfile::tempdir().unwrap();
        let zip_path = dir.path().join("node.zip");
        {
            let f = std::fs::File::create(&zip_path).unwrap();
            let mut w = zip::ZipWriter::new(f);
            let opts = zip::write::SimpleFileOptions::default();
            w.start_file("node-v1-win-x64/README.md", opts).unwrap();
            std::io::Write::write_all(&mut w, b"readme").unwrap();
            w.start_file("node-v1-win-x64/node.exe", opts).unwrap();
            std::io::Write::write_all(&mut w, b"binary").unwrap();
            w.finish().unwrap();
        }
        let out = dir.path().join("out").join("node.exe");
        extract_binary(&zip_path, "node-v1-win-x64/node.exe", &out).unwrap();
        assert_eq!(std::fs::read(&out).unwrap(), b"binary");
        assert!(extract_binary(&zip_path, "missing", &out).is_err());
    }
}
