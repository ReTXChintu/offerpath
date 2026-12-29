//! The extension's files, shipped inside the app and written next to its
//! data, so Chrome always loads the version this app speaks to.

use std::path::Path;

use once_cell::sync::Lazy;

macro_rules! extension_files {
    ($($name:literal),* $(,)?) => {
        &[$(($name, include_bytes!(concat!("../../../../apps/chrome-extension/", $name)))),*]
    };
}

const FILES: &[(&str, &[u8])] = extension_files![
    "manifest.json",
    "background.js",
    "page.js",
    "popup.html",
    "popup.css",
    "popup.js",
    "icons/32.png",
    "icons/128.png",
];

pub static EXTENSION_VERSION: Lazy<String> = Lazy::new(|| {
    let manifest: serde_json::Value =
        serde_json::from_slice(FILES[0].1).expect("the extension's manifest is JSON");
    manifest["version"].as_str().unwrap_or_default().to_string()
});

/// Write the files that differ, so an unchanged folder is left alone.
pub fn write_extension(folder: &Path) -> std::io::Result<()> {
    for (name, bytes) in FILES {
        let path = folder.join(name);
        if std::fs::read(&path).is_ok_and(|old| old == *bytes) {
            continue;
        }
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(path, bytes)?;
    }
    Ok(())
}
