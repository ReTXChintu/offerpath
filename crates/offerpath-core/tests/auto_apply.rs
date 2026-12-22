//! Auto-apply (user decision, 2026-12-18): with `AUTO_ABOVE_SCORE` a hunt
//! approves browser applications at or above the score threshold itself, up
//! to a daily cap; everything else still waits for the user. And an
//! employer's "your application is incomplete" email reopens an application
//! that was counted as sent.

use std::sync::Arc;
use std::time::Duration;

use offerpath_core::agent::inbox;
use offerpath_core::agent::orchestrator::{self, JobHuntOptions, AUTO_APPROVED_REASON};
use offerpath_core::domain::*;
use offerpath_core::settings::{ApprovalMode, AutoApplySettings};
use offerpath_core::AppContext;

async fn wait_idle(ctx: &Arc<AppContext>) {
    for _ in 0..6000 {
        let s = ctx.agent.status().await;
        if !s.state.is_running()
            && !s.paused
            && offerpath_core::agent::queue::list(ctx).unwrap().is_empty()
        {
            return;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    panic!("agent did not become idle");
}

async fn mock_ctx() -> (Arc<AppContext>, tempfile::TempDir) {
    let dir = tempfile::tempdir().unwrap();
    let ctx = AppContext::init_mock(dir.path().join("data"))
        .await
        .unwrap();
    let fixture = offerpath_core::claude::MockClaudeRunner::fixture_candidate();
    let mut profile: CandidateProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
    profile.user_id = LOCAL_USER_ID.into();
    ctx.save_profile(profile).unwrap();
    for e in fixture["experiences"].as_array().unwrap() {
        let mut e: Experience = serde_json::from_value(e.clone()).unwrap();
        e.user_id = LOCAL_USER_ID.into();
        ctx.save_experience(e).unwrap();
    }
    (ctx, dir)
}

async fn hunt(ctx: &Arc<AppContext>) {
    orchestrator::start_job_hunt(
        ctx.clone(),
        JobHuntOptions {
            discover_only: false,
            sources: vec!["LinkedIn".into()],
            ..Default::default()
        },
    )
    .await
    .unwrap();
    wait_idle(ctx).await;
}

async fn set_mode(ctx: &Arc<AppContext>, mode: ApprovalMode, min_score: u8, daily_cap: u32) {
    let mut settings = ctx.settings().await;
    settings.approval_mode = mode;
    settings.auto_apply = AutoApplySettings {
        min_score,
        daily_cap,
    };
    ctx.save_settings(settings).await.unwrap();
}

fn auto_approved(a: &Application) -> bool {
    a.status_history.iter().any(|h| {
        h.status == ApplicationStatus::Approved && h.reason.starts_with(AUTO_APPROVED_REASON)
    })
}

/// Prepared applications with the match score and whether the job applies
/// by email.
fn prepared(ctx: &AppContext) -> Vec<(Application, u8, bool)> {
    ctx.list_applications()
        .unwrap()
        .into_iter()
        .filter(|i| i.application.resume_id.is_some())
        .map(|i| {
            let job: Job = ctx.store.require(&i.application.job_id).unwrap();
            let score = job
                .analysis_id
                .as_deref()
                .and_then(|id| ctx.store.get::<JobAnalysis>(id).unwrap())
                .map(|a| a.match_score)
                .unwrap_or(0);
            (i.application, score, job.apply_email.is_some())
        })
        .collect()
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn review_required_leaves_every_application_for_the_user() {
    let (ctx, _dir) = mock_ctx().await;
    hunt(&ctx).await;
    let apps = prepared(&ctx);
    assert!(!apps.is_empty(), "the mock hunt prepares applications");
    for (a, _, _) in &apps {
        assert_eq!(a.status, ApplicationStatus::ReadyForReview);
        assert!(a.approved_at.is_none());
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn auto_mode_approves_only_browser_applications_at_or_above_the_score() {
    let (ctx, _dir) = mock_ctx().await;
    // The floor, so the mock's matches qualify; the test checks the rule
    // against each application's own score either way.
    set_mode(&ctx, ApprovalMode::AutoAboveScore, 60, 50).await;
    hunt(&ctx).await;
    let apps = prepared(&ctx);
    assert!(!apps.is_empty());
    let mut approved = 0;
    for (a, score, by_email) in &apps {
        let should = *score >= 60 && !by_email;
        assert_eq!(
            auto_approved(a),
            should,
            "application {} (score {score}, by email {by_email}) in {}",
            a.id,
            a.status.as_str()
        );
        if should {
            approved += 1;
            let entry = a
                .status_history
                .iter()
                .find(|h| h.status == ApplicationStatus::Approved)
                .unwrap();
            assert_eq!(entry.reason, format!("auto-approved (match {score} ≥ 60)"));
        } else {
            assert_eq!(a.status, ApplicationStatus::ReadyForReview);
        }
    }
    assert!(
        approved > 0,
        "at least one mock match is a browser application"
    );
    assert_eq!(
        orchestrator::auto_approved_today(&ctx).unwrap(),
        approved as u32
    );
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_daily_cap_leaves_the_rest_for_the_user() {
    let (ctx, _dir) = mock_ctx().await;
    set_mode(&ctx, ApprovalMode::AutoAboveScore, 60, 1).await;
    hunt(&ctx).await;
    let apps = prepared(&ctx);
    let eligible = apps.iter().filter(|(_, s, e)| *s >= 60 && !e).count();
    assert!(
        eligible > 1,
        "the mock needs two eligible matches for this test"
    );
    assert_eq!(apps.iter().filter(|(a, _, _)| auto_approved(a)).count(), 1);
    assert_eq!(
        apps.iter()
            .filter(|(a, _, _)| a.status == ApplicationStatus::ReadyForReview)
            .count(),
        apps.len() - 1
    );
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn auto_apply_limits_cannot_be_set_below_their_floors() {
    let (ctx, _dir) = mock_ctx().await;
    set_mode(&ctx, ApprovalMode::AutoAboveScore, 10, 0).await;
    let s = ctx.settings().await;
    assert_eq!(s.approval_mode, ApprovalMode::AutoAboveScore);
    assert_eq!(s.auto_apply.min_score, AutoApplySettings::MIN_SCORE_FLOOR);
    assert_eq!(s.auto_apply.daily_cap, 1);
    set_mode(&ctx, ApprovalMode::AutoAboveScore, 200, 1000).await;
    let s = ctx.settings().await;
    assert_eq!(s.auto_apply.min_score, 100);
    assert_eq!(s.auto_apply.daily_cap, AutoApplySettings::MAX_DAILY_CAP);
}

fn reply(kind: &str) -> EmailReply {
    serde_json::from_value(serde_json::json!({
        "from": "Talent Acquisition <careers@example.com>",
        "subject": "Complete your application",
        "receivedAt": "Nov 1, 2026, 8:50 PM",
        "folder": "INBOX",
        "kind": kind,
        "summary": "Log in to the careers portal and finish the application by 5 Nov.",
    }))
    .unwrap()
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn an_incomplete_reply_reopens_an_application_counted_as_sent() {
    let (ctx, _dir) = mock_ctx().await;
    hunt(&ctx).await;
    let id = prepared(&ctx)[0].0.id.clone();
    orchestrator::approve_application(ctx.clone(), &id, false, None)
        .await
        .unwrap();
    let mut application: Application = ctx.store.require(&id).unwrap();
    application
        .transition(ApplicationStatus::Applied, "marked as applied by user")
        .unwrap();
    application.manual_completed = true;

    // Other kinds leave it alone.
    assert!(!inbox::reopen_if_incomplete(&mut application, &reply("ACKNOWLEDGEMENT")).unwrap());
    assert_eq!(application.status, ApplicationStatus::Applied);

    assert!(inbox::reopen_if_incomplete(&mut application, &reply("INCOMPLETE")).unwrap());
    assert_eq!(application.status, ApplicationStatus::ManualActionRequired);
    assert!(!application.manual_completed);
    assert!(application
        .failure_reason
        .as_deref()
        .unwrap()
        .contains("finish the application by 5 Nov"));
    // Finishing it by hand marks it applied again.
    assert!(application
        .status
        .can_transition_to(ApplicationStatus::Applied));

    // Not sent yet: nothing to reopen.
    let mut ready: Application = ctx.store.require(&prepared(&ctx)[1].0.id).unwrap();
    assert!(!inbox::reopen_if_incomplete(&mut ready, &reply("INCOMPLETE")).unwrap());
}

#[test]
fn an_interview_invite_with_a_time_becomes_an_interview_once() {
    let mut application = Application::new("u1", "j1", "https://example.com/job", "linkedin");
    let at = chrono::Utc::now() + chrono::Duration::days(2);
    let invite = |value: serde_json::Value| -> EmailReply {
        let mut base = serde_json::json!({
            "from": "Aarushi <aarushi@example.com>",
            "subject": "Technical R1 Interview",
            "receivedAt": "Dec 22, 2026, 9:00 AM",
            "folder": "INBOX",
            "kind": "INTERVIEW",
            "summary": "Technical round on Google Meet.",
        });
        base.as_object_mut()
            .unwrap()
            .extend(value.as_object().unwrap().clone());
        serde_json::from_value(base).unwrap()
    };
    let reply = invite(serde_json::json!({
        "interviewAt": at.with_timezone(&chrono::FixedOffset::east_opt(19_800).unwrap()).to_rfc3339(),
        "interviewMode": "video",
        "interviewRound": "Technical R1",
        "jobDescription": "Build APIs in Node.js.",
    }));
    assert_eq!(reply.job_description, "Build APIs in Node.js.");

    let input = inbox::interview_from_reply(&application, &reply).unwrap();
    assert_eq!(input.scheduled_at.unwrap().timestamp(), at.timestamp());
    assert_eq!(input.mode, "VIDEO");
    assert_eq!(input.round, "Technical R1");
    assert!(input.contact.contains("aarushi@example.com"));

    // Already recorded (by hand, at nearly the same time): nothing new.
    application.interviews.push(Interview {
        id: "i1".into(),
        scheduled_at: Some(at + chrono::Duration::minutes(30)),
        mode: String::new(),
        round: String::new(),
        contact: String::new(),
        notes: String::new(),
        recorded_at: chrono::Utc::now(),
    });
    assert!(inbox::interview_from_reply(&application, &reply).is_none());

    // No exact time, a bad time, or not an invite: nothing.
    let empty = Application::new("u1", "j1", "https://example.com/job", "linkedin");
    assert!(inbox::interview_from_reply(&empty, &invite(serde_json::json!({}))).is_none());
    let bad = invite(serde_json::json!({ "interviewAt": "Thursday 10:30" }));
    assert!(bad.interview_at.is_none());
    assert!(inbox::interview_from_reply(&empty, &bad).is_none());
    let mut ack = reply.clone();
    ack.kind = "ACKNOWLEDGEMENT".into();
    assert!(inbox::interview_from_reply(&empty, &ack).is_none());
}
