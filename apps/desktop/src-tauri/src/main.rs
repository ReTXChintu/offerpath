// Prevents an extra console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // An application run starts this exe as its file-picker MCP server
    // (see `offerpath_core::file_picker`). Handled before the app starts,
    // so the single-instance guard doesn't hand it to the running window.
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some(offerpath_core::file_picker::MCP_FLAG) {
        let files = args[2..].iter().map(std::path::PathBuf::from).collect();
        let _ = offerpath_core::file_picker::serve(files);
        return;
    }
    offerpath_desktop_lib::run();
}
