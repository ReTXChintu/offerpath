//! The browser tools a Claude run gets: an MCP server over plain HTTP. The
//! names and inputs are the ones Claude in Chrome uses, so the skills read
//! the same with either.

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::State;
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use once_cell::sync::Lazy;
use serde_json::{json, Value};

use super::rules::{check_mailbox, check_url, read_uploads};
use super::{Access, Browser, SERVER_NAME};

/// The tools that only a run allowed to fill in forms gets.
const FORM_TOOLS: [&str; 2] = ["form_input", "file_upload"];
const MAX_BATCH: usize = 30;

static TOOLS: Lazy<Value> = Lazy::new(|| {
    let tab = json!({ "type": "integer", "description": "One of Offerpath's tabs (tabs_context_mcp lists them)" });
    let point = json!({ "type": "array", "items": { "type": "number" }, "minItems": 2, "maxItems": 2, "description": "[x, y] in the last screenshot" });
    let tool = |name: &str, description: &str, properties: Value, required: Value| {
        json!({ "name": name, "description": description, "inputSchema": {
            "type": "object", "properties": properties, "required": required } })
    };
    json!([
        tool("tabs_context_mcp", "List Offerpath's own browser tabs. Call it first.",
            json!({ "createIfEmpty": { "type": "boolean", "description": "Open a tab when there is none" } }), json!([])),
        tool("tabs_create_mcp", "Open a new empty tab.", json!({}), json!([])),
        tool("tabs_close_mcp", "Close one of Offerpath's tabs.", json!({ "tabId": tab }), json!(["tabId"])),
        tool("navigate", "Open an address in a tab, or go \"back\" or \"forward\". Returns once the page has loaded.",
            json!({ "tabId": tab, "url": { "type": "string" } }), json!(["tabId", "url"])),
        tool("get_page_text", "The page's readable text, frames included. Best for reading a posting.",
            json!({ "tabId": tab }), json!(["tabId"])),
        tool("read_page", "The page's elements with a ref for each ([ref_12]), for clicking, filling in and uploading. \"interactive\" lists links, buttons and fields; \"all\" adds text and structure. Hidden file inputs are always listed.",
            json!({ "tabId": tab,
                "filter": { "type": "string", "enum": ["interactive", "all"] },
                "ref_id": { "type": "string", "description": "Only this element and what is in it" },
                "depth": { "type": "integer" },
                "max_chars": { "type": "integer" } }), json!(["tabId"])),
        tool("find", "Elements whose label, role or field name has the query's words, best first, with refs. It matches words, not meaning: use words that are on the page.",
            json!({ "tabId": tab, "query": { "type": "string" } }), json!(["tabId", "query"])),
        tool("form_input", "Set a field by ref: text, a select's option (its text), or true/false for a checkbox or radio button. Password fields are refused.",
            json!({ "tabId": tab, "ref": { "type": "string" }, "value": { "type": ["string", "number", "boolean"] } }), json!(["tabId", "ref", "value"])),
        tool("file_upload", "Attach files to a file input by ref. Without a ref, answers the file request that the last click made (click the upload button, then call this).",
            json!({ "tabId": tab, "ref": { "type": "string" }, "paths": { "type": "array", "items": { "type": "string" }, "description": "Absolute paths" } }), json!(["tabId", "paths"])),
        tool("computer", "Mouse, keyboard and screenshots. Click by ref when you have one, else by coordinate in the last screenshot.",
            json!({ "tabId": tab,
                "action": { "type": "string", "enum": ["screenshot", "zoom", "left_click", "right_click", "double_click", "triple_click", "hover", "left_click_drag", "type", "key", "scroll", "scroll_to", "wait"] },
                "ref": { "type": "string" },
                "coordinate": point,
                "start_coordinate": point,
                "text": { "type": "string", "description": "What to type; for key, the keys (\"Enter\", \"ctrl+a\")" },
                "repeat": { "type": "integer" },
                "scroll_direction": { "type": "string", "enum": ["up", "down", "left", "right"] },
                "scroll_amount": { "type": "integer", "description": "Wheel steps, 1 to 20" },
                "duration": { "type": "number", "description": "Seconds to wait, at most 30" },
                "region": { "type": "array", "items": { "type": "number" }, "minItems": 4, "maxItems": 4, "description": "[x0, y0, x1, y1] to zoom into" } }), json!(["tabId", "action"])),
        tool("browser_batch", "Several of these actions in one call, in order. Stops at the first one that fails.",
            json!({ "actions": { "type": "array", "maxItems": MAX_BATCH, "items": { "type": "object", "properties": {
                "name": { "type": "string", "description": "A tool's name, e.g. computer" },
                "input": { "type": "object" } }, "required": ["name", "input"] } } }), json!(["actions"])),
    ])
});

fn tools_for(access: &Access) -> Vec<Value> {
    TOOLS
        .as_array()
        .into_iter()
        .flatten()
        .filter(|t| {
            access.fill_forms || !FORM_TOOLS.contains(&t["name"].as_str().unwrap_or_default())
        })
        .cloned()
        .collect()
}

pub(super) async fn handle(
    State(browser): State<Arc<Browser>>,
    headers: HeaderMap,
    Json(request): Json<Value>,
) -> Response {
    let access = headers
        .get(header::AUTHORIZATION)
        .and_then(|h| h.to_str().ok())
        .and_then(|h| h.strip_prefix("Bearer "))
        .and_then(|token| browser.access(token));
    let Some(access) = access else {
        return StatusCode::UNAUTHORIZED.into_response();
    };
    // A notification has no id and gets no answer.
    let Some(id) = request.get("id").filter(|i| !i.is_null()).cloned() else {
        return StatusCode::ACCEPTED.into_response();
    };
    let params = &request["params"];
    let result = match request["method"].as_str().unwrap_or_default() {
        "initialize" => json!({
            "protocolVersion": params["protocolVersion"].as_str().unwrap_or("2025-06-18"),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": SERVER_NAME, "version": env!("CARGO_PKG_VERSION") },
        }),
        "ping" => json!({}),
        "tools/list" => json!({ "tools": tools_for(&access) }),
        "tools/call" => {
            let name = params["name"].as_str().unwrap_or_default();
            match browser.tool(&access, name, &params["arguments"]).await {
                Ok(content) => json!({ "content": content }),
                Err(message) => json!({ "content": [text(&message)], "isError": true }),
            }
        }
        _ => {
            return Json(json!({ "jsonrpc": "2.0", "id": id,
                "error": { "code": -32601, "message": "Method not found" } }))
            .into_response();
        }
    };
    Json(json!({ "jsonrpc": "2.0", "id": id, "result": result })).into_response()
}

fn text(value: &str) -> Value {
    json!({ "type": "text", "text": value })
}

type Content = Result<Vec<Value>, String>;

impl Browser {
    async fn tool(&self, access: &Access, name: &str, input: &Value) -> Content {
        if name != "browser_batch" {
            return self.action(access, name, input).await;
        }
        let actions = input["actions"].as_array().cloned().unwrap_or_default();
        if actions.is_empty() || actions.len() > MAX_BATCH {
            return Err(format!("Give 1 to {MAX_BATCH} actions."));
        }
        let mut out = Vec::new();
        for (i, action) in actions.iter().enumerate() {
            let name = action["name"].as_str().unwrap_or_default();
            // Claude also names tools by their full name.
            let name = name.rsplit("__").next().unwrap_or(name);
            out.push(text(&format!("[{}] {name}", i + 1)));
            match self.action(access, name, &action["input"]).await {
                Ok(content) => out.extend(content),
                Err(error) => {
                    // What did happen matters as much as what failed, so this
                    // is a result, not an error that would hide it.
                    out.push(text(&format!(
                        "Failed: {error}\n{} later action(s) were not run.",
                        actions.len() - i - 1
                    )));
                    break;
                }
            }
        }
        Ok(out)
    }

    async fn action(&self, access: &Access, name: &str, input: &Value) -> Content {
        if !tools_for(access).iter().any(|t| t["name"] == name) || name == "browser_batch" {
            return Err(format!("This task can't use {name}."));
        }
        let mut params = match input {
            Value::Object(_) => input.clone(),
            _ => json!({}),
        };
        if name == "computer" && input["action"] == "wait" {
            let seconds = input["duration"].as_f64().unwrap_or(2.0).clamp(0.0, 30.0);
            tokio::time::sleep(Duration::from_secs_f64(seconds)).await;
            return Ok(vec![text(&format!("Waited {seconds} seconds"))]);
        }
        match name {
            "navigate" => {
                params["url"] = check_url(input["url"].as_str().unwrap_or_default())?.into();
            }
            "file_upload" => {
                let paths: Vec<PathBuf> = input["paths"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|p| p.as_str())
                    .map(PathBuf::from)
                    .collect();
                params["files"] = read_uploads(access, &paths)?.into();
            }
            _ => {}
        }
        // Everything that looks at a page or acts on it first shows whose
        // mailbox it is, when it is one.
        if !matches!(
            name,
            "tabs_context_mcp" | "tabs_create_mcp" | "tabs_close_mcp" | "navigate"
        ) {
            let tab = self
                .call("tab_info", json!({ "tabId": input["tabId"] }))
                .await?;
            check_mailbox(access, &tab)?;
        }
        let result = self.call(name, params).await?;
        if let Some(content) = result["content"].as_array() {
            return Ok(content.clone());
        }
        let tabs: Vec<String> = result["tabs"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|t| {
                format!(
                    "tabId {}: \"{}\" {}",
                    t["id"],
                    t["title"].as_str().unwrap_or_default(),
                    t["url"].as_str().unwrap_or_default()
                )
            })
            .collect();
        Ok(vec![text(&if tabs.is_empty() {
            "Offerpath has no open tabs. Call tabs_create_mcp.".to_string()
        } else {
            tabs.join("\n")
        })])
    }
}
