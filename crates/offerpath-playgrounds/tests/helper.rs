//! The Node helper: start, a run, a run past its time limit, a hanging
//! helper killed by the backstop, the memory cap, and a clean stop.
mod common;

use std::time::{Duration, Instant};

use offerpath_playgrounds::helper::{write_scripts, Limits, NodeHelper};
use serde_json::{json, Value};

async fn start(dir: &std::path::Path, limits: Limits) -> Option<NodeHelper> {
    let Some(node) = common::node() else {
        eprintln!("skipped: no node on PATH");
        return None;
    };
    let script = write_scripts(&dir.join("helper")).unwrap();
    Some(
        NodeHelper::start(&node, &script, &[], limits)
            .await
            .unwrap(),
    )
}

fn job(root: &std::path::Path, content: &std::path::Path, code: &str, timeout_ms: u64) -> Value {
    json!({
        "root": root, "content": content, "harness": "harness/ok.mjs",
        "step": { "id": "s", "key": "l/s" }, "code": code,
        "timeoutMs": timeout_ms, "memoryMb": 64,
    })
}

#[tokio::test]
async fn starts_runs_and_stops_cleanly() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("plugin");
    let content = common::fake_plugin(&root, 3000);
    let Some(helper) = start(dir.path(), Limits::default()).await else {
        return;
    };
    assert!(helper.info.node.starts_with('v'));
    assert!(helper.is_running().await);

    let run = helper
        .run(
            job(&root, &content, "export default (n) => n * 2;", 3000),
            Duration::from_secs(60),
        )
        .await
        .unwrap();
    assert_eq!(run["passed"], true, "{run}");
    let red = helper
        .run(
            job(&root, &content, "export default (n) => n;", 3000),
            Duration::from_secs(60),
        )
        .await
        .unwrap();
    assert_eq!(red["passed"], false);
    assert_eq!(red["checks"][0]["got"], "21");

    helper.stop(Duration::from_secs(10)).await;
    assert!(!helper.is_running().await);
}

#[tokio::test]
async fn a_run_past_its_time_limit_is_stopped_and_the_helper_goes_on() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("plugin");
    let content = common::fake_plugin(&root, 1000);
    let Some(helper) = start(dir.path(), Limits::default()).await else {
        return;
    };
    let t = Instant::now();
    let run = helper
        .run(
            job(&root, &content, "while (true) {}\nexport default 1;", 1000),
            Duration::from_secs(60),
        )
        .await
        .unwrap();
    assert!(t.elapsed() < Duration::from_secs(30));
    assert_eq!(run["stopped"], true, "{run}");
    let again = helper
        .run(
            job(&root, &content, "export default (n) => n * 2;", 3000),
            Duration::from_secs(60),
        )
        .await
        .unwrap();
    assert_eq!(again["passed"], true);
    helper.stop(Duration::from_secs(10)).await;
}

#[tokio::test]
async fn a_helper_that_does_not_answer_in_time_is_killed() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("plugin");
    let content = common::fake_plugin(&root, 60_000);
    let Some(helper) = start(dir.path(), Limits::default()).await else {
        return;
    };
    // The helper would wait 60 s; the backstop gives up after 2 s.
    let err = helper
        .run(
            job(
                &root,
                &content,
                "while (true) {}\nexport default 1;",
                60_000,
            ),
            Duration::from_secs(2),
        )
        .await
        .unwrap_err();
    assert!(err.to_string().contains("no answer"), "{err}");
    helper.kill().await;
    assert!(!helper.is_running().await);
}

#[tokio::test]
async fn a_run_over_its_memory_cap_is_stopped() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("plugin");
    let content = common::fake_plugin(&root, 30_000);
    let Some(helper) = start(dir.path(), Limits::default()).await else {
        return;
    };
    let hog = "const keep = []; while (true) keep.push(new Array(100000).fill('x' + keep.length));\nexport default 1;";
    let run = helper
        .run(job(&root, &content, hog, 30_000), Duration::from_secs(90))
        .await
        .unwrap();
    assert_eq!(run["stopped"], true, "{run}");
    assert!(run["checks"][0]["message"]
        .as_str()
        .unwrap()
        .contains("more than 64 MB"));
    helper.stop(Duration::from_secs(10)).await;
}

/// Memory outside V8's heap (a Buffer) is held by the job object's per-process cap.
#[cfg(windows)]
#[tokio::test]
async fn the_job_object_caps_native_memory() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("plugin");
    let content = common::fake_plugin(&root, 30_000);
    let limits = Limits {
        process_memory_mb: 300,
        ..Limits::default()
    };
    let Some(helper) = start(dir.path(), limits).await else {
        return;
    };
    let hog = "const big = []; for (let i = 0; i < 20; i++) big.push(Buffer.alloc(100 * 1024 * 1024, 1));\nexport default (n) => n * 2;";
    let run = helper
        .run(job(&root, &content, hog, 30_000), Duration::from_secs(90))
        .await
        .unwrap();
    assert_eq!(run["passed"], false, "{run}");
    // The helper itself is fine.
    let ok = helper
        .run(
            job(&root, &content, "export default (n) => n * 2;", 3000),
            Duration::from_secs(60),
        )
        .await
        .unwrap();
    assert_eq!(ok["passed"], true);
    helper.stop(Duration::from_secs(10)).await;
}

#[tokio::test]
async fn stopping_ends_a_run_in_flight() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("plugin");
    let content = common::fake_plugin(&root, 60_000);
    let Some(helper) = start(dir.path(), Limits::default()).await else {
        return;
    };
    let helper = std::sync::Arc::new(helper);
    let h = helper.clone();
    let (r, c) = (root.clone(), content.clone());
    let pending = tokio::spawn(async move {
        h.run(
            job(&r, &c, "while (true) {}\nexport default 1;", 60_000),
            Duration::from_secs(120),
        )
        .await
    });
    tokio::time::sleep(Duration::from_millis(1500)).await;
    let t = Instant::now();
    helper.stop(Duration::from_secs(10)).await;
    assert!(t.elapsed() < Duration::from_secs(15));
    assert!(!helper.is_running().await);
    // The run ends with a stopped result or an error, never hangs.
    let outcome = tokio::time::timeout(Duration::from_secs(10), pending)
        .await
        .unwrap()
        .unwrap();
    if let Ok(run) = outcome {
        assert_eq!(run["stopped"], true);
    }
}
