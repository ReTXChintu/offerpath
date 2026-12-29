//! For the extension's end-to-end test (`apps/chrome-extension/test`): runs
//! the app's browser server alone, approves the first profile that asks and
//! prints what a Claude run would get. Never part of the app.
//!
//!   cargo run -p offerpath-core --example browser_bridge -- <extension folder> <upload folder> <gmail account>

use std::sync::Arc;
use std::time::Duration;

use offerpath_core::browser::{Access, Browser};
use offerpath_core::secrets::MemorySecretStore;

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [folder, uploads, gmail] = args.as_slice() else {
        panic!("usage: browser_bridge <extension folder> <upload folder> <gmail account>");
    };
    let browser = Browser::new(Arc::new(MemorySecretStore::default()), folder.into());
    browser.start().await;
    let access = browser
        .open(Access {
            fill_forms: true,
            upload_dirs: vec![uploads.into()],
            gmail_account: gmail.clone(),
        })
        .expect("listening");
    println!("{}", access.mcp_config());
    loop {
        for request in browser.status().requests {
            browser.approve(&request.install_id).expect("approve");
            println!("approved");
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
}
