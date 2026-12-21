//! Chooses a file in Chrome's own "Open" window during an application.
//!
//! Many upload buttons (LinkedIn Easy Apply, SmartRecruiters, Google Forms,
//! drop zones) have no file input that Claude in Chrome's `file_upload` can
//! fill: they open the operating system's file window, which the browser
//! tools can't reach. For such a run the desktop app starts itself as a small
//! MCP server (`offerpath-desktop --file-picker-mcp <file>...`). Its one
//! tool, `choose_file`, types the path of one of those files into the "Open"
//! window Chrome is showing and presses Open.
//!
//! It only ever chooses the files the run was started with (the documents
//! of that one application) and only fills a window that belongs to Chrome.
//! The file is chosen from a copy in `~/Offerpath uploads` (see `stage`).

use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

use once_cell::sync::OnceCell;
use serde_json::{json, Value};

/// Command-line flag that makes the desktop exe run as this MCP server.
pub const MCP_FLAG: &str = "--file-picker-mcp";
/// MCP server name in the run's MCP config.
pub const SERVER_NAME: &str = "offerpath";
/// The tool's name as Claude sees it.
pub const TOOL: &str = "mcp__offerpath__choose_file";
const TOOL_SHORT: &str = "choose_file";

/// How long `choose_file` waits for Chrome's "Open" window to appear.
const WAIT_FOR_WINDOW: Duration = Duration::from_secs(10);

static HELPER: OnceCell<PathBuf> = OnceCell::new();

/// Called once by the desktop app with its own exe, which serves `MCP_FLAG`.
pub fn set_helper(exe: PathBuf) {
    let _ = HELPER.set(exe);
}

/// The helper exe, when this build can drive the system file window.
pub fn helper() -> Option<&'static PathBuf> {
    if cfg!(windows) {
        HELPER.get()
    } else {
        None
    }
}

/// The run's MCP config (`--mcp-config`): one stdio server allowed to
/// choose exactly `files`.
pub fn mcp_config(exe: &Path, files: &[PathBuf]) -> Value {
    let mut args = vec![MCP_FLAG.to_string()];
    args.extend(files.iter().map(|f| f.to_string_lossy().to_string()));
    json!({
        "mcpServers": {
            SERVER_NAME: {
                "type": "stdio",
                "command": exe.to_string_lossy(),
                "args": args,
            }
        }
    })
}

/// Serve MCP over stdin/stdout until stdin closes. `files` are the only
/// files `choose_file` will choose.
pub fn serve(files: Vec<PathBuf>) -> std::io::Result<()> {
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    for line in stdin.lock().lines() {
        let line = line?;
        if line.trim().is_empty() {
            continue;
        }
        let Ok(msg) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if let Some(reply) = handle(&msg, &files, &|path| choose(path, &files)) {
            writeln!(stdout, "{reply}")?;
            stdout.flush()?;
        }
    }
    Ok(())
}

/// One JSON-RPC message in, at most one reply out (none for notifications).
fn handle(
    msg: &Value,
    files: &[PathBuf],
    choose: &dyn Fn(&str) -> Result<String, String>,
) -> Option<Value> {
    let id = msg.get("id")?.clone();
    let method = msg.get("method").and_then(Value::as_str).unwrap_or("");
    let result = match method {
        "initialize" => json!({
            "protocolVersion": msg
                .pointer("/params/protocolVersion")
                .and_then(Value::as_str)
                .unwrap_or("2025-06-18"),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": SERVER_NAME, "version": env!("CARGO_PKG_VERSION") },
        }),
        "ping" => json!({}),
        "tools/list" => json!({ "tools": [tool_definition(files)] }),
        "tools/call" => {
            let name = msg.pointer("/params/name").and_then(Value::as_str);
            let path = msg
                .pointer("/params/arguments/path")
                .and_then(Value::as_str)
                .unwrap_or("");
            let outcome = if name == Some(TOOL_SHORT) {
                choose(path)
            } else {
                Err(format!("Unknown tool {}", name.unwrap_or("")))
            };
            let (text, is_error) = match outcome {
                Ok(t) => (t, false),
                Err(t) => (t, true),
            };
            json!({ "content": [{ "type": "text", "text": text }], "isError": is_error })
        }
        _ => {
            return Some(json!({
                "jsonrpc": "2.0",
                "id": id,
                "error": { "code": -32601, "message": format!("Method not found: {method}") },
            }))
        }
    };
    Some(json!({ "jsonrpc": "2.0", "id": id, "result": result }))
}

fn tool_definition(files: &[PathBuf]) -> Value {
    let list = files
        .iter()
        .map(|f| format!("- {}", f.display()))
        .collect::<Vec<_>>()
        .join("\n");
    json!({
        "name": TOOL_SHORT,
        "description": format!(
            "Last resort for uploads. First look for the page's file input with read_page filter \"all\" (it is often hidden and listed as a button with type=\"file\") and use file_upload on it. Only when the page has no type=\"file\" element at all: click the upload button once (computer left_click) and call this once with the file's full path, to choose it in the \"Open\" window Chrome shows. It waits up to {} seconds for the window, types the path and presses Open. Afterwards check on the page that the file name shows. Only these files can be chosen:\n{list}",
            WAIT_FOR_WINDOW.as_secs()
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "path": { "type": "string", "description": "Full path of one of the allowed files." }
            },
            "required": ["path"],
            "additionalProperties": false,
        },
    })
}

/// The allowed file `path` names, if any.
fn allowed<'a>(path: &str, files: &'a [PathBuf]) -> Option<&'a PathBuf> {
    let norm = |s: &str| s.trim().trim_matches('"').replace('/', "\\").to_lowercase();
    let wanted = norm(path);
    files.iter().find(|f| norm(&f.to_string_lossy()) == wanted)
}

fn choose(path: &str, files: &[PathBuf]) -> Result<String, String> {
    let Some(file) = allowed(path, files) else {
        return Err(format!(
            "Not an allowed file: {path}. Only the documents of this application can be chosen."
        ));
    };
    if !file.is_file() {
        return Err(format!("The file {} does not exist.", file.display()));
    }
    let staged = stage(file)?;
    platform::choose_in_open_window(&staged, WAIT_FOR_WINDOW)?;
    Ok(format!(
        "Chose {} in Chrome's Open window. Check on the page that the file name shows.",
        staged
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default()
    ))
}

/// Chrome's newer file picker (`showOpenFilePicker`) refuses files under
/// AppData ("contains system files"), where Offerpath keeps its documents.
/// So the file is copied, under its own name, to a plain folder in the home
/// folder first; that folder keeps only the latest upload.
fn stage(file: &Path) -> Result<PathBuf, String> {
    let home = directories::UserDirs::new()
        .map(|d| d.home_dir().to_path_buf())
        .ok_or("No home folder to copy the file to.")?;
    let dir = home.join("Offerpath uploads");
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Could not create {}: {e}", dir.display()))?;
    if let Ok(entries) = std::fs::read_dir(&dir) {
        for entry in entries.flatten() {
            if entry.path().is_file() {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
    let name = file.file_name().ok_or("The file has no name.")?;
    let staged = dir.join(name);
    std::fs::copy(file, &staged).map_err(|e| format!("Could not copy the file: {e}"))?;
    Ok(staged)
}

#[cfg(not(windows))]
mod platform {
    use std::path::Path;
    use std::time::Duration;

    pub fn choose_in_open_window(_file: &Path, _wait: Duration) -> Result<(), String> {
        Err("Choosing a file in the system's Open window works only on Windows.".into())
    }
}

#[cfg(windows)]
mod platform {
    use std::path::Path;
    use std::time::{Duration, Instant};

    use windows_sys::Win32::Foundation::{CloseHandle, BOOL, HWND, LPARAM};
    use windows_sys::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumChildWindows, EnumWindows, GetClassNameW, GetDlgCtrlID, GetDlgItem,
        GetWindowThreadProcessId, IsWindow, IsWindowVisible, SendMessageW, WM_COMMAND, WM_GETTEXT,
        WM_SETTEXT,
    };

    /// The file-name box of the common file dialog (`cmb13`).
    const FILE_NAME_ID: i32 = 1148;
    const IDOK: i32 = 1;
    const IDCANCEL: i32 = 2;

    /// Process that must own the window. A debug build can point it at
    /// another program to test against any Open window.
    fn owner() -> String {
        #[cfg(debug_assertions)]
        if let Ok(o) = std::env::var("OFFERPATH_FILE_PICKER_OWNER") {
            return o.to_lowercase();
        }
        "chrome.exe".into()
    }

    pub fn choose_in_open_window(file: &Path, wait: Duration) -> Result<(), String> {
        let owner = owner();
        let started = Instant::now();
        let dialog = loop {
            let found = open_windows(&owner);
            match found.len() {
                1 => break found[0],
                0 if started.elapsed() < wait => std::thread::sleep(Duration::from_millis(250)),
                0 => {
                    return Err(format!(
                        "No Open window from Chrome appeared within {} seconds. Click the page's upload button once first; if it doesn't open a window, this upload can't be done automatically.",
                        wait.as_secs()
                    ))
                }
                n => {
                    return Err(format!(
                        "{n} Open windows from Chrome are showing, so it is unclear which one is for this upload. Nothing was chosen."
                    ))
                }
            }
        };
        // Give the window a moment to finish building its controls.
        std::thread::sleep(Duration::from_millis(400));
        let edit = file_name_box(dialog).ok_or("Chrome's Open window has no file name box.")?;
        let path = file.to_string_lossy().to_string();
        set_text(edit, &path);
        if !text(edit).eq_ignore_ascii_case(&path) {
            return Err("Could not type the path into Chrome's Open window.".into());
        }
        press(dialog, IDOK);
        let closed_by = Instant::now() + Duration::from_secs(8);
        while Instant::now() < closed_by {
            if !is_open(dialog) {
                return Ok(());
            }
            std::thread::sleep(Duration::from_millis(200));
        }
        // Still open: it's showing an error. Close it so the browser isn't
        // left waiting.
        press(dialog, IDCANCEL);
        Err(
            "Chrome's Open window did not accept the file and was cancelled. Nothing was attached."
                .into(),
        )
    }

    fn is_open(h: HWND) -> bool {
        unsafe { IsWindow(h) != 0 && IsWindowVisible(h) != 0 }
    }

    fn class_name(h: HWND) -> String {
        let mut buf = [0u16; 256];
        let n = unsafe { GetClassNameW(h, buf.as_mut_ptr(), buf.len() as i32) };
        String::from_utf16_lossy(&buf[..n.max(0) as usize])
    }

    fn process_name(h: HWND) -> Option<String> {
        let mut pid = 0u32;
        unsafe { GetWindowThreadProcessId(h, &mut pid) };
        if pid == 0 {
            return None;
        }
        unsafe {
            let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if process.is_null() {
                return None;
            }
            let mut buf = [0u16; 1024];
            let mut len = buf.len() as u32;
            let ok =
                QueryFullProcessImageNameW(process, PROCESS_NAME_WIN32, buf.as_mut_ptr(), &mut len);
            CloseHandle(process);
            if ok == 0 {
                return None;
            }
            let full = String::from_utf16_lossy(&buf[..len as usize]);
            full.rsplit(['\\', '/']).next().map(|s| s.to_lowercase())
        }
    }

    unsafe extern "system" fn collect(h: HWND, out: LPARAM) -> BOOL {
        let list = &mut *(out as *mut Vec<HWND>);
        list.push(h);
        1
    }

    fn top_windows() -> Vec<HWND> {
        let mut list: Vec<HWND> = Vec::new();
        unsafe { EnumWindows(Some(collect), &mut list as *mut Vec<HWND> as LPARAM) };
        list
    }

    fn descendants(parent: HWND) -> Vec<HWND> {
        let mut list: Vec<HWND> = Vec::new();
        unsafe { EnumChildWindows(parent, Some(collect), &mut list as *mut Vec<HWND> as LPARAM) };
        list
    }

    /// Visible file dialogs (a `#32770` with a file name box) owned by `owner`.
    fn open_windows(owner: &str) -> Vec<HWND> {
        top_windows()
            .into_iter()
            .filter(|&h| unsafe { IsWindowVisible(h) } != 0)
            .filter(|&h| class_name(h) == "#32770")
            .filter(|&h| !unsafe { GetDlgItem(h, FILE_NAME_ID) }.is_null())
            .filter(|&h| process_name(h).as_deref() == Some(owner))
            .collect()
    }

    fn file_name_box(dialog: HWND) -> Option<HWND> {
        descendants(dialog).into_iter().find(|&h| {
            (unsafe { GetDlgCtrlID(h) }) == FILE_NAME_ID
                && class_name(h) == "Edit"
                && unsafe { IsWindowVisible(h) } != 0
        })
    }

    fn set_text(h: HWND, s: &str) {
        let wide: Vec<u16> = s.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe { SendMessageW(h, WM_SETTEXT, 0, wide.as_ptr() as LPARAM) };
    }

    fn text(h: HWND) -> String {
        let mut buf = vec![0u16; 2048];
        let n = unsafe { SendMessageW(h, WM_GETTEXT, buf.len(), buf.as_mut_ptr() as LPARAM) };
        String::from_utf16_lossy(&buf[..n.max(0) as usize])
    }

    /// Press a dialog button (Open/Cancel) by sending its BN_CLICKED.
    fn press(dialog: HWND, id: i32) {
        let button = unsafe { GetDlgItem(dialog, id) };
        unsafe { SendMessageW(dialog, WM_COMMAND, id as usize, button as LPARAM) };
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn files() -> Vec<PathBuf> {
        vec![PathBuf::from(
            r"C:\Users\Me\Offerpath\resumes\Biswajit_Resume.pdf",
        )]
    }

    fn call(path: &str) -> Value {
        json!({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"choose_file","arguments":{"path":path}}})
    }

    #[test]
    fn it_introduces_itself_and_its_one_tool() {
        let never = |_: &str| -> Result<String, String> { panic!("not called") };
        let init = json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26"}});
        let reply = handle(&init, &files(), &never).unwrap();
        assert_eq!(reply["result"]["protocolVersion"], "2025-03-26");
        assert_eq!(reply["result"]["serverInfo"]["name"], SERVER_NAME);
        let list = json!({"jsonrpc":"2.0","id":2,"method":"tools/list"});
        let reply = handle(&list, &files(), &never).unwrap();
        let tools = reply["result"]["tools"].as_array().unwrap();
        assert_eq!(tools.len(), 1);
        assert_eq!(tools[0]["name"], TOOL_SHORT);
        assert!(tools[0]["description"]
            .as_str()
            .unwrap()
            .contains("Biswajit_Resume.pdf"));
        assert_eq!(format!("mcp__{SERVER_NAME}__{TOOL_SHORT}"), TOOL);
        // Notifications get no reply.
        let note = json!({"jsonrpc":"2.0","method":"notifications/initialized"});
        assert!(handle(&note, &files(), &never).is_none());
    }

    #[test]
    fn only_the_applications_own_files_can_be_chosen() {
        let f = files();
        assert!(allowed(r"c:/users/me/offerpath/resumes/Biswajit_Resume.pdf", &f).is_some());
        assert!(allowed(r#""C:\Users\Me\Offerpath\resumes\Biswajit_Resume.pdf""#, &f).is_some());
        assert!(allowed(r"C:\Users\Me\Documents\passport.pdf", &f).is_none());
        assert!(allowed(r"C:\Users\Me\Offerpath\resumes\..\secrets.txt", &f).is_none());

        let reply = handle(&call(r"C:\Windows\win.ini"), &f, &|p| choose(p, &f)).unwrap();
        assert_eq!(reply["result"]["isError"], true);
        assert!(reply["result"]["content"][0]["text"]
            .as_str()
            .unwrap()
            .starts_with("Not an allowed file"));
    }

    #[test]
    fn a_tool_call_reports_what_happened() {
        let ok = |p: &str| -> Result<String, String> { Ok(format!("chose {p}")) };
        let reply = handle(&call("x.pdf"), &files(), &ok).unwrap();
        assert_eq!(reply["id"], 3);
        assert_eq!(reply["result"]["isError"], false);
        assert_eq!(reply["result"]["content"][0]["text"], "chose x.pdf");
        let other = json!({"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"rm","arguments":{}}});
        assert_eq!(
            handle(&other, &files(), &ok).unwrap()["result"]["isError"],
            true
        );
        let unknown = json!({"jsonrpc":"2.0","id":5,"method":"resources/list"});
        assert_eq!(
            handle(&unknown, &files(), &ok).unwrap()["error"]["code"],
            -32601
        );
    }

    #[test]
    fn the_mcp_config_starts_the_helper_with_the_files() {
        let cfg = mcp_config(Path::new(r"C:\App\offerpath-desktop.exe"), &files());
        let server = &cfg["mcpServers"][SERVER_NAME];
        assert_eq!(server["command"], r"C:\App\offerpath-desktop.exe");
        assert_eq!(server["args"][0], MCP_FLAG);
        assert_eq!(
            server["args"][1],
            r"C:\Users\Me\Offerpath\resumes\Biswajit_Resume.pdf"
        );
    }
}
