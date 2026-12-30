//! Turns one inbound request envelope from the mobile app into exactly the
//! same `AppContext` / `orchestrator` call the Tauri commands make, so a
//! phone can never do anything the desktop UI couldn't. Kept as a pure
//! function of `(kind, payload) -> Value` so it can be unit-tested directly
//! against the mock Claude runner, with no network involved.

use std::sync::Arc;

use base64::Engine;
use serde_json::{json, Value};

use crate::agent::{company_scan, orchestrator, profile_sync, queue};
use crate::context::AppContext;
use crate::domain::{
    AgentTask, AnswerRecord, AnswerSource, ApplicationAnswer, ApplicationStatus, CompanyScan,
    Submission,
};
use crate::error::{CoreError, CoreResult};

use super::protocol::{
    AnswerPayload, AnswerQuestionsPayload, ApprovePayload, MarkManualCompletePayload,
    RecordInterviewPayload, RejectPayload, RequestFilePayload, SetStatusPayload, WithId,
};

#[derive(serde::Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct JobHuntPayload {
    sources: Vec<String>,
    discover_only: bool,
    prepare_only: bool,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct JobIdPayload {
    job_id: String,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlatformPayload {
    platform: String,
    #[serde(default)]
    resume: bool,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlatformAnswersPayload {
    platform: String,
    answers: Vec<AnswerPayload>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveAnswerPayload {
    #[serde(default)]
    id: String,
    question: String,
    answer: String,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct LinkPayload {
    url: String,
    #[serde(default)]
    apply_now: Option<bool>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct SharedJobPayload {
    #[serde(default)]
    text: String,
    /// Screenshots/PDFs from the phone or web: `{name, base64}`.
    #[serde(default)]
    attachments: Vec<Attachment>,
    #[serde(default)]
    draft_email: Option<bool>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct CompanyScanPayload {
    url: String,
    #[serde(default)]
    company: String,
    #[serde(default)]
    locations: Vec<String>,
    #[serde(default)]
    keywords: Vec<String>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ChooseJobsPayload {
    id: String,
    #[serde(default)]
    job_ids: Vec<String>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReferralPackPayload {
    id: String,
    #[serde(default)]
    per_job: bool,
    #[serde(default)]
    friend_name: Option<String>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct NotePayload {
    id: String,
    note: String,
}

#[derive(serde::Deserialize)]
struct Attachment {
    name: String,
    base64: String,
}

/// Total size of attachments a phone or browser may send in one request.
const MAX_ATTACHMENT_BYTES: usize = 15 * 1024 * 1024;

/// Decode shared attachments into a temporary folder (the run copies them).
fn write_attachments(
    app: &AppContext,
    attachments: &[Attachment],
) -> CoreResult<Vec<std::path::PathBuf>> {
    let dir = app
        .paths
        .temp_dir()
        .join(format!("shared-{}", crate::util::new_id()));
    let mut total = 0;
    let mut out = Vec::new();
    for (i, a) in attachments.iter().enumerate() {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(a.base64.trim())
            .map_err(|_| CoreError::Validation(format!("{} isn't valid base64", a.name)))?;
        total += bytes.len();
        if total > MAX_ATTACHMENT_BYTES {
            return Err(CoreError::Validation(
                "Attachments are larger than 15 MB in total.".into(),
            ));
        }
        std::fs::create_dir_all(&dir)?;
        let name = std::path::Path::new(&a.name);
        let ext = name
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        let stem = name
            .file_stem()
            .map(|s| crate::util::slugify(&s.to_string_lossy()))
            .unwrap_or_default();
        let path = dir.join(format!("{i:02}-{stem}.{ext}"));
        std::fs::write(&path, bytes)?;
        out.push(path);
    }
    Ok(out)
}

fn user_answers(answers: Vec<AnswerPayload>) -> Vec<ApplicationAnswer> {
    answers
        .into_iter()
        .map(|a| ApplicationAnswer {
            question: a.question,
            answer: a.answer,
            source: AnswerSource::User,
        })
        .collect()
}

/// Defensive cap on any single string field sent to the phone (a job
/// description, a note, ...): the mobile app is a review surface, not a
/// place to mirror arbitrarily large text.
const MAX_STRING_LEN: usize = 20_000;
/// Small resumes/cover letters only; anything bigger is opened on the
/// desktop instead of round-tripped over the relay as base64.
const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;

pub async fn dispatch(app: &Arc<AppContext>, kind: &str, payload: Value) -> CoreResult<Value> {
    match kind {
        "list_dashboard" => {
            let dashboard = app.dashboard().await?;
            let mut v = serde_json::to_value(dashboard)?;
            if let Some(agent) = v.get_mut("agent").and_then(|a| a.as_object_mut()) {
                agent.remove("currentActivity");
            }
            cap_strings(&mut v, MAX_STRING_LEN);
            Ok(v)
        }
        "list_applications" => {
            let list = app.list_applications()?;
            let mut v = serde_json::to_value(list)?;
            slim_applications(&mut v);
            // A list, not a reader: the full text comes with `get_application`.
            cap_strings(&mut v, 1_500);
            Ok(v)
        }
        "get_application" => {
            let WithId { id } = parse(payload)?;
            let detail = app.application_detail(&id)?;
            let mut v = serde_json::to_value(detail)?;
            cap_strings(&mut v, MAX_STRING_LEN);
            Ok(v)
        }
        "approve_application" => {
            let p: ApprovePayload = parse(payload)?;
            let application =
                orchestrator::approve_application(app.clone(), &p.id, true, p.email).await?;
            Ok(serde_json::to_value(application)?)
        }
        "reject_application" => {
            let p: RejectPayload = parse(payload)?;
            let application =
                orchestrator::reject_application(app.clone(), &p.id, &p.reason).await?;
            Ok(serde_json::to_value(application)?)
        }
        "apply_application" => {
            let WithId { id } = parse(payload)?;
            submitted(
                queue::submit(
                    app.clone(),
                    AgentTask::Application {
                        application_id: id,
                        resume: false,
                        simulate: None,
                    },
                )
                .await?,
            )
        }
        "answer_application_questions" => {
            let p: AnswerQuestionsPayload = parse(payload)?;
            let answers = p
                .answers
                .into_iter()
                .map(|a| ApplicationAnswer {
                    question: a.question,
                    answer: a.answer,
                    source: AnswerSource::User,
                })
                .collect();
            let application =
                orchestrator::answer_questions(app.clone(), &p.id, answers, true).await?;
            Ok(serde_json::to_value(application)?)
        }
        "mark_manual_application_complete" => {
            let p: MarkManualCompletePayload = parse(payload)?;
            let application =
                orchestrator::mark_manual_complete(app.clone(), &p.id, &p.note).await?;
            Ok(serde_json::to_value(application)?)
        }
        "set_application_status" => {
            let p: SetStatusPayload = parse(payload)?;
            let status = parse_status(&p.status)?;
            let application =
                orchestrator::set_application_status(app.clone(), &p.id, status, &p.note).await?;
            Ok(serde_json::to_value(application)?)
        }
        "record_interview" => {
            let p: RecordInterviewPayload = parse(payload)?;
            let application =
                orchestrator::record_interview(app.clone(), &p.id, p.interview).await?;
            Ok(serde_json::to_value(application)?)
        }
        "request_file" => {
            let p: RequestFilePayload = parse(payload)?;
            request_file(app, &p.path).await
        }
        // ---- the agent ---------------------------------------------------
        "get_agent_status" => {
            let s = app.agent.status().await;
            // Auto-apply's rules, read-only: the web and the phone show them
            // with "Open in the desktop app"; only the desktop's own settings
            // screen changes them (there is no settings request).
            let settings = app.settings().await;
            let rules = settings.auto_apply.clamped();
            Ok(json!({
                "state": s.state, "paused": s.paused, "runKind": s.run_kind, "progress": s.progress,
                "queued": s.queued,
                "autoApply": {
                    "on": settings.approval_mode == crate::settings::ApprovalMode::AutoAboveScore,
                    "minScore": rules.min_score,
                    "dailyCap": rules.daily_cap,
                },
            }))
        }
        "start_job_hunt" => {
            let p: JobHuntPayload = parse_or_default(payload)?;
            submitted(
                queue::submit(
                    app.clone(),
                    AgentTask::JobHunt {
                        discover_only: p.discover_only,
                        prepare_only: p.prepare_only,
                        sources: p.sources,
                    },
                )
                .await?,
            )
        }
        "stop_job_hunt" => Ok(json!({ "stopped": app.agent.request_stop().await })),
        "check_inbox" => submitted(queue::submit(app.clone(), AgentTask::InboxCheck).await?),
        // ---- jobs ----------------------------------------------------------
        "list_jobs" => {
            let mut v = serde_json::to_value(app.list_jobs()?)?;
            // A list, not a reader: the full text comes with `get_job`.
            cap_strings(&mut v, 1_500);
            Ok(v)
        }
        "get_job" => {
            let WithId { id } = parse(payload)?;
            let mut v = serde_json::to_value(app.job_detail(&id)?)?;
            cap_strings(&mut v, MAX_STRING_LEN);
            Ok(v)
        }
        "generate_resume" => {
            let p: JobIdPayload = parse(payload)?;
            submitted(
                queue::submit(app.clone(), AgentTask::GenerateResume { job_id: p.job_id }).await?,
            )
        }
        "reject_job" => {
            let WithId { id } = parse(payload)?;
            Ok(serde_json::to_value(app.reject_job(&id)?)?)
        }
        // ---- job-site profiles -------------------------------------------
        "list_platform_profiles" => Ok(serde_json::to_value(
            profile_sync::platform_profiles(app).await?,
        )?),
        "sync_platform_profile" => {
            let p: PlatformPayload = parse(payload)?;
            submitted(
                queue::submit(
                    app.clone(),
                    AgentTask::ProfileSync {
                        platform: p.platform,
                        resume: p.resume,
                        answers: vec![],
                    },
                )
                .await?,
            )
        }
        "apply_from_link" => {
            let p: LinkPayload = parse(payload)?;
            submitted(
                queue::submit(
                    app.clone(),
                    AgentTask::JobLink {
                        url: p.url,
                        apply_now: p.apply_now.unwrap_or(true),
                    },
                )
                .await?,
            )
        }
        "add_shared_job" => {
            let p: SharedJobPayload = parse(payload)?;
            let files = write_attachments(app, &p.attachments)?
                .into_iter()
                .map(|f| f.to_string_lossy().into_owned())
                .collect();
            submitted(
                queue::submit(
                    app.clone(),
                    AgentTask::SharedJob {
                        text: p.text,
                        files,
                        draft_email: p.draft_email.unwrap_or(true),
                    },
                )
                .await?,
            )
        }
        // ---- company scan (never applies: a shortlist and a referral pack) ----
        "list_company_scans" => {
            let mut scans = app.store.list::<CompanyScan>()?;
            scans.sort_by_key(|s| std::cmp::Reverse(s.created_at));
            let mut v = serde_json::to_value(scans)?;
            cap_strings(&mut v, 1_500);
            Ok(v)
        }
        "get_company_scan" => {
            let WithId { id } = parse(payload)?;
            let mut v = serde_json::to_value(app.store.require::<CompanyScan>(&id)?)?;
            cap_strings(&mut v, MAX_STRING_LEN);
            Ok(v)
        }
        "start_company_scan" => {
            // `{ scan: {...} }` as the desktop command takes it, or flat.
            let payload = payload.get("scan").cloned().unwrap_or(payload);
            let p: CompanyScanPayload = parse(payload)?;
            submitted(
                queue::submit(
                    app.clone(),
                    AgentTask::CompanyScan {
                        url: p.url,
                        company: p.company,
                        locations: p.locations,
                        keywords: p.keywords,
                    },
                )
                .await?,
            )
        }
        "choose_company_scan_jobs" => {
            let p: ChooseJobsPayload = parse(payload)?;
            Ok(serde_json::to_value(company_scan::choose_jobs(
                app, &p.id, &p.job_ids,
            )?)?)
        }
        "make_referral_pack" => {
            let p: ReferralPackPayload = parse(payload)?;
            submitted(
                queue::submit(
                    app.clone(),
                    AgentTask::ReferralPack {
                        scan_id: p.id,
                        per_job: p.per_job,
                        friend_name: p.friend_name,
                    },
                )
                .await?,
            )
        }
        "save_referral_note" => {
            let p: NotePayload = parse(payload)?;
            Ok(serde_json::to_value(company_scan::save_note(
                app, &p.id, &p.note,
            )?)?)
        }
        // ---- the queue -----------------------------------------------------
        "list_queue" => Ok(serde_json::to_value(queue::list(app)?)?),
        "remove_queued_task" => {
            let WithId { id } = parse(payload)?;
            Ok(json!({ "removed": queue::remove(app, &id).await? }))
        }
        "clear_queue" => Ok(json!({ "removed": queue::clear(app).await? })),
        "queue_profile_updates" => Ok(json!({
            "queued": profile_sync::queue_out_of_date(app).await?
        })),
        "answer_platform_questions" => {
            let p: PlatformAnswersPayload = parse(payload)?;
            submitted(
                profile_sync::answer_platform_questions(
                    app.clone(),
                    &p.platform,
                    user_answers(p.answers),
                )
                .await?,
            )
        }
        // ---- saved answers (Candidate > Additional details) --------------
        "list_answers" => Ok(serde_json::to_value(app.list_answers()?)?),
        "save_answer" => {
            let p: SaveAnswerPayload = parse(payload)?;
            let mut record = match app
                .list_answers()?
                .into_iter()
                .find(|a| !p.id.is_empty() && a.id == p.id)
            {
                Some(existing) => existing,
                None => AnswerRecord::new(&app.user_id(), &p.question, &p.answer, "profile"),
            };
            record.question = p.question;
            record.answer = p.answer;
            Ok(serde_json::to_value(app.save_answer(record)?)?)
        }
        other => Err(CoreError::Validation(format!(
            "unknown request type '{other}'"
        ))),
    }
}

/// Like [`parse`], but an empty or missing payload means "defaults".
/// What a start request answers: the run, or its place in the queue.
fn submitted(s: Submission) -> CoreResult<Value> {
    Ok(match (s.run, s.queued) {
        (Some(run), _) => json!({ "runId": run.id, "queued": false }),
        (None, Some(q)) => {
            json!({ "queued": true, "queuedId": q.id, "position": s.position, "title": q.title })
        }
        (None, None) => json!({ "queued": false }),
    })
}

fn parse_or_default<T: serde::de::DeserializeOwned + Default>(payload: Value) -> CoreResult<T> {
    if payload.is_null() || payload.as_object().is_some_and(|o| o.is_empty()) {
        return Ok(T::default());
    }
    parse(payload)
}

fn parse<T: serde::de::DeserializeOwned>(payload: Value) -> CoreResult<T> {
    serde_json::from_value(payload)
        .map_err(|e| CoreError::Validation(format!("invalid request: {e}")))
}

fn parse_status(s: &str) -> CoreResult<ApplicationStatus> {
    serde_json::from_value(Value::String(s.to_string()))
        .map_err(|_| CoreError::Validation(format!("invalid status '{s}'")))
}

async fn request_file(app: &Arc<AppContext>, path: &str) -> CoreResult<Value> {
    let p = std::path::PathBuf::from(path);
    if !crate::util::path_is_inside(&app.paths.root, &p) {
        return Err(CoreError::Validation(
            "that file is outside the Offerpath data directory".into(),
        ));
    }
    let meta = tokio::fs::metadata(&p)
        .await
        .map_err(|_| CoreError::NotFound {
            entity: "file",
            id: path.to_string(),
        })?;
    if !meta.is_file() {
        return Err(CoreError::NotFound {
            entity: "file",
            id: path.to_string(),
        });
    }
    if meta.len() > MAX_FILE_BYTES {
        return Err(CoreError::Validation(
            "that file is too large to send to your phone; open it on the desktop instead".into(),
        ));
    }
    let bytes = tokio::fs::read(&p)
        .await
        .map_err(|e| CoreError::Other(e.to_string()))?;
    let name = p
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "file".into());
    Ok(json!({ "name": name, "base64": base64::engine::general_purpose::STANDARD.encode(bytes) }))
}

/// The list leaves out what only an application's own page shows. With a few
/// hundred applications, the saved form answers alone took the reply over the
/// hub's 8 MB, and the hub closes the connection on that. The ones that still
/// wait for the user keep their answers (the phone's Inbox counts them).
fn slim_applications(list: &mut Value) {
    const KEEP_ANSWERS: [&str; 3] = ["READY_FOR_REVIEW", "WAITING_FOR_USER", "APPROVED"];
    for item in list.as_array_mut().into_iter().flatten() {
        if let Some(job) = item.get_mut("job").and_then(Value::as_object_mut) {
            job.insert("description".into(), json!(""));
        }
        let Some(application) = item.get_mut("application").and_then(Value::as_object_mut) else {
            continue;
        };
        let waits = application
            .get("status")
            .and_then(Value::as_str)
            .is_some_and(|s| KEEP_ANSWERS.contains(&s));
        if !waits {
            application.insert("answers".into(), json!([]));
            application.insert("potentialIssues".into(), json!([]));
            application.insert("statusHistory".into(), json!([]));
        }
    }
}

fn cap_strings(value: &mut Value, max_len: usize) {
    match value {
        Value::String(s) => {
            if s.chars().count() > max_len {
                *s = s.chars().take(max_len).collect();
            }
        }
        Value::Array(items) => items.iter_mut().for_each(|v| cap_strings(v, max_len)),
        Value::Object(map) => map.values_mut().for_each(|v| cap_strings(v, max_len)),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::{ApplicationStatus as S, JobStatus, LOCAL_USER_ID};

    async fn ctx() -> Arc<AppContext> {
        let dir = tempfile::tempdir().unwrap();
        // Keep the tempdir alive for the process; fine for a short test.
        let path = dir.keep();
        AppContext::init_mock(path).await.unwrap()
    }

    #[tokio::test]
    async fn company_scan_requests_choose_and_refuse_but_never_apply() {
        let app = ctx().await;
        let err = dispatch(&app, "start_company_scan", json!({ "scan": { "url": "" } }))
            .await
            .unwrap_err();
        assert!(matches!(err, CoreError::Validation(_)));
        let mut scan = crate::domain::CompanyScan::new(
            LOCAL_USER_ID,
            "https://careers.acme.test",
            "Acme",
            crate::careers::CareersSystem::Oracle,
        );
        scan.status = crate::domain::ScanStatus::Scored;
        scan.jobs.push(crate::company_scan::scanned_from(
            &crate::careers::ListedJob {
                id: "101".into(),
                title: "Engineer".into(),
                url: "https://careers.acme.test/job/101".into(),
                ..Default::default()
            },
        ));
        app.store.put(&scan).unwrap();
        let chosen = dispatch(
            &app,
            "choose_company_scan_jobs",
            json!({ "id": scan.id, "jobIds": ["101"] }),
        )
        .await
        .unwrap();
        assert_eq!(chosen["chosenIds"], json!(["101"]));
        let list = dispatch(&app, "list_company_scans", json!({}))
            .await
            .unwrap();
        assert_eq!(list.as_array().unwrap().len(), 1);
        // A note can only be saved once a pack exists.
        assert!(dispatch(
            &app,
            "save_referral_note",
            json!({ "id": scan.id, "note": "Hi" })
        )
        .await
        .is_err());
        assert!(app
            .store
            .list::<crate::domain::Application>()
            .unwrap()
            .is_empty());
    }

    #[test]
    fn the_application_list_leaves_out_what_only_the_page_shows() {
        let item = |status: &str| {
            json!({
                "application": {
                    "status": status,
                    "answers": [{ "question": "Notice period?", "answer": "30 days" }],
                    "potentialIssues": ["x"],
                    "statusHistory": [{ "status": status }],
                    "appliedAt": "2026-12-30T00:00:00Z",
                },
                "job": { "title": "Engineer", "description": "long" },
            })
        };
        let mut list = json!([item("READY_FOR_REVIEW"), item("APPLIED")]);
        slim_applications(&mut list);
        assert_eq!(
            list[0]["application"]["answers"].as_array().unwrap().len(),
            1
        );
        assert_eq!(list[1]["application"]["answers"], json!([]));
        assert_eq!(list[1]["application"]["statusHistory"], json!([]));
        assert_eq!(list[1]["application"]["appliedAt"], "2026-12-30T00:00:00Z");
        assert_eq!(list[1]["job"]["description"], "");
        assert_eq!(list[1]["job"]["title"], "Engineer");
    }

    #[tokio::test]
    async fn unknown_request_type_is_a_validation_error_not_a_panic() {
        let app = ctx().await;
        let err = dispatch(&app, "delete_everything", json!({}))
            .await
            .unwrap_err();
        assert!(matches!(err, CoreError::Validation(_)));
    }

    #[tokio::test]
    async fn agent_status_shows_auto_apply_rules_read_only() {
        let app = ctx().await;
        let status = dispatch(&app, "get_agent_status", json!({})).await.unwrap();
        let rules = status.get("autoApply").unwrap();
        assert_eq!(rules.get("on"), Some(&json!(false)));
        assert_eq!(rules.get("minScore"), Some(&json!(75)));
        assert_eq!(rules.get("dailyCap"), Some(&json!(25)));
        // There is still no request that changes settings.
        let err = dispatch(&app, "save_settings", json!({}))
            .await
            .unwrap_err();
        assert!(matches!(err, CoreError::Validation(_)));
    }

    #[tokio::test]
    async fn approve_from_mobile_goes_through_the_same_approval_gate() {
        let app = ctx().await;
        // No applications exist yet; approving a made-up id must fail like
        // it would from the desktop UI, not silently succeed.
        let err = dispatch(&app, "approve_application", json!({"id": "does-not-exist"}))
            .await
            .unwrap_err();
        assert!(matches!(err, CoreError::NotFound { .. }));
    }

    #[tokio::test]
    async fn list_dashboard_omits_current_activity_and_caps_long_strings() {
        let app = ctx().await;
        let mut job =
            crate::domain::Job::new(LOCAL_USER_ID, "LinkedIn", "https://x/1", "Acme", "Engineer");
        job.description = "x".repeat(MAX_STRING_LEN + 500);
        job.status = JobStatus::ReadyForReview;
        app.store.put(&job).unwrap();

        let dashboard = dispatch(&app, "list_dashboard", json!({})).await.unwrap();
        assert!(dashboard
            .get("agent")
            .unwrap()
            .get("currentActivity")
            .is_none());

        let apps = dispatch(&app, "list_applications", json!({}))
            .await
            .unwrap();
        assert!(apps.is_array());

        let mut probe = json!({ "d": "x".repeat(MAX_STRING_LEN + 10) });
        cap_strings(&mut probe, MAX_STRING_LEN);
        assert_eq!(probe["d"].as_str().unwrap().chars().count(), MAX_STRING_LEN);
    }

    #[tokio::test]
    async fn set_application_status_rejects_an_unknown_status_string() {
        let app = ctx().await;
        let err = dispatch(
            &app,
            "set_application_status",
            json!({"id": "x", "status": "NOT_A_REAL_STATUS"}),
        )
        .await
        .unwrap_err();
        assert!(matches!(err, CoreError::Validation(_)));
        // Sanity: a real status parses fine (still fails at NotFound, which
        // proves parsing succeeded and it went on to look the app up).
        let err = dispatch(
            &app,
            "set_application_status",
            json!({"id": "x", "status": S::Interview}),
        )
        .await
        .unwrap_err();
        assert!(matches!(err, CoreError::NotFound { .. }));
    }

    #[tokio::test]
    async fn request_file_refuses_paths_outside_the_data_directory() {
        let app = ctx().await;
        let outside = std::env::temp_dir().join("offerpath-outside-test.txt");
        std::fs::write(&outside, "nope").unwrap();
        let err = dispatch(
            &app,
            "request_file",
            json!({"path": outside.to_string_lossy(), "kind": "pdf"}),
        )
        .await
        .unwrap_err();
        assert!(matches!(err, CoreError::Validation(_)));

        let inside = app.paths.resumes_dir().join("probe.txt");
        std::fs::create_dir_all(app.paths.resumes_dir()).unwrap();
        std::fs::write(&inside, "hello").unwrap();
        let ok = dispatch(
            &app,
            "request_file",
            json!({"path": inside.to_string_lossy(), "kind": "pdf"}),
        )
        .await
        .unwrap();
        assert_eq!(ok["name"], "probe.txt");
        assert!(!ok["base64"].as_str().unwrap().is_empty());
    }

    #[tokio::test]
    async fn the_phone_and_web_can_answer_and_trigger_things_through_the_desktop() {
        let app = ctx().await;
        // Saved answers: create, then edit the same record.
        let saved = dispatch(
            &app,
            "save_answer",
            json!({"question": "What is your current annual CTC?", "answer": "12 LPA"}),
        )
        .await
        .unwrap();
        let id = saved["id"].as_str().unwrap().to_string();
        dispatch(
            &app,
            "save_answer",
            json!({"id": id, "question": "What is your current annual CTC?", "answer": "13 LPA"}),
        )
        .await
        .unwrap();
        let list = dispatch(&app, "list_answers", json!({})).await.unwrap();
        assert_eq!(list.as_array().unwrap().len(), 1);
        assert_eq!(list[0]["answer"], "13 LPA");

        let status = dispatch(&app, "get_agent_status", json!({})).await.unwrap();
        assert!(status.get("state").is_some());
        assert!(
            status.get("currentActivity").is_none(),
            "no free text to the phone"
        );
        assert!(dispatch(&app, "list_jobs", json!({}))
            .await
            .unwrap()
            .is_array());
        assert_eq!(
            dispatch(&app, "list_platform_profiles", json!({}))
                .await
                .unwrap()
                .as_array()
                .unwrap()
                .len(),
            crate::domain::PROFILE_PLATFORMS.len()
        );

        // Starting a hunt goes through the orchestrator (the mock profile is
        // incomplete, so the run itself fails its preflight, as on desktop).
        let started = dispatch(
            &app,
            "start_job_hunt",
            json!({"sources": ["LinkedIn Posts"]}),
        )
        .await
        .unwrap();
        assert!(started["runId"].is_string());
        // The Gmail check refuses when nothing was sent yet, like the desktop button.
        assert!(dispatch(&app, "check_inbox", json!({})).await.is_err());
    }
}
