//! After publishing labs: installs them from the live server with the app's
//! own code (Node, the pack, the files) into an empty folder, and checks one
//! solution and one starter of each. Not part of the normal tests:
//!
//!   node scripts/playgrounds/live-check.mjs http://<server>:50005 c cpp dart

use std::sync::Arc;
use std::time::Instant;

use offerpath_playgrounds::{InstallRequest, Playgrounds, RunRequest};
use serde_json::Value;

fn green(run: &Value) -> bool {
    run["checks"]
        .as_array()
        .is_some_and(|c| !c.is_empty() && c.iter().all(|c| c["ok"] == true))
}

#[tokio::test]
#[ignore = "needs the live server and OFFERPATH_LIVE_LABS (scripts/playgrounds/live-check.mjs)"]
async fn published_labs_install_and_check() {
    let file = std::env::var("OFFERPATH_LIVE_LABS").expect("run it with live-check.mjs");
    let labs: Vec<Value> = serde_json::from_str(&std::fs::read_to_string(file).unwrap()).unwrap();
    let dir = tempfile::tempdir().unwrap();
    // A space in the path, as in many Windows user names.
    let pg = Playgrounds::new(dir.path().join("app data"));
    for lab in labs {
        let id = lab["install"]["pluginId"].as_str().unwrap().to_string();
        let install: InstallRequest = serde_json::from_value(lab["install"].clone()).unwrap();
        let t = Instant::now();
        let local = pg.install(install, Arc::new(|_| {})).await.unwrap();
        println!(
            "{id}: installed in {:.0} s, {:.0} MB on disk",
            t.elapsed().as_secs_f32(),
            local.installed_size as f64 / 1e6
        );
        for (which, wanted) in [("solution", true), ("starter", false)] {
            let t = Instant::now();
            let run = pg
                .run(RunRequest {
                    plugin_id: id.clone(),
                    step: lab["step"].clone(),
                    code: lab["step"][which].as_str().unwrap().to_string(),
                })
                .await
                .unwrap();
            println!("{id}: {which} in {:.1} s", t.elapsed().as_secs_f32());
            assert_eq!(green(&run), wanted, "{id} {which}: {run}");
        }
    }
    pg.stop_helper().await;
}
