//! The app's side of the Chrome extension, with a pretend extension: who may
//! connect, what a run may do, and that a run ends with its access.

use std::sync::Arc;
use std::time::Duration;

use futures::{SinkExt, StreamExt};
use offerpath_core::browser::{Access, Browser, EXTENSION_ID, EXTENSION_VERSION};
use offerpath_core::secrets::{MemorySecretStore, SecretStore};
use serde_json::{json, Value};
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::Message;

type Socket =
    tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;

struct Fixture {
    browser: Arc<Browser>,
    port: u16,
    dir: tempfile::TempDir,
}

async fn fixture() -> Fixture {
    let dir = tempfile::tempdir().unwrap();
    let secrets: Arc<dyn SecretStore> = Arc::new(MemorySecretStore::default());
    let browser = Browser::new(secrets, dir.path().join("chrome-extension"));
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0))
        .await
        .unwrap();
    let port = listener.local_addr().unwrap().port();
    browser.serve(listener);
    Fixture { browser, port, dir }
}

async fn connect(port: u16, origin: &str) -> Result<Socket, String> {
    let mut request = format!("ws://127.0.0.1:{port}/extension")
        .into_client_request()
        .unwrap();
    request
        .headers_mut()
        .insert("origin", origin.parse().unwrap());
    tokio_tungstenite::connect_async(request)
        .await
        .map(|(socket, _)| socket)
        .map_err(|e| e.to_string())
}

async fn hello(port: u16, install_id: &str, token: Option<&str>) -> Socket {
    let mut socket = connect(port, &format!("chrome-extension://{EXTENSION_ID}"))
        .await
        .unwrap();
    let hello = json!({ "type": "hello", "protocol": 1, "version": *EXTENSION_VERSION,
        "installId": install_id, "email": format!("{install_id}@gmail.com"), "token": token });
    socket
        .send(Message::Text(hello.to_string().into()))
        .await
        .unwrap();
    socket
}

/// The next message that isn't a ping.
async fn next(socket: &mut Socket) -> Value {
    loop {
        let message = tokio::time::timeout(Duration::from_secs(5), socket.next())
            .await
            .expect("a message")
            .expect("still open")
            .unwrap();
        if let Message::Text(text) = message {
            let value: Value = serde_json::from_str(&text).unwrap();
            if value["type"] != "ping" {
                return value;
            }
        }
    }
}

/// Pairs a profile and returns its connection.
async fn pair(f: &Fixture, install_id: &str) -> (Socket, String) {
    let mut socket = hello(f.port, install_id, None).await;
    let asked = next(&mut socket).await;
    assert_eq!(asked["type"], "pair");
    let request = f.browser.status().requests[0].clone();
    assert_eq!(asked["code"], request.code.as_str());
    f.browser.approve(install_id).unwrap();
    let paired = next(&mut socket).await;
    assert_eq!(paired["type"], "paired");
    assert_eq!(next(&mut socket).await["type"], "ready");
    (socket, paired["token"].as_str().unwrap().to_string())
}

/// Answers every call like the extension would, with its tab at `tab`.
fn answer(mut socket: Socket, tab: Value) -> tokio::task::JoinHandle<Vec<String>> {
    tokio::spawn(async move {
        let mut asked = Vec::new();
        while let Some(Ok(Message::Text(text))) = socket.next().await {
            let call: Value = serde_json::from_str(&text).unwrap();
            if call["type"] != "call" {
                continue;
            }
            let method = call["method"].as_str().unwrap().to_string();
            let result = match method.as_str() {
                "tab_info" => tab.clone(),
                _ => json!({ "content": [{ "type": "text", "text": format!("did {method}") }] }),
            };
            asked.push(method);
            let reply = json!({ "type": "reply", "id": call["id"], "result": result });
            socket
                .send(Message::Text(reply.to_string().into()))
                .await
                .unwrap();
        }
        asked
    })
}

async fn rpc(config: &Value, method: &str, params: Value) -> (u16, Value) {
    let server = &config["mcpServers"]["offerpath-chrome"];
    let response = reqwest::Client::new()
        .post(server["url"].as_str().unwrap())
        .header(
            "authorization",
            server["headers"]["Authorization"].as_str().unwrap(),
        )
        .json(&json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params }))
        .send()
        .await
        .unwrap();
    let status = response.status().as_u16();
    (status, response.json().await.unwrap_or(Value::Null))
}

/// A tool's text, and whether it failed.
async fn tool(config: &Value, name: &str, input: Value) -> (String, bool) {
    let (status, body) = rpc(
        config,
        "tools/call",
        json!({ "name": name, "arguments": input }),
    )
    .await;
    assert_eq!(status, 200);
    let text = body["result"]["content"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|c| c["text"].as_str())
        .collect::<Vec<_>>()
        .join("\n");
    (text, body["result"]["isError"] == true)
}

fn access(f: &Fixture) -> Access {
    Access {
        fill_forms: true,
        upload_dirs: vec![f.dir.path().to_path_buf()],
        gmail_account: "ada@gmail.com".into(),
    }
}

#[tokio::test]
async fn only_our_extension_can_connect() {
    let f = fixture().await;
    for origin in [
        "https://evil.example",
        "chrome-extension://aaaaaaaaaaaaaaaa",
    ] {
        assert!(connect(f.port, origin).await.is_err(), "{origin}");
    }
}

#[tokio::test]
async fn only_the_profile_the_user_approved_is_used() {
    let f = fixture().await;
    let (_mine, token) = pair(&f, "personal").await;
    assert!(f.browser.connected());
    assert_eq!(f.browser.paired().unwrap().email, "personal@gmail.com");

    // The work profile has the extension too: it waits, and does nothing.
    let mut work = hello(f.port, "work", None).await;
    assert_eq!(next(&mut work).await["type"], "pair");
    let mut faker = hello(f.port, "faker", Some("made-up")).await;
    assert_eq!(next(&mut faker).await["type"], "pair");
    assert_eq!(f.browser.paired().unwrap().email, "personal@gmail.com");
    f.browser.refuse("work");
    assert_eq!(next(&mut work).await["type"], "refused");

    // The paired profile comes straight back after a restart.
    let mut again = hello(f.port, "personal", Some(&token)).await;
    assert_eq!(next(&mut again).await["type"], "ready");

    f.browser.unpair().unwrap();
    assert_eq!(next(&mut again).await["type"], "refused");
    assert!(f.browser.paired().is_none() && !f.browser.connected());
}

#[tokio::test]
async fn a_run_uses_the_tools_until_it_ends() {
    let f = fixture().await;
    let (socket, _) = pair(&f, "personal").await;
    let page = json!({ "id": 7, "url": "https://jobs.example/apply", "title": "Apply" });
    let extension = answer(socket, page);
    let run = f.browser.open(access(&f)).unwrap();
    let config = run.mcp_config();

    let (_, started) = rpc(
        &config,
        "initialize",
        json!({ "protocolVersion": "2025-06-18" }),
    )
    .await;
    assert_eq!(started["result"]["serverInfo"]["name"], "offerpath-chrome");
    let (_, listed) = rpc(&config, "tools/list", json!({})).await;
    assert_eq!(listed["result"]["tools"].as_array().unwrap().len(), 11);

    let (text, failed) = tool(&config, "get_page_text", json!({ "tabId": 7 })).await;
    assert!(!failed && text == "did get_page_text", "{text}");

    // A batch runs in order and stops at the first failure.
    let batch = json!({ "actions": [
        { "name": "mcp__offerpath-chrome__find", "input": { "tabId": 7, "query": "Apply" } },
        { "name": "navigate", "input": { "tabId": 7, "url": "file:///c:/x" } },
        { "name": "computer", "input": { "tabId": 7, "action": "screenshot" } },
    ]});
    let (text, _) = tool(&config, "browser_batch", batch).await;
    assert!(
        text.contains("did find") && text.contains("Only http and https"),
        "{text}"
    );
    assert!(text.contains("1 later action(s) were not run"), "{text}");

    let outside =
        json!({ "tabId": 7, "ref": "ref_1", "paths": [std::env::current_exe().unwrap()] });
    let (text, failed) = tool(&config, "file_upload", outside).await;
    assert!(
        failed && text.contains("not one of this task's documents"),
        "{text}"
    );

    drop(run);
    assert_eq!(rpc(&config, "tools/list", json!({})).await.0, 401);
    f.browser.unpair().unwrap();
    let asked = extension.await.unwrap();
    assert!(
        !asked.contains(&"file_upload".to_string()) && !asked.contains(&"navigate".to_string())
    );
}

#[tokio::test]
async fn a_run_that_only_reads_gets_no_form_tools() {
    let f = fixture().await;
    let run = f.browser.open(Access::default()).unwrap();
    let config = run.mcp_config();
    let (_, listed) = rpc(&config, "tools/list", json!({})).await;
    let names = listed["result"]["tools"].to_string();
    assert!(!names.contains("form_input\"") && !names.contains("file_upload\""));
    let (text, failed) = tool(&config, "form_input", json!({ "tabId": 1 })).await;
    assert!(failed && text.contains("can't use form_input"), "{text}");
    // Without a browser it says the words that make the run wait for one.
    let (text, failed) = tool(&config, "tabs_context_mcp", json!({})).await;
    assert!(
        failed
            && text
                .to_lowercase()
                .contains("browser extension is not connected")
    );
}

#[tokio::test]
async fn nothing_happens_in_someone_elses_mailbox() {
    let f = fixture().await;
    let (socket, _) = pair(&f, "personal").await;
    let work = json!({ "id": 7, "url": "https://mail.google.com/mail/u/0/#inbox",
        "title": "Inbox (13) - work@gmail.com - Gmail" });
    let extension = answer(socket, work);
    let run = f.browser.open(access(&f)).unwrap();
    let config = run.mcp_config();
    for action in ["left_click", "type", "key", "screenshot"] {
        let (text, failed) =
            tool(&config, "computer", json!({ "tabId": 7, "action": action })).await;
        assert!(
            failed && text.contains("not the candidate's ada@gmail.com"),
            "{text}"
        );
    }
    assert!(
        tool(&config, "get_page_text", json!({ "tabId": 7 }))
            .await
            .1
    );
    f.browser.unpair().unwrap();
    let asked = extension.await.unwrap();
    assert!(asked.iter().all(|m| m == "tab_info"), "{asked:?}");
}
