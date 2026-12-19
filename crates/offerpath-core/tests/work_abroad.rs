//! Looking for work abroad (user decision, 2026-12-19): each job gets a
//! group and a verdict, only clearly open ones are auto-approved, and
//! answers about visas and pay stay in the country they are true in.

use std::sync::Arc;
use std::time::Duration;

use offerpath_core::agent::orchestrator::{self, AutoApproval, JobHuntOptions};
use offerpath_core::domain::*;
use offerpath_core::settings::ApprovalMode;
use offerpath_core::targeting::{JobGroup, JobTarget, Sponsorship, TargetDecision};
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

async fn abroad_ctx() -> (Arc<AppContext>, tempfile::TempDir) {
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
    for (q, a) in [
        ("Do you require visa sponsorship?", "No"),
        ("What is your expected salary?", "1400000"),
        ("How many years of React experience?", "3"),
    ] {
        ctx.save_answer(AnswerRecord::new(LOCAL_USER_ID, q, a, "application"))
            .unwrap();
    }
    let mut settings = ctx.settings().await;
    settings.targeting.enabled = true;
    ctx.save_settings(settings).await.unwrap();
    (ctx, dir)
}

async fn hunt(ctx: &Arc<AppContext>, source: &str) {
    orchestrator::start_job_hunt(
        ctx.clone(),
        JobHuntOptions {
            sources: vec![source.into()],
            ..Default::default()
        },
    )
    .await
    .unwrap();
    wait_idle(ctx).await;
}

fn target_of(ctx: &AppContext, job: &Job) -> Option<JobTarget> {
    ctx.store
        .get::<JobAnalysis>(job.analysis_id.as_deref()?)
        .unwrap()?
        .target
}

/// A job at `country` with an application waiting for review.
fn waiting(
    ctx: &AppContext,
    country: &str,
    group: JobGroup,
    decision: TargetDecision,
) -> (Job, Application) {
    let mut job = Job::new(
        LOCAL_USER_ID,
        "Wellfound",
        &format!("https://x/{country}/{decision:?}"),
        "Acme",
        "Backend Developer",
    );
    let mut analysis = JobAnalysis::from_result(
        &job,
        serde_json::from_value(serde_json::json!({ "relevant": true, "matchScore": 90 })).unwrap(),
        None,
    );
    analysis.target = Some(JobTarget {
        group: Some(group),
        country: country.into(),
        decision,
        reason: String::new(),
        sponsorship: Sponsorship::Unstated,
        sponsor_register: None,
        evidence: String::new(),
    });
    ctx.store.put(&analysis).unwrap();
    job.analysis_id = Some(analysis.id.clone());
    let mut app = Application::new(LOCAL_USER_ID, &job.id, &job.url, "Wellfound");
    app.transition(ApplicationStatus::Analyzed, "").unwrap();
    app.transition(ApplicationStatus::ReadyForReview, "")
        .unwrap();
    job.application_id = Some(app.id.clone());
    ctx.store.put(&job).unwrap();
    ctx.store.put(&app).unwrap();
    (job, app)
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_hunt_places_every_job_and_keeps_home_answers_home() {
    let (ctx, _dir) = abroad_ctx().await;
    hunt(&ctx, "LinkedIn").await;
    let jobs: Vec<Job> = ctx.store.list().unwrap();
    assert!(!jobs.is_empty());
    for job in &jobs {
        let t = target_of(&ctx, job).expect("every analysed job has a target");
        assert!(t.group.is_some(), "{} in {}", job.title, job.location);
    }
    let mut checked = 0;
    for item in ctx.list_applications().unwrap() {
        let job: Job = ctx.store.require(&item.application.job_id).unwrap();
        let Some(t) = target_of(&ctx, &job) else {
            continue;
        };
        let has = |q: &str| item.application.answers.iter().any(|a| a.question == q);
        let home = t.group == Some(JobGroup::Home);
        assert_eq!(has("Do you require visa sponsorship?"), home, "{t:?}");
        assert_eq!(has("What is your expected salary?"), home, "{t:?}");
        assert!(has("How many years of React experience?"));
        checked += 1;
    }
    assert!(checked > 0, "the mock hunt prepares applications");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn sites_are_skipped_when_their_kind_of_job_is_off() {
    let (ctx, _dir) = abroad_ctx().await;
    let mut settings = ctx.settings().await;
    settings.targeting.home = false;
    ctx.save_settings(settings).await.unwrap();
    hunt(&ctx, "Naukri").await;
    assert!(ctx.store.list::<Job>().unwrap().is_empty());
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn only_clearly_open_jobs_are_auto_approved() {
    let (ctx, _dir) = abroad_ctx().await;
    let mut settings = ctx.settings().await;
    settings.approval_mode = ApprovalMode::AutoAboveScore;
    ctx.save_settings(settings).await.unwrap();
    let (_, unclear) = waiting(
        &ctx,
        "Germany",
        JobGroup::Relocation,
        TargetDecision::Review,
    );
    let decision = orchestrator::auto_approve_if_allowed(&ctx, &unclear.id, 90)
        .await
        .unwrap();
    assert_eq!(decision, AutoApproval::EligibilityUnclear);
    let (_, open) = waiting(
        &ctx,
        "United States",
        JobGroup::RemoteAbroad,
        TargetDecision::Go,
    );
    let decision = orchestrator::auto_approve_if_allowed(&ctx, &open.id, 90)
        .await
        .unwrap();
    assert_eq!(decision, AutoApproval::Approved);
    wait_idle(&ctx).await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn an_answer_given_abroad_does_not_overwrite_the_home_one() {
    let (ctx, _dir) = abroad_ctx().await;
    let (_, mut app) = waiting(&ctx, "Germany", JobGroup::Relocation, TargetDecision::Go);
    for status in [
        ApplicationStatus::Approved,
        ApplicationStatus::Applying,
        ApplicationStatus::WaitingForUser,
    ] {
        app.transition(status, "").unwrap();
    }
    ctx.store.put(&app).unwrap();
    let answer = |q: &str, a: &str| ApplicationAnswer {
        question: q.into(),
        answer: a.into(),
        source: AnswerSource::User,
    };
    orchestrator::answer_questions(
        ctx.clone(),
        &app.id,
        vec![
            answer("Do you require visa sponsorship?", "Yes"),
            answer("How many years of React experience?", "4"),
        ],
        true,
    )
    .await
    .unwrap();
    wait_idle(&ctx).await;
    let mut saved: Vec<(String, String, String)> = ctx
        .list_answers()
        .unwrap()
        .into_iter()
        .map(|a| (a.category, a.question, a.answer))
        .filter(|(_, q, _)| !q.contains("salary"))
        .collect();
    saved.sort();
    let row = |c: &str, q: &str, a: &str| (c.to_string(), q.to_string(), a.to_string());
    assert_eq!(
        saved,
        [
            row("abroad:germany", "Do you require visa sponsorship?", "Yes"),
            row("application", "Do you require visa sponsorship?", "No"),
            row("application", "How many years of React experience?", "4"),
        ]
    );
}
