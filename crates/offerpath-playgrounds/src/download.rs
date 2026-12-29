//! Downloads that must match a known sha256: the pinned Node and the
//! dependency packs. Streamed to a `.part` file next to the target and only
//! renamed into place when the size and checksum match. A dropped connection
//! is tried again and goes on from the bytes already there; they also stay
//! for the next install when every try failed.

use std::path::Path;
use std::time::Duration;

use reqwest::header::{CONTENT_RANGE, RANGE};
use reqwest::StatusCode;
use sha2::{Digest, Sha256};
use tokio::io::AsyncWriteExt;

use crate::{Error, Result};

/// Nothing Learn downloads is bigger than this.
pub const MAX_DOWNLOAD: u64 = 1 << 30;

/// Tries in a row that bring no new bytes before a download gives up.
const MAX_TRIES: u32 = 5;

pub fn http_client() -> reqwest::Client {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        // A slow line still finishes a 150 MB pack; a dead one is tried again.
        .read_timeout(Duration::from_secs(30))
        .build()
        .unwrap_or_default()
}

pub fn to_hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// The sha256 of a file on disk, as lowercase hex.
pub fn sha256_file(path: &Path) -> Result<String> {
    let mut file = std::fs::File::open(path)?;
    let mut hasher = Sha256::new();
    std::io::copy(&mut file, &mut hasher)?;
    Ok(to_hex(&hasher.finalize()))
}

/// Why one try ended: worth another (the connection), or not (the file).
enum Stop {
    Retry(String),
    Fail(Error),
}

impl From<std::io::Error> for Stop {
    fn from(e: std::io::Error) -> Self {
        Stop::Fail(e.into())
    }
}

/// How long to wait before the next try: 1, 2, 4, then 8 seconds.
fn pause(tries: u32) -> Duration {
    if cfg!(debug_assertions) {
        return Duration::from_millis(20);
    }
    Duration::from_secs(1 << tries.saturating_sub(1).min(3))
}

fn file_len(path: &Path) -> u64 {
    std::fs::metadata(path).map(|m| m.len()).unwrap_or(0)
}

/// `bytes 100-199/200` starts at 100.
fn range_start(value: &str) -> Option<u64> {
    value
        .strip_prefix("bytes ")?
        .split('-')
        .next()?
        .parse()
        .ok()
}

/// Downloads `url` to `dest`, refusing it unless its sha256 is `sha256` (and
/// its size `size`, when given). `progress(done, total)` is called as bytes come.
pub async fn download_verified(
    http: &reqwest::Client,
    url: &str,
    dest: &Path,
    sha256: &str,
    size: Option<u64>,
    progress: &(dyn Fn(u64, Option<u64>) + Send + Sync),
) -> Result<()> {
    if let Some(dir) = dest.parent() {
        tokio::fs::create_dir_all(dir).await?;
    }
    // Named by checksum, so another version's bytes are never continued.
    let part = dest.with_extension(format!("{}.part", sha256.get(..12).unwrap_or(sha256)));
    // Bytes from before that turn out damaged get one fresh start.
    let mut old_bytes = file_len(&part) > 0;
    loop {
        fetch(http, url, &part, size, progress).await?;
        let p = part.clone();
        let got = tokio::task::spawn_blocking(move || sha256_file(&p))
            .await
            .map_err(|e| Error::Invalid(e.to_string()))??;
        if got.eq_ignore_ascii_case(sha256) {
            break;
        }
        let _ = tokio::fs::remove_file(&part).await;
        if !old_bytes {
            return Err(Error::Checksum {
                expected: sha256.to_string(),
                got,
            });
        }
        old_bytes = false;
    }
    let _ = tokio::fs::remove_file(dest).await;
    tokio::fs::rename(&part, dest).await?;
    Ok(())
}

/// Brings `part` to its full size, trying again after a dropped connection.
async fn fetch(
    http: &reqwest::Client,
    url: &str,
    part: &Path,
    size: Option<u64>,
    progress: &(dyn Fn(u64, Option<u64>) + Send + Sync),
) -> Result<()> {
    let mut tries = 0;
    loop {
        let before = file_len(part);
        match fetch_once(http, url, part, size, progress).await {
            Ok(()) => return Ok(()),
            Err(Stop::Fail(e)) => {
                let _ = tokio::fs::remove_file(part).await;
                return Err(e);
            }
            Err(Stop::Retry(why)) => {
                let have = file_len(part);
                // Only tries that bring nothing count: a line that drops often still gets there.
                tries = if have > before { 1 } else { tries + 1 };
                tracing::warn!(%why, have, tries, "a Learn download stopped");
                if tries >= MAX_TRIES {
                    let host = reqwest::Url::parse(url)
                        .ok()
                        .and_then(|u| u.host_str().map(str::to_string))
                        .unwrap_or_else(|| "the server".into());
                    let kept = if have > 0 {
                        " What was downloaded is kept, so it goes on from there."
                    } else {
                        ""
                    };
                    return Err(Error::Download(format!(
                        "the connection to {host} keeps dropping ({why}). Check your internet and try again.{kept}"
                    )));
                }
                tokio::time::sleep(pause(tries)).await;
            }
        }
    }
}

/// One request: the whole file, or the rest of it when `part` has a start.
async fn fetch_once(
    http: &reqwest::Client,
    url: &str,
    part: &Path,
    size: Option<u64>,
    progress: &(dyn Fn(u64, Option<u64>) + Send + Sync),
) -> std::result::Result<(), Stop> {
    let mut done = file_len(part);
    if size == Some(done) {
        return Ok(());
    }
    if size.is_some_and(|s| done > s) {
        tokio::fs::remove_file(part).await?;
        done = 0;
    }
    let mut request = http.get(url);
    if done > 0 {
        request = request.header(RANGE, format!("bytes={done}-"));
    }
    let mut resp = request.send().await.map_err(|e| {
        Stop::Retry(if e.is_timeout() {
            "it did not answer in time".into()
        } else if e.is_connect() {
            "could not connect".into()
        } else {
            "the connection was lost".into()
        })
    })?;
    let status = resp.status();
    if status == StatusCode::RANGE_NOT_SATISFIABLE {
        // The bytes here do not fit the file any more: start again.
        tokio::fs::remove_file(part).await?;
        return Err(Stop::Retry("the server could not continue the file".into()));
    }
    if status.is_server_error() || status == StatusCode::TOO_MANY_REQUESTS {
        return Err(Stop::Retry(format!("the server answered {status}")));
    }
    if !status.is_success() {
        return Err(Stop::Fail(Error::Download(format!(
            "the server answered {status} for {}",
            url.rsplit('/').next().unwrap_or(url)
        ))));
    }
    let goes_on = status == StatusCode::PARTIAL_CONTENT
        && resp
            .headers()
            .get(CONTENT_RANGE)
            .and_then(|v| v.to_str().ok())
            .and_then(range_start)
            == Some(done);
    let mut file = if goes_on {
        tokio::fs::OpenOptions::new()
            .append(true)
            .open(part)
            .await?
    } else {
        // A server without ranges sends the whole file again.
        done = 0;
        tokio::fs::File::create(part).await?
    };
    let total = size.or(resp.content_length().map(|rest| done + rest));
    if total.is_some_and(|t| t > MAX_DOWNLOAD) {
        return Err(Stop::Fail(Error::Download("the file is too large".into())));
    }
    progress(done, total);
    let mut last_report = done;
    loop {
        let chunk = match resp.chunk().await {
            Ok(Some(chunk)) => chunk,
            Ok(None) => break,
            Err(e) => {
                file.flush().await?;
                return Err(Stop::Retry(if e.is_timeout() {
                    "nothing came for 30 seconds".into()
                } else {
                    "the connection was lost".into()
                }));
            }
        };
        done += chunk.len() as u64;
        if done > MAX_DOWNLOAD || size.is_some_and(|s| done > s) {
            return Err(Stop::Fail(Error::Download(
                "the file is larger than expected".into(),
            )));
        }
        file.write_all(&chunk).await?;
        if done - last_report >= 512 * 1024 {
            last_report = done;
            progress(done, total);
        }
    }
    file.flush().await?;
    progress(done, total);
    if let Some(t) = total {
        if done < t {
            return Err(Stop::Retry(format!("got {done} of {t} bytes")));
        }
    }
    Ok(())
}
