//! Downloads that must match a known sha256: the pinned Node and the
//! dependency packs. Streamed to a `.part` file next to the target, hashed on
//! the way, and only renamed into place when the size and checksum match.

use std::path::Path;
use std::time::Duration;

use sha2::{Digest, Sha256};
use tokio::io::AsyncWriteExt;

use crate::{Error, Result};

/// Nothing Learn downloads is bigger than this.
pub const MAX_DOWNLOAD: u64 = 1 << 30;

pub fn http_client() -> reqwest::Client {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        // A slow line still finishes a 150 MB pack; a dead one fails.
        .read_timeout(Duration::from_secs(60))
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
    let part = dest.with_extension("part");
    let mut resp = http
        .get(url)
        .send()
        .await
        .map_err(|e| Error::Download(e.to_string()))?;
    if !resp.status().is_success() {
        return Err(Error::Download(format!(
            "the server answered {} for {}",
            resp.status(),
            url.rsplit('/').next().unwrap_or(url)
        )));
    }
    let total = size.or(resp.content_length());
    if total.is_some_and(|t| t > MAX_DOWNLOAD) {
        return Err(Error::Download("the file is too large".into()));
    }
    let mut file = tokio::fs::File::create(&part).await?;
    let mut hasher = Sha256::new();
    let mut done: u64 = 0;
    let mut last_report = 0u64;
    let result: Result<()> = async {
        while let Some(chunk) = resp
            .chunk()
            .await
            .map_err(|e| Error::Download(e.to_string()))?
        {
            done += chunk.len() as u64;
            if done > MAX_DOWNLOAD || size.is_some_and(|s| done > s) {
                return Err(Error::Download("the file is larger than expected".into()));
            }
            hasher.update(&chunk);
            file.write_all(&chunk).await?;
            if done - last_report >= 512 * 1024 {
                last_report = done;
                progress(done, total);
            }
        }
        file.flush().await?;
        Ok(())
    }
    .await;
    drop(file);
    if let Err(e) = result {
        let _ = tokio::fs::remove_file(&part).await;
        return Err(e);
    }
    progress(done, total);
    let got = to_hex(&hasher.finalize());
    if !got.eq_ignore_ascii_case(sha256) {
        let _ = tokio::fs::remove_file(&part).await;
        return Err(Error::Checksum {
            expected: sha256.to_string(),
            got,
        });
    }
    if let Some(s) = size {
        if done != s {
            let _ = tokio::fs::remove_file(&part).await;
            return Err(Error::Download(format!("got {done} bytes, expected {s}")));
        }
    }
    let _ = tokio::fs::remove_file(dest).await;
    tokio::fs::rename(&part, dest).await?;
    Ok(())
}
