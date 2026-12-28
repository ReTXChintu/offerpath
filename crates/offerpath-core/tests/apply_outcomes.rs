//! What an application run's result does without the user: a closed posting
//! closes itself, a second copy of one job's form closes itself, and a
//! profile left with a tailored resume is put up for its next update.

use std::sync::Arc;
use std::time::Duration;

use offerpath_core::agent::orchestrator::{self, JobHuntOptions};
use offerpath_core::domain::*;
use offerpath_core::AppContext;

async fn wait_idle(ctx: &Arc<AppContext>) {
    for _ in 0..6000 {
        let s = ctx.agent.status().await;
        if !s.state.is_running() && !s.paused {
            return;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    panic!("agent did not become idle");
}

/// A mock hunt on LinkedIn; returns the applications ready for review.
async fn prepared() -> (Arc<AppContext>, tempfile::TempDir, Vec<Application>) {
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
    wait_idle(&ctx).await;
    let ready: Vec<Application> = ctx
        .list_applications()
        .unwrap()
        .into_iter()
        .map(|i| i.application)
        .filter(|a| a.status == ApplicationStatus::ReadyForReview)
        .collect();
    assert!(!ready.is_empty(), "the mock hunt prepares applications");
    (ctx, dir, ready)
}

async fn apply(ctx: &Arc<AppContext>, id: &str, simulate: &str) -> Application {
    orchestrator::approve_application(ctx.clone(), id, false, None)
        .await
        .unwrap();
    orchestrator::apply_application(ctx.clone(), id, false, Some(simulate.into()))
        .await
        .unwrap();
    wait_idle(ctx).await;
    ctx.store.require(id).unwrap()
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_closed_posting_closes_itself_instead_of_waiting_for_the_user() {
    let (ctx, _dir, ready) = prepared().await;
    let a = apply(&ctx, &ready[0].id, "POSTING_CLOSED").await;
    assert_eq!(a.status, ApplicationStatus::Withdrawn);
    assert!(a.failure_reason.unwrap().contains("no longer accepting"));
    let job: Job = ctx.store.require(&a.job_id).unwrap();
    assert_eq!(job.status, JobStatus::Withdrawn);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_same_form_reached_twice_leaves_one_application_for_the_user() {
    let (ctx, _dir, ready) = prepared().await;
    assert!(ready.len() >= 2, "two applications to compare");
    // Two listings of one company's job, e.g. from Naukri and Instahyre.
    let first_job: Job = ctx.store.require(&ready[0].job_id).unwrap();
    let mut second: Job = ctx.store.require(&ready[1].job_id).unwrap();
    second.company = format!(" {} ", first_job.company.to_uppercase());
    second.title = format!("{} (Remote)", first_job.title);
    ctx.store.put(&second).unwrap();

    let form = "https://acme.keka.com/careers/applyjob/146550";
    let first = apply(
        &ctx,
        &ready[0].id,
        &format!("MANUAL_ACTION_REQUIRED url={form}?utm_source=naukri"),
    )
    .await;
    assert_eq!(first.status, ApplicationStatus::ManualActionRequired);
    let copy = apply(
        &ctx,
        &ready[1].id,
        &format!("MANUAL_ACTION_REQUIRED url={form}/?utm_source=instahyre"),
    )
    .await;
    assert_eq!(copy.status, ApplicationStatus::Withdrawn);
    assert!(copy.notes.contains("Same application form"));
    let first: Application = ctx.store.require(&first.id).unwrap();
    assert_eq!(
        first.status,
        ApplicationStatus::ManualActionRequired,
        "the first stays"
    );
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_different_company_on_the_same_site_is_not_a_copy() {
    let (ctx, _dir, ready) = prepared().await;
    assert!(ready.len() >= 2);
    let mut second: Job = ctx.store.require(&ready[1].job_id).unwrap();
    second.company = "Some Other Company".into();
    ctx.store.put(&second).unwrap();
    let form = "https://jobs.lever.co/acme/123/apply";
    apply(
        &ctx,
        &ready[0].id,
        &format!("MANUAL_ACTION_REQUIRED url={form}"),
    )
    .await;
    let other = apply(
        &ctx,
        &ready[1].id,
        &format!("MANUAL_ACTION_REQUIRED url={form}"),
    )
    .await;
    assert_eq!(other.status, ApplicationStatus::ManualActionRequired);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_profile_left_with_the_tailored_resume_is_updated_next() {
    let (ctx, _dir, ready) = prepared().await;
    let mut site = PlatformProfile::new(LOCAL_USER_ID, "LinkedIn");
    site.status = PlatformSyncStatus::Synced;
    site.synced_hash = Some("current".into());
    ctx.store.put(&site).unwrap();

    let a = apply(&ctx, &ready[0].id, "SUBMITTED_RESUME_NOT_RESTORED").await;
    assert_eq!(a.status, ApplicationStatus::Applied, "it was still sent");
    assert!(a.notes.contains("master resume back"));
    let site: PlatformProfile = ctx.store.require("linkedin").unwrap();
    assert_ne!(
        site.synced_hash.as_deref(),
        Some("current"),
        "the site is behind now"
    );
}

/// Gives both prepared applications' jobs one company and these titles.
fn same_company(ctx: &Arc<AppContext>, ready: &[Application], titles: [&str; 2]) {
    let company: String = ctx.store.require::<Job>(&ready[0].job_id).unwrap().company;
    for (app, title) in ready.iter().zip(titles) {
        let mut job: Job = ctx.store.require(&app.job_id).unwrap();
        job.company = company.clone();
        job.title = title.into();
        ctx.store.put(&job).unwrap();
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn two_jobs_behind_one_sign_in_page_are_not_copies() {
    let (ctx, _dir, ready) = prepared().await;
    assert!(ready.len() >= 2);
    same_company(
        &ctx,
        &ready,
        [
            "Full Stack Engineer",
            "Lead Associate | Full Stack Developer",
        ],
    );
    // Deloitte: every job's Apply now ends on the same SuccessFactors sign-in.
    let sign_in = "https://career44.sapsf.com/careers?company=deloittesh";
    apply(
        &ctx,
        &ready[0].id,
        &format!("MANUAL_ACTION_REQUIRED url={sign_in}"),
    )
    .await;
    let other = apply(
        &ctx,
        &ready[1].id,
        &format!("MANUAL_ACTION_REQUIRED url={sign_in}"),
    )
    .await;
    assert_eq!(other.status, ApplicationStatus::ManualActionRequired);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_job_named_in_the_query_keeps_two_forms_apart() {
    let (ctx, _dir, ready) = prepared().await;
    assert!(ready.len() >= 2);
    same_company(&ctx, &ready, ["Software Engineer", "Software Engineer"]);
    // Greenhouse: one board path, the job in `gh_jid`.
    let board = "https://job-boards.greenhouse.io/acme/jobs";
    apply(
        &ctx,
        &ready[0].id,
        &format!("MANUAL_ACTION_REQUIRED url={board}?gh_jid=1&utm_source=x"),
    )
    .await;
    let other = apply(
        &ctx,
        &ready[1].id,
        &format!("MANUAL_ACTION_REQUIRED url={board}?gh_jid=2"),
    )
    .await;
    assert_eq!(other.status, ApplicationStatus::ManualActionRequired);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_sent_application_keeps_a_receipt_screenshot_of_the_confirmation() {
    let (ctx, _dir, ready) = prepared().await;
    let a = apply(&ctx, &ready[0].id, "SUBMITTED").await;
    assert_eq!(a.status, ApplicationStatus::Applied);
    assert!(a.evidence.as_deref().is_some_and(|e| !e.is_empty()));
    let shot = a.evidence_screenshot.expect("a receipt screenshot");
    let path = std::path::Path::new(&shot);
    assert!(path.starts_with(ctx.paths.receipts_dir()));
    let bytes = std::fs::read(path).unwrap();
    assert!(
        bytes.starts_with(b"\x89PNG"),
        "the picture Claude in Chrome took"
    );
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_run_that_stops_has_no_receipt() {
    let (ctx, _dir, ready) = prepared().await;
    let a = apply(&ctx, &ready[0].id, "MANUAL_ACTION_REQUIRED").await;
    assert_eq!(a.status, ApplicationStatus::ManualActionRequired);
    assert!(a.evidence_screenshot.is_none());
}
