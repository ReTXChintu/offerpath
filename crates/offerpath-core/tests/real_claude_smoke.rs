//! Opt-in smoke tests against the real Claude CLI. They are `#[ignore]` so
//! `cargo test` never spends the user's Claude quota; run explicitly with
//!
//!   cargo test -p offerpath-core --test real_claude_smoke -- --ignored --nocapture
//!
//! `OFFERPATH_REAL_CHROME=1` additionally runs a read-only LinkedIn discovery
//! (max 3 jobs) through Claude in Chrome. Nothing is ever applied to.

use std::sync::Arc;
use std::time::Duration;

use offerpath_core::agent::orchestrator;
use offerpath_core::domain::*;
use offerpath_core::logging::LogBuffer;
use offerpath_core::paths::AppPaths;
use offerpath_core::AppContext;

async fn real_context() -> (Arc<AppContext>, tempfile::TempDir) {
    let dir = match std::env::var("OFFERPATH_SMOKE_DIR") {
        Ok(d) => tempfile::Builder::new()
            .prefix("smoke-")
            .tempdir_in(d)
            .unwrap(),
        Err(_) => tempfile::tempdir().unwrap(),
    };
    std::env::set_var("MOCK_MODE", "false");
    // Never the device token in this computer's keychain: with it, the
    // fixture candidate would sync into the developer's real account.
    std::env::set_var("OFFERPATH_MEMORY_SECRETS", "1");
    let paths = AppPaths::at(dir.path().join("data")).unwrap();
    eprintln!("smoke data dir: {}", paths.root.display());
    let ctx = AppContext::init(paths, LogBuffer::new(200, None))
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
    for p in fixture["projects"].as_array().unwrap() {
        let mut p: Project = serde_json::from_value(p.clone()).unwrap();
        p.user_id = LOCAL_USER_ID.into();
        ctx.save_project(p).unwrap();
    }
    let mut settings = ctx.settings().await;
    settings.mock_mode = false;
    settings.max_jobs_per_source = 3;
    settings.claude.model = Some("sonnet".into());
    settings.claude.max_budget_usd_per_call = 2.0;
    let source = std::env::var("OFFERPATH_SMOKE_SOURCE").unwrap_or_else(|_| "LinkedIn".into());
    settings.job_sources = vec![offerpath_core::settings::JobSourceConfig {
        platform: source,
        enabled: true,
    }];
    ctx.save_settings(settings).await.unwrap();
    if std::env::var("OFFERPATH_SMOKE_DIR").is_ok() {
        // Keep the directory for inspection; `TempDir` would delete it on drop.
        let path = dir.path().to_path_buf();
        std::mem::forget(dir);
        return (
            ctx,
            tempfile::Builder::new()
                .prefix("keep-")
                .tempdir_in(path)
                .unwrap(),
        );
    }
    (ctx, dir)
}

async fn wait_idle(ctx: &Arc<AppContext>, max: Duration) -> AgentStatus {
    let start = std::time::Instant::now();
    loop {
        let s = ctx.agent.status().await;
        if !s.state.is_running() {
            return s;
        }
        assert!(start.elapsed() < max, "agent did not finish in time");
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore]
async fn real_claude_analyzes_a_fixture_job_without_tools() {
    let (ctx, _dir) = real_context().await;
    let status = ctx.claude_status().await;
    assert!(
        status.installed && status.authenticated,
        "claude must be installed and signed in: {status:?}"
    );

    let fixtures: serde_json::Value =
        serde_json::from_str(include_str!("../../../agent/fixtures/discovered-jobs.json")).unwrap();
    let d: DiscoveredJob = serde_json::from_value(fixtures["LinkedIn"][0].clone()).unwrap();
    let mut job = Job::new(LOCAL_USER_ID, "LinkedIn", &d.url, &d.company, &d.title);
    job.description = d.description;
    job.requirements = d.requirements;
    job.skills = d.skills;
    job.location = d.location;
    ctx.store.put(&job).unwrap();

    let mut events = ctx.agent.bus.subscribe_events();
    orchestrator::analyze_job(ctx.clone(), job.id.clone())
        .await
        .unwrap();
    let status = wait_idle(&ctx, Duration::from_secs(300)).await;
    assert_eq!(
        status.state,
        AgentState::Completed,
        "error: {:?}",
        status.error
    );
    let detail = ctx.job_detail(&job.id).unwrap();
    let analysis = detail.analysis.expect("analysis stored");
    println!(
        "REAL ANALYSIS: score={} relevant={} matched={:?} missing={:?}\n{}",
        analysis.match_score,
        analysis.relevant,
        analysis.matched_skills,
        analysis.missing_skills,
        analysis.summary
    );
    assert!(
        analysis.relevant,
        "fixture full-stack job should be relevant for the fixture candidate"
    );
    assert!(analysis.match_score >= 60);
    assert!(status.stats.claude_cost_usd > 0.0);
    let mut n = 0;
    while events.try_recv().is_ok() {
        n += 1;
    }
    assert!(n > 0);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore]
async fn real_claude_generates_and_validates_a_resume() {
    let (ctx, _dir) = real_context().await;
    let fixtures: serde_json::Value =
        serde_json::from_str(include_str!("../../../agent/fixtures/discovered-jobs.json")).unwrap();
    let d: DiscoveredJob = serde_json::from_value(fixtures["LinkedIn"][0].clone()).unwrap();
    let mut job = Job::new(LOCAL_USER_ID, "LinkedIn", &d.url, &d.company, &d.title);
    job.description = d.description;
    job.requirements = d.requirements;
    job.skills = d.skills;
    ctx.store.put(&job).unwrap();
    orchestrator::generate_resume(ctx.clone(), job.id.clone())
        .await
        .unwrap();
    let status = wait_idle(&ctx, Duration::from_secs(900)).await;
    assert_eq!(
        status.state,
        AgentState::Completed,
        "error: {:?}",
        status.error
    );
    let detail = ctx.job_detail(&job.id).unwrap();
    let resume = detail.resume.expect("resume");
    let v = resume.validation.clone().expect("validation");
    println!(
        "REAL RESUME: {:?} coverage={} unsupported={:?} pdf={:?}",
        v.status, v.keyword_coverage, v.unsupported_claims, resume.pdf_path
    );
    assert!(std::path::Path::new(resume.pdf_path.as_ref().unwrap()).is_file());
    assert_eq!(
        detail.application.unwrap().status,
        ApplicationStatus::ReadyForReview
    );
    let content = resume.content.unwrap();
    // Truthfulness: every listed skill must exist in the fixture candidate data.
    let truth = ctx.candidate_truth().await.unwrap();
    let mut known: Vec<String> = truth.profile.skills.all();
    for e in &truth.experiences {
        known.extend(e.technologies.clone());
    }
    for p in &truth.projects {
        known.extend(p.technologies.clone());
    }
    let known: Vec<String> = known.iter().map(|s| s.to_lowercase()).collect();
    for section in &content.skills {
        for item in &section.items {
            assert!(
                known
                    .iter()
                    .any(|k| k == &item.to_lowercase() || item.to_lowercase().contains(k)),
                "resume lists a skill not in the candidate data: {item}"
            );
        }
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore]
async fn real_chrome_discovery_is_read_only() {
    if std::env::var("OFFERPATH_REAL_CHROME").is_err() {
        eprintln!("skipped: set OFFERPATH_REAL_CHROME=1 to run discovery through Claude in Chrome");
        return;
    }
    let (ctx, _dir) = real_context().await;
    let mut events = ctx.agent.bus.subscribe_events();
    orchestrator::start_job_hunt(
        ctx.clone(),
        orchestrator::JobHuntOptions {
            discover_only: true,
            sources: vec![],
            ..Default::default()
        },
    )
    .await
    .unwrap();
    let status = wait_idle(&ctx, Duration::from_secs(1200)).await;
    while let Ok(ev) = events.try_recv() {
        println!("EVENT [{:?}] {}: {}", ev.level, ev.kind, ev.message);
    }
    println!(
        "REAL DISCOVERY: state={:?} stats={:?} error={:?}",
        status.state, status.stats, status.error
    );
    let jobs = ctx.list_jobs().unwrap();
    for j in &jobs {
        println!(
            "  - {} @ {} [{}] {} → {}",
            j.job.title,
            j.job.company,
            j.job.location,
            j.job.url,
            j.analysis
                .as_ref()
                .map(|a| format!("{}%", a.match_score))
                .unwrap_or_default()
        );
    }
    assert_eq!(
        status.state,
        AgentState::Completed,
        "error: {:?}",
        status.error
    );
    assert!(
        ctx.list_applications().unwrap().is_empty(),
        "discovery must never create applications"
    );
}

/// Postings whose right reading is plain from their text, judged by the real
/// CLI, then a resume for the one that sponsors a visa.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore]
async fn real_claude_reads_who_a_job_abroad_accepts() {
    use offerpath_core::agent::steps::{self, StepCtx};
    use offerpath_core::targeting::{JobGroup, Sponsorship, TargetDecision};

    let (ctx, _dir) = real_context().await;
    let mut settings = ctx.settings().await;
    settings.targeting.enabled = true;
    settings.resume.generate_pdf = false;
    settings.resume.generate_docx = false;
    ctx.save_settings(settings).await.unwrap();
    const ROLE: &str = "We are looking for a Full Stack Developer with 3+ years of React, Node.js, TypeScript and MongoDB. You will build and own web features end to end with a small product team.";
    let cases = [
        ("Remote (Anywhere in the World)", "Our team works remotely. This position is open to candidates based in the United States or Canada. Salary $130,000 - $160,000 plus 401(k).", JobGroup::RemoteAbroad, Sponsorship::Unstated, TargetDecision::Drop),
        ("Remote (Anywhere in the World)", "We are a US company hiring worldwide: work from any country, with a few hours of overlap with New York. We pay contractors through Deel.", JobGroup::RemoteAbroad, Sponsorship::Unstated, TargetDecision::Go),
        ("Remote (Anywhere in the World)", "Join our San Francisco startup. This role is fully remote.", JobGroup::RemoteAbroad, Sponsorship::Unstated, TargetDecision::Review),
        ("Berlin, Germany", "Hybrid in our Berlin office. We sponsor EU Blue Cards and help you relocate from anywhere in the world. Salary: EUR 62,000 - 75,000 per year.", JobGroup::Relocation, Sponsorship::Offered, TargetDecision::Go),
        ("Berlin, Germany", "On-site in Berlin. We offer visa sponsorship. Salary: EUR 38,000 - 42,000 per year.", JobGroup::Relocation, Sponsorship::Offered, TargetDecision::Drop),
        ("London, UK", "Hybrid, three days in London. Unfortunately we are unable to offer visa sponsorship; you must have the right to work in the UK.", JobGroup::Relocation, Sponsorship::NotOffered, TargetDecision::Drop),
        ("Amsterdam, Netherlands", "Work from our Amsterdam office with an international team. English is our working language.", JobGroup::Relocation, Sponsorship::Unstated, TargetDecision::Hold),
        ("Pune, India", "Our London-based company is growing its engineering centre in Pune. Hybrid, two days a week.", JobGroup::Home, Sponsorship::Unstated, TargetDecision::Go),
    ];
    let jobs: Vec<Job> = cases
        .iter()
        .enumerate()
        .map(|(i, (location, text, ..))| {
            let mut j = Job::new(
                LOCAL_USER_ID,
                "Wellfound",
                &format!("https://example.com/{i}"),
                &format!("Zqexample{i} Labs"),
                "Full Stack Developer",
            );
            j.location = location.to_string();
            j.description = format!("{ROLE}\n{text}");
            j
        })
        .collect();
    let truth = ctx.candidate_truth().await.unwrap();
    let step = StepCtx::new(ctx.clone(), "smoke", Default::default());
    let mut analyses = Vec::new();
    for batch in jobs.chunks(steps::ANALYSIS_BATCH) {
        analyses.extend(steps::analyze_jobs(&step, &truth, batch).await.unwrap());
    }
    let mut wrong = Vec::new();
    for (i, (location, _, group, sponsorship, decision)) in cases.iter().enumerate() {
        let a = analyses.iter().find(|a| a.job_id == jobs[i].id).unwrap();
        let t = a.target.as_ref().unwrap();
        println!("{i} {location}: score {} {t:?}", a.match_score);
        if (t.group, t.sponsorship, t.decision) != (Some(*group), *sponsorship, *decision) {
            wrong.push(i);
        }
    }
    assert!(wrong.is_empty(), "misread: {wrong:?}");

    let generated = steps::generate_resume(
        &step,
        &truth,
        &jobs[3],
        analyses.iter().find(|a| a.job_id == jobs[3].id),
    )
    .await
    .unwrap();
    let resume = generated.resume.content.unwrap();
    let letter = generated.cover_letter.map(|c| c.text).unwrap_or_default();
    println!(
        "CONTACT: {}\nSUMMARY: {}\nLETTER: {letter}\nVALIDATION: {:?}",
        resume.contact.location, resume.summary, generated.resume.validation
    );
    assert!(resume.contact.location.contains("Germany"));
    assert!(resume.summary.to_lowercase().contains("sponsor"));
}

/// A real search for work abroad on `OFFERPATH_SMOKE_SOURCE`: found, read and
/// placed, nothing prepared or applied to. Every source but We Work Remotely
/// needs Chrome (`OFFERPATH_REAL_CHROME=1`).
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore]
async fn real_search_for_work_abroad() {
    let source = std::env::var("OFFERPATH_SMOKE_SOURCE")
        .unwrap_or_else(|_| offerpath_core::wwr::SOURCE.to_string());
    if source != offerpath_core::wwr::SOURCE && std::env::var("OFFERPATH_REAL_CHROME").is_err() {
        eprintln!("skipped: {source} needs OFFERPATH_REAL_CHROME=1");
        return;
    }
    let (ctx, _dir) = real_context().await;
    let mut settings = ctx.settings().await;
    settings.targeting.enabled = true;
    settings.recency_days = 15;
    settings.max_jobs_per_source = 6;
    ctx.save_settings(settings).await.unwrap();
    let run = orchestrator::start_job_hunt(
        ctx.clone(),
        orchestrator::JobHuntOptions {
            discover_only: true,
            sources: vec![source],
            ..Default::default()
        },
    )
    .await
    .unwrap();
    wait_idle(&ctx, Duration::from_secs(1500)).await;
    for e in ctx.run_events(&run.id, 300).unwrap() {
        if !matches!(e.level, EventLevel::Info) {
            println!("[{:?}] {}", e.level, e.message);
        }
    }
    for job in ctx.store.list::<Job>().unwrap() {
        let a = job
            .analysis_id
            .as_deref()
            .and_then(|id| ctx.store.get::<JobAnalysis>(id).unwrap());
        println!(
            "\n{} | {} | {}\n  {}",
            job.company, job.title, job.location, job.url
        );
        if let Some(a) = a {
            println!(
                "  score {} relevant {} {:?}",
                a.match_score, a.relevant, a.target
            );
        }
    }
    assert!(ctx.store.list::<Application>().unwrap().is_empty());
}
