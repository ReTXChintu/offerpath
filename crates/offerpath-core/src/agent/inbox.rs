//! Watches the user's Gmail (inbox and spam) for employers' replies to the
//! applications Offerpath sent, attaches them to the application and tells
//! the user on every device. Read-only: nothing is ever answered or moved.

use std::sync::Arc;

use chrono::Duration;
use serde::Deserialize;
use serde_json::{json, Value};

use super::steps::{self, StepCtx};
use crate::context::AppContext;
use crate::domain::*;
use crate::error::{CoreError, CoreResult};
use crate::prompts;
use crate::util::now;

/// How far back replies are looked for, and how long after applying an
/// application stays watched.
pub const WATCH_DAYS: i64 = 60;

/// Applications worth watching: sent (or further along) recently.
pub fn tracked_applications(app: &AppContext) -> CoreResult<Vec<(Application, Job)>> {
    let since = now() - Duration::days(WATCH_DAYS);
    let jobs = app.store.list::<Job>()?;
    let mut out: Vec<(Application, Job)> = app
        .store
        .list::<Application>()?
        .into_iter()
        .filter(|a| {
            matches!(
                a.status,
                ApplicationStatus::Applied
                    | ApplicationStatus::Interview
                    | ApplicationStatus::Offer
            ) && a.applied_at.unwrap_or(a.updated_at) >= since
        })
        .filter_map(|a| {
            let job = jobs.iter().find(|j| j.id == a.job_id)?.clone();
            Some((a, job))
        })
        .collect();
    out.sort_by_key(|(a, _)| std::cmp::Reverse(a.applied_at.unwrap_or(a.updated_at)));
    Ok(out)
}

fn applications_for_prompt(tracked: &[(Application, Job)]) -> Value {
    Value::Array(
        tracked
            .iter()
            .map(|(a, j)| {
                json!({
                    "applicationId": a.id,
                    "company": j.company,
                    "title": j.title,
                    "applyEmail": j.apply_email,
                    "appliedAt": a.applied_at,
                    "source": j.source,
                    "knownReplies": a.replies.iter().map(|r| json!({
                        "from": r.from, "subject": r.subject, "receivedAt": r.received_at,
                    })).collect::<Vec<_>>(),
                })
            })
            .collect(),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReplyOut {
    application_id: String,
    #[serde(flatten)]
    reply: EmailReply,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InboxOut {
    #[serde(default)]
    replies: Vec<ReplyOut>,
    #[serde(default)]
    blocked: bool,
    #[serde(default)]
    blocked_reason: String,
}

/// Check Gmail now, in the background.
pub async fn start_inbox_check(app: Arc<AppContext>) -> CoreResult<AgentRun> {
    let tracked = tracked_applications(&app)?;
    if tracked.is_empty() {
        return Err(CoreError::Validation(
            "No sent applications to look for replies to yet.".into(),
        ));
    }
    let previous_failed = recent_checks(&app)?
        .first()
        .is_some_and(|r| r.state == AgentState::Failed);
    let mut run = AgentRun::new(&app.user_id(), RunKind::InboxCheck, app.is_mock().await);
    run.job_ids = tracked.iter().map(|(_, j)| j.id.clone()).collect();
    let cancel = app.agent.begin(&run).await?;
    run.updated_at = now();
    app.store.put(&run)?;
    let run_id = run.id.clone();
    let app2 = app.clone();
    let task = tokio::spawn(async move {
        let step = StepCtx::new(app2.clone(), &run_id, cancel);
        let result = check_inbox(&step, &tracked).await;
        let mut run: AgentRun = app2
            .store
            .get(&run_id)
            .ok()
            .flatten()
            .unwrap_or_else(|| AgentRun::new(&app2.user_id(), RunKind::InboxCheck, false));
        run.finished_at = Some(now());
        run.stats = app2.agent.stats_of(&run_id).await;
        let (state, error) = match &result {
            Ok(_) | Err(CoreError::Cancelled) => (AgentState::Completed, None),
            Err(e) => (AgentState::Failed, Some(e.user_message())),
        };
        if let Err(e) = &result {
            // One notice per streak of failures, not one every retry.
            if !matches!(e, CoreError::Cancelled) && !previous_failed {
                app2.notify(
                    Notification::new(
                        &app2.user_id(),
                        EventLevel::Error,
                        "INBOX_CHECK_FAILED",
                        "Couldn't check your inbox for replies",
                        e.user_message(),
                    )
                    .link("applications", None),
                );
            }
        }
        run.state = state;
        run.error = error.clone();
        app2.agent.finish(state, error, &run_id).await;
        run.updated_at = now();
        let _ = app2.store.put(&run);
    });
    app.agent.set_task(task).await;
    Ok(run)
}

/// Returns how many new replies were found.
async fn check_inbox(step: &StepCtx, tracked: &[(Application, Job)]) -> CoreResult<usize> {
    let app = &step.app;
    steps::preflight(step, true).await?;
    app.agent
        .transition(AgentState::CheckingInbox, &step.run_id)
        .await?;
    step.activity("Checking Gmail for replies").await;
    step.event(
        EventLevel::Info,
        "STEP_STARTED",
        format!(
            "Looking for replies to {} applications in Gmail (inbox and spam)",
            tracked.len()
        ),
    );
    let settings = app.settings().await;
    let applications = applications_for_prompt(tracked);
    let account = app.profile()?.personal.email;
    let mut req = step
        .request(
            "check_inbox",
            prompts::inbox_check_prompt(&applications, WATCH_DAYS as u32, &account),
        )
        .await?;
    req.chrome = true;
    // Reading only: no form input or uploads.
    req.allowed_tools = prompts::chrome_tools(false);
    req.json_schema = Some(prompts::schemas::inbox_check());
    req.max_turns = settings.claude.max_turns_browser;
    req.mock_context = json!({ "applications": applications });
    let resp = step.run_claude(req).await?;
    let out: InboxOut = steps::structured(&resp, "inbox check")?;
    if out.blocked {
        return Err(CoreError::Validation(if out.blocked_reason.is_empty() {
            "Gmail isn't available in Chrome. Sign in to Gmail and try again.".into()
        } else {
            out.blocked_reason
        }));
    }

    let mut found = 0;
    for ReplyOut {
        application_id,
        mut reply,
    } in out.replies
    {
        let Some(mut application) = app.store.get::<Application>(&application_id)? else {
            tracing::warn!(%application_id, "reply for an unknown application ignored");
            continue;
        };
        if application.replies.iter().any(|r| r.same_email(&reply)) {
            continue;
        }
        let Ok(job) = app.store.require::<Job>(&application.job_id) else {
            continue;
        };
        reply.found_at = now();
        if reply.id.is_empty() {
            reply.id = crate::util::new_id();
        }
        application.replies.push(reply.clone());
        application.updated_at = now();
        let reopened = reopen_if_incomplete(&mut application, &reply)?;
        app.store.put(&application)?;
        found += 1;
        if let Some(input) = interview_from_reply(&application, &reply) {
            if let Err(error) =
                super::orchestrator::record_interview(app.clone(), &application.id, input).await
            {
                tracing::warn!(%error, application_id = %application.id, "interview from email not recorded");
            }
        }
        if reopened {
            if let Ok(mut job) = app.store.require::<Job>(&application.job_id) {
                job.status = JobStatus::ManualActionRequired;
                job.touch();
                app.store.put(&job)?;
            }
        }

        let in_spam = reply.folder.eq_ignore_ascii_case("SPAM");
        let (level, what) = match reply.kind.as_str() {
            "INTERVIEW" => (EventLevel::Success, "wants to interview you"),
            "OFFER" => (EventLevel::Success, "made you an offer"),
            "ASSESSMENT" => (EventLevel::Warn, "sent you an assessment"),
            "QUESTION" => (EventLevel::Warn, "has a question for you"),
            "REJECTION" => (EventLevel::Info, "replied: not moving forward"),
            "ACKNOWLEDGEMENT" => (EventLevel::Info, "acknowledged your application"),
            "INCOMPLETE" => (EventLevel::Warn, "says your application isn't complete"),
            _ => (EventLevel::Info, "replied"),
        };
        let title = format!(
            "{} {what}{}",
            job.company,
            if in_spam { " (in Spam)" } else { "" }
        );
        step.event_with(
            level,
            "REPLY_FOUND",
            title.clone(),
            json!({ "applicationId": application.id, "kind": reply.kind, "folder": reply.folder }),
        );
        app.notify(
            Notification::new(
                &application.user_id,
                level,
                "APPLICATION_REPLY",
                title,
                format!("{} — {}", reply.subject, reply.summary),
            )
            .link("application", Some(&application.id)),
        );
    }
    step.event(
        EventLevel::Success,
        "STEP_DONE",
        match found {
            0 => "No new replies".to_string(),
            1 => "1 new reply".to_string(),
            n => format!("{n} new replies"),
        },
    );
    Ok(found)
}

/// An interview invite with an exact date and time becomes an interview on
/// the application (so the calendar, the reminders and interview prep see
/// it), unless one is already recorded within three hours of it.
pub fn interview_from_reply(
    application: &Application,
    reply: &EmailReply,
) -> Option<InterviewInput> {
    if reply.kind != "INTERVIEW" {
        return None;
    }
    let at = reply.interview_at?;
    if at < now() - Duration::hours(12) {
        return None;
    }
    let close = application.interviews.iter().any(|i| {
        i.scheduled_at
            .is_some_and(|t| (t - at).num_minutes().abs() <= 180)
    });
    if close {
        return None;
    }
    let mode = reply.interview_mode.trim().to_uppercase();
    Some(InterviewInput {
        scheduled_at: Some(at),
        mode: if INTERVIEW_MODES.contains(&mode.as_str()) {
            mode
        } else {
            String::new()
        },
        round: reply.interview_round.trim().chars().take(80).collect(),
        contact: reply.from.trim().to_string(),
        notes: format!("From the email \"{}\"", reply.subject.trim()),
    })
}

/// An `INCOMPLETE` reply to an application counted as sent moves it back to
/// manual action, with the employer's words as the reason, so it isn't left
/// looking submitted. Returns whether it moved.
pub fn reopen_if_incomplete(application: &mut Application, reply: &EmailReply) -> CoreResult<bool> {
    if reply.kind != "INCOMPLETE" || application.status != ApplicationStatus::Applied {
        return Ok(false);
    }
    application.transition(
        ApplicationStatus::ManualActionRequired,
        "employer says the application is incomplete",
    )?;
    application.manual_completed = false;
    application.failure_reason = Some(if reply.summary.trim().is_empty() {
        format!(
            "The employer says this application isn't complete: {}",
            reply.subject
        )
    } else {
        format!(
            "The employer says this application isn't complete. {}",
            reply.summary.trim()
        )
    });
    Ok(true)
}

/// A failed check (Chrome not connected yet, Gmail signed out) is retried
/// this soon, once, instead of waiting for the next regular check.
pub const RETRY_AFTER_FAILURE: Duration = Duration::minutes(15);

/// Inbox checks, newest first.
fn recent_checks(app: &AppContext) -> CoreResult<Vec<AgentRun>> {
    let mut runs = app
        .store
        .find::<AgentRun>(|r| r.kind == RunKind::InboxCheck)?;
    runs.sort_by_key(|r| std::cmp::Reverse(r.started_at));
    Ok(runs)
}

/// When the next check is due: the regular interval after a success; soon
/// after a first failure; back to the regular interval if the retry failed
/// too (e.g. Chrome closed for the evening), so it doesn't keep trying.
pub fn next_check_due(runs: &[AgentRun], every: Duration) -> Option<chrono::DateTime<chrono::Utc>> {
    let last = runs.first()?;
    let failed = |r: &AgentRun| r.state == AgentState::Failed;
    let retry = failed(last) && !runs.get(1).is_some_and(failed);
    Some(last.started_at + if retry { RETRY_AFTER_FAILURE } else { every })
}

/// Check the inbox when it's due: enabled, something to watch, the agent
/// idle, [`next_check_due`] reached, and the paired Chrome profile open.
pub async fn inbox_tick(app: &Arc<AppContext>) -> CoreResult<Option<AgentRun>> {
    let hours = app.settings().await.inbox_check_hours;
    if hours == 0 || app.agent.is_busy().await || !app.browser_ready_for_automatic_work().await {
        return Ok(None);
    }
    if tracked_applications(app)?.is_empty() {
        return Ok(None);
    }
    let runs = recent_checks(app)?;
    if next_check_due(&runs, Duration::hours(i64::from(hours))).is_some_and(|due| now() < due) {
        return Ok(None);
    }
    start_inbox_check(app.clone()).await.map(Some)
}

/// Checks when an inbox check is due, every few minutes, for the life of
/// the app. The host spawns this on its runtime.
pub async fn run_inbox_checks(app: Arc<AppContext>) {
    // Not the moment the app starts: Chrome and its Claude extension need a
    // few minutes to connect, and a check before that fails every time.
    let every = std::time::Duration::from_secs(5 * 60);
    let mut interval = tokio::time::interval_at(tokio::time::Instant::now() + every, every);
    loop {
        interval.tick().await;
        if let Err(e) = inbox_tick(&app).await {
            tracing::warn!(error = %e, "inbox check scheduling failed");
        }
    }
}
