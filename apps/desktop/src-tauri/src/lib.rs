//! Tauri shell: creates the core `AppContext`, exposes commands to the React
//! UI and forwards agent events, status, sync status, log entries and data
//! change notifications as Tauri events.

mod commands;
mod playgrounds;
mod practice_call;
mod tray;
mod updates;

pub(crate) use tray::show_main_window;

use std::sync::Arc;

use offerpath_core::logging::{self, LogBuffer};
use offerpath_core::paths::AppPaths;
use offerpath_core::remote::RemoteClient;
use offerpath_core::AppContext;
use tauri::{AppHandle, Emitter, Manager};

pub const EVENT_AGENT: &str = "agent:event";
pub const EVENT_AGENT_STATUS: &str = "agent:status";
pub const EVENT_SYNC_STATUS: &str = "sync:status";
pub const EVENT_LOG: &str = "log:entry";
pub const EVENT_DATA_CHANGED: &str = "data:changed";
pub const EVENT_REMOTE_STATUS: &str = "remote:status";

fn forward_events(app: AppHandle, ctx: Arc<AppContext>) {
    let mut events = ctx.agent.bus.subscribe_events();
    let h = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            match events.recv().await {
                Ok(ev) => {
                    if ev.kind == "NOTIFICATION" {
                        show_os_notification(&h, &ev.data);
                    }
                    let _ = h.emit(EVENT_AGENT, &ev);
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                Err(_) => break,
            }
        }
    });
    let mut status = ctx.agent.bus.subscribe_status();
    let h = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            match status.recv().await {
                Ok(s) => {
                    let _ = h.emit(EVENT_AGENT_STATUS, &s);
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                Err(_) => break,
            }
        }
    });
    let mut sync = ctx.sync.subscribe();
    let h = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            match sync.recv().await {
                Ok(s) => {
                    let _ = h.emit(EVENT_SYNC_STATUS, &s);
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                Err(_) => break,
            }
        }
    });
    let mut logs = ctx.logs.subscribe();
    let h = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            match logs.recv().await {
                Ok(entry) => {
                    let _ = h.emit(EVENT_LOG, &entry);
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                Err(_) => break,
            }
        }
    });
    let mut changes = ctx.store.subscribe();
    let h = app.clone();
    tauri::async_runtime::spawn(async move {
        // Coalesce bursts of writes into one notification per collection.
        loop {
            match changes.recv().await {
                Ok(collection) => {
                    let mut set = std::collections::BTreeSet::new();
                    set.insert(collection);
                    tokio::time::sleep(std::time::Duration::from_millis(150)).await;
                    while let Ok(c) = changes.try_recv() {
                        set.insert(c);
                    }
                    let _ = h.emit(EVENT_DATA_CHANGED, set.into_iter().collect::<Vec<_>>());
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                Err(_) => break,
            }
        }
    });
}

/// A Windows notification for things the user should hear about even when
/// the window is in the background (see `AppContext::notify`).
pub(crate) fn show_os_notification(app: &AppHandle, data: &serde_json::Value) {
    use tauri_plugin_notification::NotificationExt;
    let text = |key: &str| {
        data.get(key)
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string()
    };
    let title = text("title");
    if title.is_empty() {
        return;
    }
    let mut builder = app.notification().builder().title(title);
    let body = text("body");
    if !body.is_empty() {
        builder = builder.body(body);
    }
    if let Err(e) = builder.show() {
        tracing::warn!(error = %e, "could not show a desktop notification");
    }
}

fn forward_remote_events(app: AppHandle, remote: Arc<RemoteClient>) {
    let mut status = remote.subscribe();
    tauri::async_runtime::spawn(async move {
        loop {
            match status.recv().await {
                Ok(s) => {
                    let _ = app.emit(EVENT_REMOTE_STATUS, &s);
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                Err(_) => break,
            }
        }
    });
}

/// Whether `url` is this app's own content: the bundled pages
/// (`http://tauri.localhost` on Windows, `tauri://localhost` elsewhere) or
/// the dev server on localhost. Only these may use the microphone unasked.
fn is_app_origin(url: &tauri::Url) -> bool {
    let bundled = matches!(
        (url.scheme(), url.host_str()),
        ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
    );
    let dev_server =
        cfg!(debug_assertions) && url.scheme() == "http" && url.host_str() == Some("localhost");
    bundled || dev_server
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Development convenience: a `.env` in the repo (or any parent directory)
    // can set OFFERPATH_DATA_DIR, MOCK_MODE, CLAUDE_CLI_PATH, ...
    let _ = dotenvy::dotenv();
    let paths = match AppPaths::detect() {
        Ok(p) => p,
        Err(e) => {
            eprintln!("Offerpath could not create its data directory: {e}");
            std::process::exit(1);
        }
    };
    let logs = LogBuffer::new(5000, Some(paths.logs_dir()));
    logging::init(logs.clone());
    tracing::info!(version = env!("CARGO_PKG_VERSION"), "Offerpath starting");
    match offerpath_core::legacy::import_pending(&paths) {
        Some(Ok(report)) => tracing::info!(
            documents = report.documents,
            files = report.files,
            "imported Job Hunter data"
        ),
        Some(Err(e)) => tracing::error!(error = %e, "importing Job Hunter data failed"),
        None => {}
    }

    // Learn's Node helper: started by the first check of a Node plugin.
    let learn_node = offerpath_playgrounds::Playgrounds::new(paths.root.join("playgrounds"));
    let learn_node_idle = learn_node.clone();

    tauri::Builder::default()
        // First, so a second launch only brings the running window forward:
        // two desktops would fight over the hub and the local store.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        // Practice call's capture of both sides of a call (practice_call.rs).
        .manage(practice_call::CallCapture::default())
        // Learn's Node helper and Node plugins (playgrounds.rs).
        .manage(learn_node.clone())
        // Closing the window hides it: this desktop runs the user's AI and
        // their job hunt, so it keeps running in the tray until Quit.
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        // Live practice and voice mock interviews listen (and watch, for
        // the body-language coaching that runs in the page) through the
        // webview's getUserMedia. The app's own pages may use the
        // microphone and the camera without WebView2's "tauri.localhost
        // wants to use your microphone" prompt (Windows' own privacy
        // settings still apply); anything else gets the default.
        .on_permission_request(|webview, kind| {
            use tauri::webview::{PermissionKind, PermissionResponse};
            match kind {
                PermissionKind::Microphone | PermissionKind::Camera
                    if webview.url().map(|u| is_app_origin(&u)).unwrap_or(false) =>
                {
                    PermissionResponse::Allow
                }
                _ => PermissionResponse::Default,
            }
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            tray::create(&handle)?;
            let ctx =
                tauri::async_runtime::block_on(AppContext::init(paths.clone(), logs.clone()))?;
            forward_events(handle.clone(), ctx.clone());
            tauri::async_runtime::spawn(offerpath_core::agent::profile_sync::run_auto_sync(
                ctx.clone(),
            ));
            tauri::async_runtime::spawn(offerpath_core::agent::inbox::run_inbox_checks(
                ctx.clone(),
            ));
            let remote = RemoteClient::new(ctx.clone());
            tauri::async_runtime::spawn(remote.clone().run());
            forward_remote_events(handle.clone(), remote.clone());
            app.manage(ctx);
            app.manage(remote);
            playgrounds::spawn_idle_stop(learn_node_idle.clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_setup_status,
            commands::get_legacy_import,
            commands::import_legacy_data,
            commands::get_settings,
            commands::save_settings,
            commands::get_server_info,
            updates::get_about_info,
            updates::check_for_update,
            updates::install_update,
            commands::test_backend,
            commands::backend_register,
            commands::backend_login,
            commands::backend_logout,
            commands::get_sync_status,
            commands::learn_api_request,
            commands::show_notification,
            commands::start_voice_typing,
            commands::learn_api_download,
            practice_call::practice_call_support,
            practice_call::practice_call_start,
            practice_call::practice_call_stop,
            commands::get_candidate_profile,
            commands::save_candidate_profile,
            commands::list_experiences,
            commands::save_experience,
            commands::delete_experience,
            commands::list_projects,
            commands::draft_project,
            commands::save_project,
            commands::delete_project,
            commands::mark_skills_known,
            commands::list_platform_profiles,
            commands::get_publishing_plan,
            commands::suggest_project_picks,
            commands::save_publishing_plan,
            commands::sync_platform_profile,
            commands::answer_platform_questions,
            commands::set_platform_auto_sync,
            commands::queue_profile_updates,
            commands::add_shared_job,
            commands::list_company_scans,
            commands::get_company_scan,
            commands::start_company_scan,
            commands::choose_company_scan_jobs,
            commands::make_referral_pack,
            commands::save_referral_note,
            commands::delete_company_scan,
            commands::apply_from_link,
            commands::list_notifications,
            commands::check_inbox_now,
            commands::restore_application_files,
            commands::mark_notifications_read,
            commands::import_master_resume,
            commands::parse_master_resume,
            commands::get_master_resume_text,
            commands::list_jobs,
            commands::get_job,
            commands::set_job_saved,
            commands::reject_job,
            commands::delete_job,
            commands::list_applications,
            commands::get_application,
            commands::approve_application,
            commands::reject_application,
            commands::apply_application,
            commands::answer_application_questions,
            commands::mark_manual_application_complete,
            commands::set_application_status,
            commands::record_interview,
            commands::add_application_note,
            commands::list_resumes,
            commands::update_resume_content,
            commands::update_cover_letter,
            commands::read_text_file,
            commands::read_receipt_image,
            commands::list_answers,
            commands::save_answer,
            commands::delete_answer,
            commands::get_agent_status,
            commands::start_job_hunt,
            commands::stop_job_hunt,
            commands::pause_agent,
            commands::resume_agent,
            commands::discover_jobs,
            commands::prepare_applications,
            commands::list_queue,
            commands::remove_queued_task,
            commands::clear_queue,
            commands::analyze_job,
            commands::generate_resume,
            commands::generate_cover_letter,
            commands::list_agent_runs,
            commands::get_run_events,
            commands::get_logs,
            commands::clear_logs,
            commands::export_logs,
            commands::get_browser_status,
            commands::pair_browser_profile,
            commands::refuse_browser_profile,
            commands::unpair_browser,
            commands::open_url,
            commands::open_path,
            commands::get_dashboard,
            commands::get_remote_status,
            commands::remote_register,
            commands::remote_login,
            commands::remote_logout,
            commands::remote_create_pairing_code,
            commands::remote_list_devices,
            commands::remote_revoke_device,
            playgrounds::playground_status,
            playgrounds::playground_helper_start,
            playgrounds::playground_helper_stop,
            playgrounds::playground_install,
            playgrounds::playground_remove,
            playgrounds::playground_run,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Offerpath")
        .run(move |_app, event| {
            // A clean stop for Learn's Node helper (its mongod and runs too).
            if let tauri::RunEvent::Exit = event {
                tauri::async_runtime::block_on(learn_node.stop_helper());
            }
        });
}

#[cfg(test)]
mod tests {
    use super::is_app_origin;

    #[test]
    fn only_the_apps_own_pages_get_the_microphone() {
        let ok = |u: &str| is_app_origin(&tauri::Url::parse(u).unwrap());
        assert!(ok("http://tauri.localhost/#/live-practice/abc"));
        assert!(ok("tauri://localhost/index.html"));
        assert!(!ok("https://example.com/"));
        assert!(!ok("http://tauri.localhost.evil.com/"));
        assert!(!ok("http://192.168.1.5:50004/"));
    }
}
