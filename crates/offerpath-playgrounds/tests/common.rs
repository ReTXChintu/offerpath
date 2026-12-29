//! Shared by the integration tests: a Node on PATH, fake plugins, a tiny HTTP server.
#![allow(dead_code)]

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

/// A Node to run the helper with, or None (the test then says so and passes).
pub fn node() -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("OFFERPATH_PLAYGROUND_NODE") {
        return Some(PathBuf::from(p));
    }
    let out = std::process::Command::new("node")
        .args(["-p", "process.execPath"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (!path.is_empty()).then(|| PathBuf::from(path))
}

pub const OK_HARNESS: &str = r#"import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
export async function check({ code, workDir }) {
  const file = join(workDir, 'learner.mjs');
  writeFileSync(file, code);
  const mod = await import(pathToFileURL(file).href);
  const got = mod.default(21);
  return { checks: [{ id: 'answer', label: 'Returns 42', ok: got === 42, got: String(got) }], output: [] };
}
"#;

/// A plugin root with `content/harness/ok.mjs` and a plugin.json.
pub fn fake_plugin(dir: &Path, timeout_ms: u64) -> PathBuf {
    let content = dir.join("content").join("1.0.0");
    std::fs::create_dir_all(content.join("harness")).unwrap();
    std::fs::write(content.join("harness").join("ok.mjs"), OK_HARNESS).unwrap();
    std::fs::write(
        content.join("plugin.json"),
        format!(
            r#"{{"id":"fake","version":"1.0.0","runtime":{{"kind":"node","harness":"harness/ok.mjs","timeoutMs":{timeout_ms},"memoryMb":64}}}}"#
        ),
    )
    .unwrap();
    content
}

/// Serves fixed files over HTTP on 127.0.0.1 (a random port) until dropped.
pub struct Server {
    pub base: String,
    pub files: Arc<Mutex<HashMap<String, Vec<u8>>>>,
}

impl Server {
    pub fn start() -> Self {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let files: Arc<Mutex<HashMap<String, Vec<u8>>>> = Arc::default();
        let f = files.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                let mut buf = [0u8; 4096];
                let n = stream.read(&mut buf).unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]);
                let path = req.split_whitespace().nth(1).unwrap_or("/").to_string();
                let body = f.lock().unwrap().get(&path).cloned();
                let resp = match body {
                    Some(b) => {
                        let mut r = format!(
                            "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                            b.len()
                        )
                        .into_bytes();
                        r.extend(b);
                        r
                    }
                    None => {
                        b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                            .to_vec()
                    }
                };
                let _ = stream.write_all(&resp);
            }
        });
        Self { base, files }
    }

    pub fn put(&self, path: &str, bytes: Vec<u8>) -> String {
        self.files.lock().unwrap().insert(path.to_string(), bytes);
        format!("{}{path}", self.base)
    }
}

/// A .tar.gz with `node_modules/<name>/index.js` and `pack-data/marker.txt`.
pub fn pack(marker: &str) -> Vec<u8> {
    let mut tar = tar::Builder::new(flate2::write::GzEncoder::new(
        Vec::new(),
        flate2::Compression::fast(),
    ));
    for (path, text) in [
        (
            "node_modules/tiny/index.js",
            "export const x = 1;\n".to_string(),
        ),
        ("pack-data/marker.txt", marker.to_string()),
    ] {
        let mut header = tar::Header::new_gnu();
        header.set_size(text.len() as u64);
        header.set_mode(0o644);
        header.set_cksum();
        tar.append_data(&mut header, path, text.as_bytes()).unwrap();
    }
    tar.into_inner().unwrap().finish().unwrap()
}

pub fn sha256(bytes: &[u8]) -> String {
    use sha2::Digest;
    offerpath_playgrounds::download::to_hex(&sha2::Sha256::digest(bytes))
}

/// Serves one file like a bad line: every answer stops after `per_try` bytes.
/// Returns its URL and the `Range` header of each request it got.
pub fn flaky(body: Vec<u8>, per_try: usize, ranges: bool) -> (String, Arc<Mutex<Vec<String>>>) {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/file.tar.gz", listener.local_addr().unwrap());
    let seen: Arc<Mutex<Vec<String>>> = Arc::default();
    let log = seen.clone();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };
            let mut buf = [0u8; 4096];
            let n = stream.read(&mut buf).unwrap_or(0);
            let req = String::from_utf8_lossy(&buf[..n]).to_lowercase();
            let range = req
                .lines()
                .find_map(|l| l.strip_prefix("range: bytes="))
                .unwrap_or("")
                .trim()
                .to_string();
            log.lock().unwrap().push(range.clone());
            let from: usize = if ranges {
                range.trim_end_matches('-').parse().unwrap_or(0)
            } else {
                0
            };
            let status = if from > 0 {
                format!(
                    "206 Partial Content\r\nContent-Range: bytes {from}-{}/{}",
                    body.len() - 1,
                    body.len()
                )
            } else {
                "200 OK".to_string()
            };
            let rest = &body[from..];
            let _ = stream.write_all(
                format!(
                    "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    rest.len()
                )
                .as_bytes(),
            );
            let _ = stream.write_all(&rest[..rest.len().min(per_try)]);
        }
    });
    (url, seen)
}
