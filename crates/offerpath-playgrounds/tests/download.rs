//! A download over a bad line: it goes on from where it stopped, keeps what
//! it has for the next try, and never accepts a damaged file.
mod common;

use offerpath_playgrounds::download::{download_verified, http_client};
use offerpath_playgrounds::Error;

fn body() -> Vec<u8> {
    (0..100_000u32).map(|i| (i % 251) as u8).collect()
}

#[tokio::test]
async fn goes_on_after_every_drop() {
    let dir = tempfile::tempdir().unwrap();
    let dest = dir.path().join("file.tar.gz");
    let b = body();
    let (url, seen) = common::flaky(b.clone(), 9_000, true);
    let size = Some(b.len() as u64);
    download_verified(
        &http_client(),
        &url,
        &dest,
        &common::sha256(&b),
        size,
        &|_, _| {},
    )
    .await
    .unwrap();
    assert_eq!(std::fs::read(&dest).unwrap(), b);
    let seen = seen.lock().unwrap();
    // More drops than tries in a row: each one brought bytes, so it kept going.
    assert!(seen.len() > 5, "{seen:?}");
    assert_eq!(seen[0], "");
    assert_eq!(seen[1], "9000-");
    // Nothing is left beside the file.
    assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
}

#[tokio::test]
async fn a_server_without_ranges_starts_over_and_gives_up_with_a_reason() {
    let dir = tempfile::tempdir().unwrap();
    let dest = dir.path().join("file.tar.gz");
    let b = body();
    let (url, _) = common::flaky(b.clone(), 9_000, false);
    let size = Some(b.len() as u64);
    let sha = common::sha256(&b);
    let err = download_verified(&http_client(), &url, &dest, &sha, size, &|_, _| {})
        .await
        .unwrap_err()
        .to_string();
    assert!(err.contains("Check your internet"), "{err}");
    assert!(err.contains("goes on from there"), "{err}");
    assert!(!dest.exists());

    // Later, on a good line: the next install continues the kept bytes.
    let (url, seen) = common::flaky(b.clone(), usize::MAX, true);
    download_verified(&http_client(), &url, &dest, &sha, size, &|_, _| {})
        .await
        .unwrap();
    assert_eq!(std::fs::read(&dest).unwrap(), b);
    assert_eq!(*seen.lock().unwrap(), ["9000-"]);
}

#[tokio::test]
async fn damaged_bytes_from_before_get_one_fresh_start() {
    let dir = tempfile::tempdir().unwrap();
    let dest = dir.path().join("file.tar.gz");
    let b = body();
    let sha = common::sha256(&b);
    let part = dest.with_extension(format!("{}.part", &sha[..12]));
    std::fs::write(&part, vec![7u8; 5_000]).unwrap();
    let (url, seen) = common::flaky(b.clone(), usize::MAX, true);
    let size = Some(b.len() as u64);
    download_verified(&http_client(), &url, &dest, &sha, size, &|_, _| {})
        .await
        .unwrap();
    assert_eq!(std::fs::read(&dest).unwrap(), b);
    assert_eq!(*seen.lock().unwrap(), ["5000-", ""]);

    // A file that is wrong from the start is refused, and not kept.
    std::fs::remove_file(&dest).unwrap();
    let wrong = "0".repeat(64);
    let err = download_verified(&http_client(), &url, &dest, &wrong, size, &|_, _| {})
        .await
        .unwrap_err();
    assert!(matches!(err, Error::Checksum { .. }), "{err}");
    assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 0);
}

#[tokio::test]
async fn no_connection_says_so() {
    let dir = tempfile::tempdir().unwrap();
    // A port nothing listens on.
    let port = {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        l.local_addr().unwrap().port()
    };
    let url = format!("http://127.0.0.1:{port}/file.tar.gz");
    let dest = dir.path().join("file.tar.gz");
    let err = download_verified(
        &http_client(),
        &url,
        &dest,
        &"0".repeat(64),
        Some(10),
        &|_, _| {},
    )
    .await
    .unwrap_err()
    .to_string();
    assert!(err.contains("could not connect"), "{err}");
    assert!(!err.contains("goes on from there"), "{err}");
}
