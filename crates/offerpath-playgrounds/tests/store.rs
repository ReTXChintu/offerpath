//! Installing, updating and removing a Node plugin: files, the dependency
//! pack (sha256 checked, swapped in only when unpacked), and the manager's
//! run of an installed plugin.
mod common;

use std::collections::BTreeMap;
use std::sync::Arc;

use offerpath_playgrounds::store::{self, InstallRequest, PackRef, Progress};
use offerpath_playgrounds::{Paths, Playgrounds, RunRequest};
use serde_json::json;

fn files(version: &str) -> BTreeMap<String, String> {
    let mut f = BTreeMap::new();
    f.insert(
        "plugin.json".into(),
        format!(r#"{{"id":"fake","version":"{version}","runtime":{{"kind":"node","harness":"harness/ok.mjs","timeoutMs":3000,"memoryMb":64}}}}"#),
    );
    f.insert("harness/ok.mjs".into(), common::OK_HARNESS.into());
    f.insert(
        "lessons/01-a/lesson.md".into(),
        format!("version {version}"),
    );
    f
}

fn quiet() -> Arc<dyn Fn(Progress) + Send + Sync> {
    Arc::new(|_| {})
}

#[tokio::test]
async fn install_update_and_remove() {
    let dir = tempfile::tempdir().unwrap();
    let paths = Paths::new(dir.path());
    let server = common::Server::start();
    let http = reqwest::Client::new();
    let v1 = common::pack("one");
    let url1 = server.put("/files/fake-deps-1.tar.gz", v1.clone());

    let pack1 = PackRef {
        url: url1,
        file: "fake-deps-1.tar.gz".into(),
        sha256: common::sha256(&v1),
        size: v1.len() as u64,
        deps: "1".into(),
    };
    let req = |version: &str, pack: Option<PackRef>| InstallRequest {
        plugin_id: "fake".into(),
        version: version.into(),
        files: files(version),
        pack,
    };
    let local = store::install(&http, &paths, req("1.0.0", Some(pack1.clone())), quiet())
        .await
        .unwrap();
    assert_eq!(local.version, "1.0.0");
    let root = paths.plugin_root("fake");
    assert!(root.join("node_modules/tiny/index.js").is_file());
    assert_eq!(
        std::fs::read_to_string(root.join("pack-data/marker.txt")).unwrap(),
        "one"
    );
    assert!(paths
        .content_dir("fake", "1.0.0")
        .join("harness/ok.mjs")
        .is_file());
    assert_eq!(store::list(&paths).len(), 1);

    // A damaged pack is refused and the installed one keeps working.
    let v2 = common::pack("two");
    let url2 = server.put("/files/fake-deps-2.tar.gz", v2.clone());
    let bad = PackRef {
        url: url2.clone(),
        file: "fake-deps-2.tar.gz".into(),
        sha256: "0".repeat(64),
        size: v2.len() as u64,
        deps: "2".into(),
    };
    let err = store::install(&http, &paths, req("1.1.0", Some(bad)), quiet())
        .await
        .unwrap_err();
    assert!(err.to_string().contains("checksum"), "{err}");
    assert_eq!(
        std::fs::read_to_string(root.join("pack-data/marker.txt")).unwrap(),
        "one"
    );
    assert_eq!(store::read_local(&paths, "fake").unwrap().version, "1.0.0");
    assert!(paths.content_dir("fake", "1.0.0").is_dir());

    // An update: the new pack and files in, the old version's files out.
    let good = PackRef {
        url: url2,
        file: "fake-deps-2.tar.gz".into(),
        sha256: common::sha256(&v2),
        size: v2.len() as u64,
        deps: "2".into(),
    };
    let local = store::install(&http, &paths, req("1.1.0", Some(good)), quiet())
        .await
        .unwrap();
    assert_eq!(local.version, "1.1.0");
    assert_eq!(local.deps.as_deref(), Some("2"));
    assert_eq!(
        std::fs::read_to_string(root.join("pack-data/marker.txt")).unwrap(),
        "two"
    );
    assert!(!paths.content_dir("fake", "1.0.0").exists());
    assert!(!root.join(".staging").exists() && !root.join(".old-node_modules").exists());

    // The same pack again downloads nothing (the server no longer has it).
    server.files.lock().unwrap().clear();
    let same = PackRef {
        url: format!("{}/files/gone.tar.gz", server.base),
        file: "gone.tar.gz".into(),
        sha256: common::sha256(&v2),
        size: v2.len() as u64,
        deps: "2".into(),
    };
    store::install(&http, &paths, req("1.1.1", Some(same)), quiet())
        .await
        .unwrap();
    assert!(paths.content_dir("fake", "1.1.1").is_dir());

    store::remove(&paths, "fake").await.unwrap();
    assert!(!root.exists());
    assert!(store::list(&paths).is_empty());
}

#[tokio::test]
async fn files_outside_the_plugin_are_refused() {
    let dir = tempfile::tempdir().unwrap();
    let paths = Paths::new(dir.path());
    let mut f = files("1.0.0");
    f.insert("../escape.txt".into(), "x".into());
    let err = store::install(
        &reqwest::Client::new(),
        &paths,
        InstallRequest {
            plugin_id: "fake".into(),
            version: "1.0.0".into(),
            files: f,
            pack: None,
        },
        quiet(),
    )
    .await
    .unwrap_err();
    assert!(err.to_string().contains("not a plugin file path"));
    assert!(!dir.path().join("plugins/escape.txt").exists());
}

#[tokio::test]
async fn the_manager_runs_an_installed_plugin_and_stops() {
    let Some(node) = common::node() else {
        eprintln!("skipped: no node on PATH");
        return;
    };
    std::env::set_var("OFFERPATH_PLAYGROUND_NODE", &node);
    let dir = tempfile::tempdir().unwrap();
    let pg = Playgrounds::new(dir.path());
    pg.install(
        InstallRequest {
            plugin_id: "fake".into(),
            version: "1.0.0".into(),
            files: files("1.0.0"),
            pack: None,
        },
        quiet(),
    )
    .await
    .unwrap();
    let run = pg
        .run(RunRequest {
            plugin_id: "fake".into(),
            step: json!({ "id": "s", "key": "l/s" }),
            code: "export default (n) => n * 2;".into(),
        })
        .await
        .unwrap();
    assert_eq!(run["passed"], true, "{run}");
    assert!(pg.status().await.running.is_some());
    assert!(pg
        .run(RunRequest {
            plugin_id: "missing".into(),
            step: json!({}),
            code: String::new()
        })
        .await
        .is_err());
    pg.stop_helper().await;
    assert!(pg.status().await.running.is_none());
    assert!(!pg.stop_if_idle(std::time::Duration::ZERO).await);
}
