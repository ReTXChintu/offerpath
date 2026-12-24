//! Learn's Node helper on the desktop (docs/learn.md, "The Node helper").
//!
//! Node plugins (REST, Testing, ORM) run learner code and check scripts in a
//! local Node process: a pinned Node runtime downloaded once and checked by
//! its sha256 ([`runtime`]), a long-lived helper process that gives each check
//! run its own child with a time limit and a memory cap ([`helper`]), and
//! each plugin's files and prebuilt dependency pack on disk ([`store`]).
//! [`Playgrounds`] ties them together for the Tauri commands.
//!
//! This has nothing to do with the job hunt: no Claude, no Chrome, no
//! approvals, no tokens. The helper gets a minimal environment.

pub mod download;
pub mod helper;
#[cfg(windows)]
mod job;
pub mod manager;
pub mod runtime;
pub mod store;

pub use helper::{HelperInfo, Limits, NodeHelper};
pub use manager::{HelperStatus, Playgrounds, RunRequest};
pub use store::{InstallRequest, LocalPlugin, PackRef, Progress};

use std::path::PathBuf;

/// Everything that can go wrong, in words the Learn pages can show.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("{0}")]
    Io(#[from] std::io::Error),
    #[error("Download failed: {0}")]
    Download(String),
    #[error("The download is damaged: its checksum is {got}, expected {expected}. Try again.")]
    Checksum { expected: String, got: String },
    #[error("{0}")]
    Invalid(String),
    #[error("The Node helper is not available on this computer: {0}")]
    Unsupported(String),
    #[error("The Node helper did not answer: {0}")]
    Helper(String),
    #[error("{0} is not installed on this computer. Install it from Learn → Plugins.")]
    NotInstalled(String),
}

pub type Result<T> = std::result::Result<T, Error>;

/// Where Learn keeps its files: `<app data>/playgrounds/`.
///
/// ```text
/// runtime/node-v22.x.y/node(.exe)      the pinned Node
/// helper/helper.mjs, run-child.mjs      the helper's scripts (from this build)
/// plugins/<id>/node_modules/            the dependency pack
/// plugins/<id>/pack-data/               its prebuilt data (template databases, mongod)
/// plugins/<id>/content/<version>/       the plugin's files
/// plugins/<id>/runs/                    work folders, one per check run
/// plugins/<id>/installed.json           what is installed
/// ```
#[derive(Debug, Clone)]
pub struct Paths {
    pub root: PathBuf,
}

impl Paths {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self { root: root.into() }
    }
    pub fn runtime_dir(&self) -> PathBuf {
        self.root.join("runtime")
    }
    pub fn helper_dir(&self) -> PathBuf {
        self.root.join("helper")
    }
    pub fn plugins_dir(&self) -> PathBuf {
        self.root.join("plugins")
    }
    pub fn plugin_root(&self, id: &str) -> PathBuf {
        self.plugins_dir().join(id)
    }
    pub fn content_dir(&self, id: &str, version: &str) -> PathBuf {
        self.plugin_root(id).join("content").join(version)
    }
}

/// A plugin id or version as the format allows (`docs/learn.md`): no paths.
pub(crate) fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 60
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        && !id.starts_with('-')
}

pub(crate) fn valid_version(v: &str) -> bool {
    !v.is_empty()
        && v.len() <= 40
        && v.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
        && !v.starts_with('.')
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_and_versions_are_never_paths() {
        assert!(valid_id("rest"));
        assert!(valid_id("orm-2"));
        assert!(!valid_id("../rest"));
        assert!(!valid_id("Rest"));
        assert!(!valid_id(""));
        assert!(valid_version("1.2.0"));
        assert!(valid_version("1.2.0-rc.1"));
        assert!(!valid_version("../1.0.0"));
        assert!(!valid_version("1/0"));
    }
}
