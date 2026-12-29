//! What a run may never do in the browser, whatever its prompt says.

use std::path::{Path, PathBuf};

use base64::Engine;
use serde_json::{json, Value};
use url::Url;

use super::Access;

const MAX_UPLOAD_BYTES: u64 = 15 * 1024 * 1024;

pub fn check_url(url: &str) -> Result<String, String> {
    let url = url.trim();
    if matches!(url, "back" | "forward") {
        return Ok(url.into());
    }
    let full = if url.contains("://") {
        url.to_string()
    } else {
        format!("https://{url}")
    };
    match Url::parse(&full) {
        Ok(u) if matches!(u.scheme(), "http" | "https") && u.host_str().is_some() => {
            Ok(u.to_string())
        }
        _ => Err(format!(
            "Only http and https addresses can be opened, not {url}"
        )),
    }
}

/// The account in a Gmail tab's title ("Inbox (13) - ada@example.com -
/// Gmail"; a Workspace account ends in its own mail name instead). The
/// account comes second to last, so an address in a subject isn't taken.
pub fn gmail_account(title: &str) -> Option<String> {
    let mut parts = title.rsplit(" - ");
    parts.next()?;
    let account = parts.next()?.trim();
    (account.contains('@') && !account.contains(char::is_whitespace))
        .then(|| account.to_lowercase())
}

/// Gmail ignores dots and capitals in its own addresses.
fn same_mailbox(a: &str, b: &str) -> bool {
    let plain = |s: &str| {
        let s = s.trim().to_lowercase();
        match s.strip_suffix("@gmail.com") {
            Some(name) => format!("{}@gmail.com", name.replace('.', "")),
            None => s,
        }
    };
    plain(a) == plain(b)
}

/// Nothing is read, typed or sent in a mailbox that isn't the candidate's.
pub fn check_mailbox(access: &Access, tab: &Value) -> Result<(), String> {
    let url = tab["url"].as_str().unwrap_or_default();
    let is_gmail = Url::parse(url)
        .ok()
        .and_then(|u| u.host_str().map(|h| h == "mail.google.com"))
        .unwrap_or(false);
    if !is_gmail {
        return Ok(());
    }
    let own = access.gmail_account.trim();
    if own.is_empty() {
        return Err("The candidate's profile has no email address, so Offerpath can't tell which mailbox is theirs. Stop and report that they must add it to their profile.".into());
    }
    match gmail_account(tab["title"].as_str().unwrap_or_default()) {
        Some(account) if same_mailbox(&account, own) => Ok(()),
        Some(account) => Err(format!(
            "Blocked: this mailbox is {account}, not the candidate's {own}. Try https://mail.google.com/mail/u/1/ (then /u/2/) for {own}. If it isn't signed in here, stop and report that."
        )),
        None => Err(format!(
            "Gmail hasn't shown which account this is yet. Wait 2 seconds and try again. If it is a sign-in page, stop and report that {own} must be signed in."
        )),
    }
}

/// Reads the files to upload, from the run's own folders only.
pub fn read_uploads(access: &Access, paths: &[PathBuf]) -> Result<Vec<Value>, String> {
    if paths.is_empty() {
        return Err("Give at least one path.".into());
    }
    paths.iter().map(|p| read_upload(access, p)).collect()
}

fn read_upload(access: &Access, path: &Path) -> Result<Value, String> {
    let shown = path.display();
    // Resolves `..` and links, so neither leads out of the allowed folders.
    let real = path
        .canonicalize()
        .map_err(|_| format!("There is no file {shown}"))?;
    let allowed = access
        .upload_dirs
        .iter()
        .filter_map(|d| d.canonicalize().ok())
        .any(|d| real.starts_with(d));
    if !allowed {
        return Err(format!(
            "{shown} is not one of this task's documents, so it can't be uploaded."
        ));
    }
    let size = real.metadata().map_err(|e| e.to_string())?.len();
    if size > MAX_UPLOAD_BYTES {
        return Err(format!("{shown} is too big to upload."));
    }
    let bytes = std::fs::read(&real).map_err(|e| format!("Couldn't read {shown}: {e}"))?;
    let extension = real
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    let mime = match extension.as_str() {
        "pdf" => "application/pdf",
        "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "doc" => "application/msword",
        "txt" => "text/plain",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        _ => "application/octet-stream",
    };
    Ok(json!({
        "name": real.file_name().map(|n| n.to_string_lossy()).unwrap_or_default(),
        "mime": mime,
        "data": base64::engine::general_purpose::STANDARD.encode(bytes),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn access(account: &str) -> Access {
        Access {
            gmail_account: account.into(),
            ..Default::default()
        }
    }

    fn gmail(title: &str) -> Value {
        json!({ "url": "https://mail.google.com/mail/u/0/#inbox", "title": title })
    }

    #[test]
    fn only_the_candidates_own_mailbox_may_be_used() {
        let a = access("ada.lovelace@gmail.com");
        assert!(check_mailbox(&a, &gmail("Inbox (13) - ada.lovelace@gmail.com - Gmail")).is_ok());
        assert!(check_mailbox(&a, &gmail("Inbox - AdaLovelace@gmail.com - Gmail")).is_ok());
        let e = check_mailbox(&a, &gmail("Inbox (13) - work@gmail.com - Gmail")).unwrap_err();
        assert!(
            e.starts_with("Blocked: this mailbox is work@gmail.com"),
            "{e}"
        );
        let workspace = gmail("Inbox - ada@example.org - Example Mail");
        assert!(check_mailbox(&a, &workspace).is_err());
        // Still loading, or a sign-in page: not known, so not allowed.
        assert!(check_mailbox(&a, &gmail("Gmail")).is_err());
        assert!(check_mailbox(&access(""), &gmail("Inbox - x@gmail.com - Gmail")).is_err());
        let elsewhere = json!({ "url": "https://jobs.example/apply", "title": "Apply" });
        assert!(check_mailbox(&a, &elsewhere).is_ok());
    }

    #[test]
    fn an_address_in_a_subject_is_not_the_account() {
        let a = access("ada@gmail.com");
        let tab = gmail("Re: ada@gmail.com - your CV - work@gmail.com - Gmail");
        assert!(check_mailbox(&a, &tab).is_err());
        assert_eq!(
            gmail_account("ada@gmail.com - Gmail").as_deref(),
            Some("ada@gmail.com")
        );
    }

    #[test]
    fn only_web_addresses_open() {
        assert_eq!(
            check_url("jobs.example/a").unwrap(),
            "https://jobs.example/a"
        );
        assert_eq!(check_url("back").unwrap(), "back");
        for bad in [
            "file:///c:/x",
            "chrome://settings",
            "javascript:alert(1)",
            "",
        ] {
            assert!(check_url(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn files_upload_only_from_the_runs_folders() {
        let dir = tempfile::tempdir().unwrap();
        let mine = dir.path().join("cv");
        std::fs::create_dir(&mine).unwrap();
        std::fs::write(mine.join("Resume.pdf"), b"%PDF").unwrap();
        std::fs::write(dir.path().join("secret.txt"), b"no").unwrap();
        let access = Access {
            upload_dirs: vec![mine.clone()],
            ..Default::default()
        };
        let files = read_uploads(&access, &[mine.join("Resume.pdf")]).unwrap();
        assert_eq!(files[0]["name"], "Resume.pdf");
        assert_eq!(files[0]["mime"], "application/pdf");
        assert!(read_uploads(&access, &[dir.path().join("secret.txt")]).is_err());
        assert!(read_uploads(&access, &[mine.join("..").join("secret.txt")]).is_err());
        assert!(read_uploads(&access, &[]).is_err());
    }
}
