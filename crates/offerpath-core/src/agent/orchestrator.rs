//! Runs the job-hunt pipeline and individual application tasks as background
//! tokio tasks, driving the state machine and persisting after every step.

use std::sync::Arc;

use serde::{Deserialize, Serialize};
use serde_json::json;

use super::ranking;
use super::steps::{self, StepCtx};
use crate::context::AppContext;
use crate::dedup;
use crate::domain::*;
use crate::error::{CoreError, CoreResult};
use crate::targeting;
use crate::util::{new_id, now};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobHuntOptions {
    /// Stop after discovery + analysis (no resume generation).
    #[serde(default)]
    pub discover_only: bool,
    /// Skip searching: prepare applications for the best jobs already found
    /// and scored that have none yet.
    #[serde(default)]
    pub prepare_only: bool,
    /// Restrict to these sources (defaults to enabled sources in settings).
    #[serde(default)]
    pub sources: Vec<String>,
}

async fn persist_run(app: &AppContext, run: &mut AgentRun) {
    run.updated_at = now();
    if let Err(e) = app.store.put(run) {
        tracing::error!(error = %e, "failed to persist agent run");
    }
}

fn step_ctx(
    app: &Arc<AppContext>,
    run_id: &str,
    cancel: tokio_util::sync::CancellationToken,
) -> StepCtx {
    StepCtx::new(app.clone(), run_id, cancel)
}

/// Start a job hunt. Returns the run immediately; the pipeline continues in
/// the background and streams events.
pub async fn start_job_hunt(app: Arc<AppContext>, options: JobHuntOptions) -> CoreResult<AgentRun> {
    let settings = app.settings().await;
    let mut run = AgentRun::new(&app.user_id(), RunKind::JobHunt, app.is_mock().await);
    run.sources = if options.prepare_only {
        vec![]
    } else if options.sources.is_empty() {
        settings.enabled_sources()
    } else {
        options.sources.clone()
    };
    run.discover_only = options.discover_only;
    run.prepare_only = options.prepare_only;
    let cancel = app.agent.begin(&run).await?;
    persist_run(&app, &mut run).await;
    let run_id = run.id.clone();
    let app2 = app.clone();
    let task = tokio::spawn(async move {
        let step = step_ctx(&app2, &run_id, cancel);
        let outcome = run_job_hunt(&step, options.clone()).await;
        let mut run: AgentRun = app2
            .store
            .get(&run_id)
            .ok()
            .flatten()
            .unwrap_or_else(|| AgentRun::new(&app2.user_id(), RunKind::JobHunt, false));
        run.stats = app2.agent.stats_of(&run_id).await;
        run.finished_at = Some(now());
        notify_job_hunt(&app2, &options, &outcome, &run.stats);
        match outcome {
            Ok(final_state) => {
                run.state = final_state;
                app2.agent.finish(final_state, None, &run_id).await;
            }
            Err(CoreError::Cancelled) => {
                run.state = AgentState::Completed;
                run.current_activity = Some("Stopped by user".into());
                app2.agent.bus.emit(AgentEvent::new(
                    &run_id,
                    EventLevel::Warn,
                    "MESSAGE",
                    "Job hunt stopped by user",
                ));
                app2.agent
                    .finish(AgentState::Completed, None, &run_id)
                    .await;
            }
            Err(e) => {
                let msg = e.user_message();
                tracing::error!(error = %e, "job hunt failed");
                run.state = AgentState::Failed;
                run.error = Some(msg.clone());
                app2.agent
                    .finish(AgentState::Failed, Some(msg), &run_id)
                    .await;
            }
        }
        persist_run(&app2, &mut run).await;
    });
    app.agent.set_task(task).await;
    Ok(run)
}

/// Tell the user how a job hunt ended, on every device.
fn notify_job_hunt(
    app: &AppContext,
    options: &JobHuntOptions,
    outcome: &CoreResult<AgentState>,
    stats: &RunStats,
) {
    let user = app.user_id();
    let plural = |n: u32| if n == 1 { "" } else { "s" };
    let n = match outcome {
        Ok(AgentState::WaitingForApproval) => Notification::new(
            &user,
            EventLevel::Success,
            "JOB_HUNT_FINISHED",
            format!(
                "{} application{} ready for your review",
                stats.awaiting_approval,
                if stats.awaiting_approval == 1 {
                    ""
                } else {
                    "s"
                }
            ),
            format!(
                "Job hunt found {} new job{}, {} relevant.",
                stats.jobs_new,
                if stats.jobs_new == 1 { "" } else { "s" },
                stats.relevant
            ),
        )
        .link("applications", None),
        Ok(_) if options.discover_only => Notification::new(
            &user,
            EventLevel::Info,
            "JOB_HUNT_FINISHED",
            format!("Found {} new job{}", stats.jobs_new, plural(stats.jobs_new)),
            format!(
                "{} relevant. This search only finds and scores jobs; use \"Prepare applications\" on the Jobs page to get resumes and applications for the best ones.",
                stats.relevant
            ),
        )
        .link("jobs", None),
        Ok(_) if options.prepare_only => Notification::new(
            &user,
            EventLevel::Info,
            "JOB_HUNT_FINISHED",
            "No applications prepared",
            if stats.errors > 0 {
                "Preparing the applications failed; see the Agent page for why."
            } else {
                "None of the jobs found so far meets your minimum match score without an application already."
            },
        )
        .link("jobs", None),
        Ok(_) => Notification::new(
            &user,
            EventLevel::Info,
            "JOB_HUNT_FINISHED",
            "Job hunt finished",
            format!(
                "{} new job{}, {} relevant, none ready to apply yet.",
                stats.jobs_new,
                if stats.jobs_new == 1 { "" } else { "s" },
                stats.relevant
            ),
        )
        .link("jobs", None),
        Err(CoreError::Cancelled) => return,
        Err(e) => Notification::new(
            &user,
            EventLevel::Error,
            "JOB_HUNT_FAILED",
            "Job hunt failed",
            e.user_message(),
        )
        .link("agent", None),
    };
    app.notify(n);
}

/// Tell the user how a browser application ended, on every device.
fn notify_application(app: &AppContext, application_id: &str) {
    let Ok(application) = app.store.require::<Application>(application_id) else {
        return;
    };
    let Ok(job) = app.store.require::<Job>(&application.job_id) else {
        return;
    };
    let at = format!("{} at {}", job.title, job.company);
    let n = match application.status {
        ApplicationStatus::Applied => Notification::new(
            &application.user_id,
            EventLevel::Success,
            "APPLICATION_SUBMITTED",
            format!("Applied: {at}"),
            application.evidence.clone().unwrap_or_default(),
        ),
        ApplicationStatus::WaitingForUser => Notification::new(
            &application.user_id,
            EventLevel::Warn,
            "APPLICATION_NEEDS_INPUT",
            format!("{} needs your answers", job.company),
            application
                .pending_questions
                .iter()
                .map(|q| q.question.clone())
                .collect::<Vec<_>>()
                .join(" · "),
        ),
        ApplicationStatus::ManualActionRequired => Notification::new(
            &application.user_id,
            EventLevel::Warn,
            "APPLICATION_MANUAL_ACTION",
            format!("Application stopped: {at}"),
            application.failure_reason.clone().unwrap_or_default(),
        ),
        _ => return,
    };
    app.notify(n.link("application", Some(&application.id)));
}

async fn run_job_hunt(step: &StepCtx, options: JobHuntOptions) -> CoreResult<AgentState> {
    let app = &step.app;
    let run_id = &step.run_id;
    let settings = app.settings().await;
    step.event(EventLevel::Info, "STEP_STARTED", "Initializing job hunt");

    let pre = steps::preflight(step, !options.prepare_only).await?;
    let sources = if options.sources.is_empty() {
        pre.sources.clone()
    } else {
        options.sources.clone()
    };
    let truth = pre.truth;

    if options.prepare_only {
        let candidates = top_unprepared_matches(app, &settings)?;
        {
            let mut run: AgentRun = app.store.require(run_id)?;
            run.job_ids = candidates.iter().map(|(j, _)| j.id.clone()).collect();
            persist_run(app, &mut run).await;
        }
        return prepare_candidates(step, &truth, candidates).await;
    }

    // ---- Discovery -------------------------------------------------------------
    app.agent
        .transition(AgentState::Discovering, run_id)
        .await?;
    let mut discovered: Vec<Job> = Vec::new();
    let total_sources = sources.len().max(1);
    for (i, source) in sources.iter().enumerate() {
        app.agent.checkpoint(&step.cancel).await?;
        step.activity(&format!("Searching {source}")).await;
        step.progress(((i * 100) / total_sources) as u8).await;
        step.event_with(
            EventLevel::Info,
            "STEP_STARTED",
            format!("Searching {source}"),
            json!({ "source": source }),
        );
        match steps::discover_source(step, &truth, source).await {
            Ok(jobs) => {
                step.event_with(
                    if jobs.is_empty() {
                        EventLevel::Warn
                    } else {
                        EventLevel::Success
                    },
                    "STEP_DONE",
                    format!("Found {} jobs on {source}", jobs.len()),
                    json!({ "source": source, "count": jobs.len() }),
                );
                let n = jobs.len() as u32;
                app.agent.update(|s| s.stats.jobs_discovered += n).await;
                discovered.extend(jobs);
            }
            Err(CoreError::Cancelled) => return Err(CoreError::Cancelled),
            Err(e) => {
                app.agent.update(|s| s.stats.errors += 1).await;
                step.event(
                    EventLevel::Error,
                    "STEP_FAILED",
                    format!("{source}: {}", e.user_message()),
                );
                if matches!(
                    e,
                    CoreError::ClaudeNotAuthenticated { .. }
                        | CoreError::ClaudeCliUnavailable { .. }
                        | CoreError::ClaudeInChromeUnavailable { .. }
                        | CoreError::ChromeNotConnected { .. }
                ) {
                    return Err(e);
                }
            }
        }
    }
    step.progress(100).await;

    // ---- Extraction ------------------------------------------------------------
    let incomplete: Vec<usize> = discovered
        .iter()
        .enumerate()
        .filter(|(_, j)| !j.details_complete)
        .map(|(i, _)| i)
        .collect();
    if !incomplete.is_empty() {
        app.agent.transition(AgentState::Extracting, run_id).await?;
        step.event(
            EventLevel::Info,
            "STEP_STARTED",
            format!("Extracting full details for {} jobs", incomplete.len()),
        );
        let n = incomplete.len();
        for (k, idx) in incomplete.into_iter().enumerate() {
            app.agent.checkpoint(&step.cancel).await?;
            let job = &mut discovered[idx];
            step.activity(&format!("Reading {} at {}", job.title, job.company))
                .await;
            step.progress(((k * 100) / n) as u8).await;
            match steps::extract_details(step, job).await {
                Ok(_) => {}
                Err(CoreError::Cancelled) => return Err(CoreError::Cancelled),
                Err(e) => {
                    app.agent.update(|s| s.stats.errors += 1).await;
                    step.event(
                        EventLevel::Warn,
                        "STEP_FAILED",
                        format!(
                            "Could not extract {} at {}: {}",
                            job.title,
                            job.company,
                            e.user_message()
                        ),
                    );
                }
            }
        }
        step.event(EventLevel::Success, "STEP_DONE", "Extraction finished");
    }

    // ---- Deduplication ---------------------------------------------------------
    app.agent
        .transition(AgentState::Deduplicating, run_id)
        .await?;
    step.activity("Removing duplicates").await;
    let existing = app.store.list::<Job>()?;
    let outcome = dedup::deduplicate(&existing, discovered);
    for merged in &outcome.merged {
        app.store.put(merged)?;
    }
    let mut new_jobs = outcome.new_jobs;
    for job in &new_jobs {
        app.store.put(job)?;
        step.event_with(
            EventLevel::Info,
            "JOB_DISCOVERED",
            format!("{} at {} ({})", job.title, job.company, job.source),
            json!({ "jobId": job.id }),
        );
    }
    let new_count = new_jobs.len() as u32;
    let dup_count = outcome.duplicates_removed as u32;
    app.agent
        .update(|s| {
            s.stats.jobs_new += new_count;
            s.stats.duplicates_removed += dup_count;
        })
        .await;
    step.event(
        EventLevel::Success,
        "STEP_DONE",
        format!("{} new jobs, {} duplicates merged", new_count, dup_count),
    );
    {
        let mut run: AgentRun = app.store.require(run_id)?;
        run.job_ids = new_jobs.iter().map(|j| j.id.clone()).collect();
        persist_run(app, &mut run).await;
    }
    if new_jobs.is_empty() {
        step.event(EventLevel::Info, "MESSAGE", "No new jobs to analyze");
        return Ok(AgentState::Completed);
    }

    // ---- Analysis --------------------------------------------------------------
    app.agent.transition(AgentState::Analyzing, run_id).await?;
    let total = new_jobs.len();
    let mut analyses: Vec<JobAnalysis> = Vec::new();
    for (bi, chunk) in new_jobs.chunks_mut(steps::ANALYSIS_BATCH).enumerate() {
        app.agent.checkpoint(&step.cancel).await?;
        step.activity(&format!(
            "Analyzing jobs {}–{} of {total}",
            bi * steps::ANALYSIS_BATCH + 1,
            (bi * steps::ANALYSIS_BATCH + chunk.len()).min(total)
        ))
        .await;
        step.progress(((bi * steps::ANALYSIS_BATCH * 100) / total) as u8)
            .await;
        let snapshot: Vec<Job> = chunk.to_vec();
        match steps::analyze_jobs(step, &truth, &snapshot).await {
            Ok(batch) => {
                for a in batch {
                    if let Some(job) = chunk.iter_mut().find(|j| j.id == a.job_id) {
                        steps::record_analysis(step, job, &a).await?;
                        let relevant = a.relevant;
                        app.agent
                            .update(|s| {
                                s.stats.jobs_analyzed += 1;
                                if relevant {
                                    s.stats.relevant += 1;
                                }
                            })
                            .await;
                        analyses.push(a);
                    }
                }
            }
            Err(CoreError::Cancelled) => return Err(CoreError::Cancelled),
            Err(e) => {
                app.agent.update(|s| s.stats.errors += 1).await;
                step.event(
                    EventLevel::Error,
                    "STEP_FAILED",
                    format!("Analysis failed for a batch: {}", e.user_message()),
                );
            }
        }
    }
    step.progress(100).await;
    step.event(
        EventLevel::Success,
        "STEP_DONE",
        format!(
            "Analyzed {} jobs, {} relevant",
            analyses.len(),
            analyses.iter().filter(|a| a.relevant).count()
        ),
    );
    if options.discover_only {
        step.event(
            EventLevel::Info,
            "MESSAGE",
            "Search only: no applications prepared. Use \"Prepare applications\" to prepare the best matches.",
        );
        return Ok(AgentState::Completed);
    }

    // ---- Prepare applications --------------------------------------------------
    let mut candidates: Vec<(Job, JobAnalysis)> = new_jobs
        .iter()
        .filter_map(|j| {
            analyses
                .iter()
                .find(|a| a.job_id == j.id)
                .map(|a| (j.clone(), a.clone()))
        })
        .filter(|(_, a)| a.relevant && a.match_score >= settings.minimum_match_score)
        .filter(|(_, a)| targeting::prepared_by_hunt(a))
        .collect();
    put_best_first(app, &mut candidates)?;
    step.event(
        EventLevel::Info,
        "MESSAGE",
        "Good matches are ordered by match, how fresh the posting is, and how often that site's employers answered you",
    );
    let mut candidates = targeting::mix_by_share(&settings.targeting, candidates, |(_, a)| {
        targeting::group_of(a)
    });
    candidates.truncate(settings.max_applications_per_run as usize);
    prepare_candidates(step, &truth, candidates).await
}

/// Best first: the match, raised for a fresh posting and a site whose
/// employers answer (`ranking`); newest find first among equals.
fn put_best_first(app: &AppContext, candidates: &mut [(Job, JobAnalysis)]) -> CoreResult<()> {
    let at = now();
    let sites = ranking::SiteRecords::from_applications(&app.store.list::<Application>()?, at);
    let score =
        |(job, a): &(Job, JobAnalysis)| ranking::order_score(job, a.match_score, &sites, at);
    candidates.sort_by(|x, y| {
        score(y)
            .total_cmp(&score(x))
            .then(y.0.discovered_at.cmp(&x.0.discovered_at))
    });
    Ok(())
}

/// The best jobs already found and scored that have no application yet,
/// best first, at most `max_applications_per_run`.
fn top_unprepared_matches(
    app: &AppContext,
    settings: &crate::settings::AppSettings,
) -> CoreResult<Vec<(Job, JobAnalysis)>> {
    let mut candidates: Vec<(Job, JobAnalysis)> = app
        .store
        .find::<Job>(|j| matches!(j.status, JobStatus::Shortlisted | JobStatus::Analyzed))?
        .into_iter()
        .filter_map(|j| {
            let analysis = app
                .store
                .get::<JobAnalysis>(j.analysis_id.as_deref()?)
                .ok()
                .flatten()?;
            Some((j, analysis))
        })
        .filter(|(_, a)| a.relevant && a.match_score >= settings.minimum_match_score)
        .filter(|(_, a)| targeting::prepared_by_hunt(a))
        .collect();
    let live: std::collections::HashSet<String> = app
        .store
        .find::<Application>(|a| {
            !matches!(
                a.status,
                ApplicationStatus::Discovered | ApplicationStatus::Analyzed
            )
        })?
        .into_iter()
        .map(|a| a.job_id)
        .collect();
    candidates.retain(|(j, _)| !live.contains(&j.id));
    put_best_first(app, &mut candidates)?;
    let mut candidates = targeting::mix_by_share(&settings.targeting, candidates, |(_, a)| {
        targeting::group_of(a)
    });
    candidates.truncate(settings.max_applications_per_run as usize);
    Ok(candidates)
}

/// Generate a resume and prepare an application for each candidate, leaving
/// them waiting for the user's approval.
async fn prepare_candidates(
    step: &StepCtx,
    truth: &CandidateTruth,
    candidates: Vec<(Job, JobAnalysis)>,
) -> CoreResult<AgentState> {
    let app = &step.app;
    let run_id = &step.run_id;
    app.agent
        .transition(AgentState::PreparingApplications, run_id)
        .await?;
    let n = candidates.len();
    if n == 0 {
        step.event(
            EventLevel::Info,
            "MESSAGE",
            "No jobs met the minimum match score; nothing to prepare",
        );
        return Ok(AgentState::Completed);
    }
    step.event(
        EventLevel::Info,
        "STEP_STARTED",
        format!("Preparing {n} applications"),
    );
    let mut prepared = 0u32;
    let mut auto_approved = 0u32;
    let mut capped = false;
    for (i, (mut job, analysis)) in candidates.into_iter().enumerate() {
        app.agent.checkpoint(&step.cancel).await?;
        step.progress(((i * 100) / n) as u8).await;
        // Skip jobs that already have a live application.
        if let Some(existing) = app
            .store
            .find::<Application>(|a| a.job_id == job.id)?
            .into_iter()
            .next()
        {
            if !matches!(
                existing.status,
                ApplicationStatus::Discovered | ApplicationStatus::Analyzed
            ) {
                continue;
            }
        }
        match steps::generate_resume(step, truth, &job, Some(&analysis)).await {
            Ok(generated) => {
                match steps::prepare_application(step, truth, &mut job, Some(&analysis), &generated)
                    .await
                {
                    Ok(application) => {
                        prepared += 1;
                        match auto_approve_if_allowed(app, &application.id, analysis.match_score)
                            .await
                        {
                            Ok(AutoApproval::Approved) => {
                                auto_approved += 1;
                                app.agent.update(|s| s.stats.approved += 1).await;
                            }
                            Ok(decision) => {
                                capped |= decision == AutoApproval::DailyCapReached;
                                app.agent.update(|s| s.stats.awaiting_approval += 1).await;
                            }
                            Err(e) => {
                                // It stays ready for the user's review.
                                app.agent.update(|s| s.stats.awaiting_approval += 1).await;
                                step.event(
                                    EventLevel::Warn,
                                    "MESSAGE",
                                    format!(
                                        "Could not auto-approve {} at {}: {}",
                                        job.title,
                                        job.company,
                                        e.user_message()
                                    ),
                                );
                            }
                        }
                    }
                    Err(e) => {
                        app.agent.update(|s| s.stats.errors += 1).await;
                        step.event(
                            EventLevel::Error,
                            "STEP_FAILED",
                            format!(
                                "Could not prepare {} at {}: {}",
                                job.title,
                                job.company,
                                e.user_message()
                            ),
                        );
                    }
                }
            }
            Err(CoreError::Cancelled) => return Err(CoreError::Cancelled),
            Err(e) => {
                app.agent.update(|s| s.stats.errors += 1).await;
                step.event(
                    EventLevel::Error,
                    "STEP_FAILED",
                    format!(
                        "Resume generation failed for {} at {}: {}",
                        job.title,
                        job.company,
                        e.user_message()
                    ),
                );
            }
        }
    }
    step.progress(100).await;
    let waiting = prepared - auto_approved;
    step.event(
        EventLevel::Success,
        "STEP_DONE",
        if auto_approved == 0 {
            format!("{waiting} applications waiting for your approval")
        } else {
            format!(
                "{auto_approved} auto-approved and queued to apply, {waiting} waiting for your approval"
            )
        },
    );
    if capped {
        step.event(
            EventLevel::Info,
            "MESSAGE",
            "Today's auto-apply limit is reached; the rest wait for your approval",
        );
    }
    if waiting > 0 {
        app.agent
            .transition(AgentState::WaitingForApproval, run_id)
            .await?;
        Ok(AgentState::WaitingForApproval)
    } else {
        Ok(AgentState::Completed)
    }
}

// ---------------------------------------------------------------------------
// Single-job commands
// ---------------------------------------------------------------------------

/// Analyze (or re-analyze) one job in the background.
pub async fn analyze_job(app: Arc<AppContext>, job_id: String) -> CoreResult<AgentRun> {
    let job: Job = app.store.require(&job_id)?;
    let mut run = AgentRun::new(&app.user_id(), RunKind::Analysis, app.is_mock().await);
    run.job_ids = vec![job.id.clone()];
    let cancel = app.agent.begin(&run).await?;
    persist_run(&app, &mut run).await;
    let run_id = run.id.clone();
    let app2 = app.clone();
    let task = tokio::spawn(async move {
        let step = step_ctx(&app2, &run_id, cancel);
        let result: CoreResult<()> = async {
            let pre = steps::preflight(&step, false).await?;
            app2.agent
                .transition(AgentState::Analyzing, &run_id)
                .await?;
            let mut job: Job = app2.store.require(&job_id)?;
            step.activity(&format!("Analyzing {} at {}", job.title, job.company))
                .await;
            let analyses =
                steps::analyze_jobs(&step, &pre.truth, std::slice::from_ref(&job)).await?;
            for a in analyses {
                steps::record_analysis(&step, &mut job, &a).await?;
            }
            Ok(())
        }
        .await;
        finish_simple(&app2, &run_id, result).await;
    });
    app.agent.set_task(task).await;
    Ok(run)
}

/// Generate (or regenerate) the resume and cover letter for one job and put
/// its application in review.
pub async fn generate_resume(app: Arc<AppContext>, job_id: String) -> CoreResult<AgentRun> {
    let job: Job = app.store.require(&job_id)?;
    let mut run = AgentRun::new(
        &app.user_id(),
        RunKind::ResumeGeneration,
        app.is_mock().await,
    );
    run.job_ids = vec![job.id.clone()];
    let cancel = app.agent.begin(&run).await?;
    persist_run(&app, &mut run).await;
    let run_id = run.id.clone();
    let app2 = app.clone();
    let task = tokio::spawn(async move {
        let step = step_ctx(&app2, &run_id, cancel);
        let result: CoreResult<()> = async {
            let pre = steps::preflight(&step, false).await?;
            app2.agent
                .transition(AgentState::PreparingApplications, &run_id)
                .await?;
            let mut job: Job = app2.store.require(&job_id)?;
            let analysis = match &job.analysis_id {
                Some(id) => app2.store.get::<JobAnalysis>(id)?,
                None => None,
            };
            let analysis = match analysis {
                Some(a) => Some(a),
                None => {
                    step.activity(&format!("Analyzing {} at {}", job.title, job.company))
                        .await;
                    let mut list =
                        steps::analyze_jobs(&step, &pre.truth, std::slice::from_ref(&job)).await?;
                    if let Some(a) = list.pop() {
                        steps::record_analysis(&step, &mut job, &a).await?;
                        Some(a)
                    } else {
                        None
                    }
                }
            };
            let generated =
                steps::generate_resume(&step, &pre.truth, &job, analysis.as_ref()).await?;
            steps::prepare_application(&step, &pre.truth, &mut job, analysis.as_ref(), &generated)
                .await?;
            Ok(())
        }
        .await;
        finish_simple(&app2, &run_id, result).await;
    });
    app.agent.set_task(task).await;
    Ok(run)
}

async fn finish_simple(app: &Arc<AppContext>, run_id: &str, result: CoreResult<()>) {
    let mut run: AgentRun = app
        .store
        .get(run_id)
        .ok()
        .flatten()
        .unwrap_or_else(|| AgentRun::new(&app.user_id(), RunKind::Analysis, false));
    run.finished_at = Some(now());
    run.stats = app.agent.stats_of(run_id).await;
    match result {
        Ok(()) => {
            run.state = AgentState::Completed;
            app.agent.finish(AgentState::Completed, None, run_id).await;
        }
        Err(CoreError::Cancelled) => {
            run.state = AgentState::Completed;
            app.agent.finish(AgentState::Completed, None, run_id).await;
        }
        Err(e) => {
            let msg = e.user_message();
            run.state = AgentState::Failed;
            run.error = Some(msg.clone());
            app.agent
                .finish(AgentState::Failed, Some(msg), run_id)
                .await;
        }
    }
    persist_run(app, &mut run).await;
}

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------

/// Explicit user approval. Records the approval and starts the browser
/// application task.
/// Approves an application. For one applied to by email, `email` is the
/// message exactly as the user reviewed and edited it; it's what gets sent.
pub async fn approve_application(
    app: Arc<AppContext>,
    application_id: &str,
    apply_now: bool,
    email: Option<ApplicationEmail>,
) -> CoreResult<Application> {
    let mut application: Application = app.store.require(application_id)?;
    if let Some(email) = email {
        application.email = Some(email.validated()?);
    }
    if application.status == ApplicationStatus::Rejected {
        application.transition(ApplicationStatus::ReadyForReview, "reopened")?;
    }
    application.transition(ApplicationStatus::Approved, "approved by user")?;
    app.store.put(&application)?;
    if let Ok(mut job) = app.store.require::<Job>(&application.job_id) {
        job.status = JobStatus::Approved;
        job.touch();
        app.store.put(&job)?;
    }
    app.emit_event(
        AgentEvent::new(
            application.run_id.as_deref().unwrap_or("manual"),
            EventLevel::Success,
            "APPLICATION_UPDATED",
            "Application approved",
        )
        .with_data(json!({ "applicationId": application.id, "status": "APPROVED" })),
    );
    if apply_now {
        // Queued behind whatever the agent is doing, if anything.
        super::queue::submit(
            app,
            AgentTask::Application {
                application_id: application_id.to_string(),
                resume: false,
                simulate: None,
            },
        )
        .await?;
    }
    Ok(application)
}

/// Every automatic approval's status-history reason starts with this, which
/// is how [`auto_approved_today`] counts them and how the user tells them
/// apart from their own.
pub const AUTO_APPROVED_REASON: &str = "auto-approved";

/// What [`auto_approve_if_allowed`] did with a prepared application.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AutoApproval {
    /// Approved and queued to apply.
    Approved,
    /// Left for the user: auto-apply is off.
    Off,
    /// Left for the user: the match score is below the threshold.
    BelowScore,
    /// Left for the user: it's applied to by email, which stays reviewed.
    ByEmail,
    /// Left for the user: the posting doesn't clearly hire the candidate
    /// (country, visa), see `targeting`.
    EligibilityUnclear,
    /// Left for the user: today's automatic approvals reached the cap.
    DailyCapReached,
    /// Left as it is: it isn't waiting for approval.
    NotReady,
}

/// Applications approved automatically since local midnight.
pub fn auto_approved_today(app: &AppContext) -> CoreResult<u32> {
    let today = chrono::Local::now().date_naive();
    let n = app
        .store
        .find::<Application>(|a| {
            a.status_history.iter().any(|h| {
                h.status == ApplicationStatus::Approved
                    && h.reason.starts_with(AUTO_APPROVED_REASON)
                    && h.at.with_timezone(&chrono::Local).date_naive() == today
            })
        })?
        .len();
    Ok(u32::try_from(n).unwrap_or(u32::MAX))
}

/// Approval without the user, for `AUTO_ABOVE_SCORE` only: a browser
/// application waiting for review whose match score reaches the threshold,
/// while today's automatic approvals are under the cap. It is recorded as
/// "auto-approved (match N ≥ T)" and queued exactly like a user's approval,
/// so the apply run keeps every other gate: it stops for unknown questions,
/// assessments, accounts and payment, and claims success only with evidence.
pub async fn auto_approve_if_allowed(
    app: &Arc<AppContext>,
    application_id: &str,
    match_score: u8,
) -> CoreResult<AutoApproval> {
    let settings = app.settings().await;
    if settings.approval_mode != crate::settings::ApprovalMode::AutoAboveScore {
        return Ok(AutoApproval::Off);
    }
    let limits = settings.auto_apply.clamped();
    let mut application: Application = app.store.require(application_id)?;
    if application.status != ApplicationStatus::ReadyForReview {
        return Ok(AutoApproval::NotReady);
    }
    if match_score < limits.min_score {
        return Ok(AutoApproval::BelowScore);
    }
    let mut job: Job = app.store.require(&application.job_id)?;
    if job.apply_email.is_some() || application.email.is_some() {
        return Ok(AutoApproval::ByEmail);
    }
    if settings.targeting.enabled {
        let target = match &job.analysis_id {
            Some(id) => app.store.get::<JobAnalysis>(id)?.and_then(|a| a.target),
            None => None,
        };
        if target.map(|t| t.decision) != Some(targeting::TargetDecision::Go) {
            return Ok(AutoApproval::EligibilityUnclear);
        }
    }
    if auto_approved_today(app)? >= limits.daily_cap {
        return Ok(AutoApproval::DailyCapReached);
    }
    application.transition(
        ApplicationStatus::Approved,
        format!(
            "{AUTO_APPROVED_REASON} (match {match_score} ≥ {})",
            limits.min_score
        ),
    )?;
    app.store.put(&application)?;
    job.status = JobStatus::Approved;
    job.touch();
    app.store.put(&job)?;
    app.emit_event(
        AgentEvent::new(
            application.run_id.as_deref().unwrap_or("manual"),
            EventLevel::Success,
            "APPLICATION_UPDATED",
            format!(
                "Auto-approved {} at {} (match {match_score})",
                job.title, job.company
            ),
        )
        .with_data(json!({ "applicationId": application.id, "status": "APPROVED", "auto": true })),
    );
    // Queued behind the hunt that prepared it.
    super::queue::submit(
        app.clone(),
        AgentTask::Application {
            application_id: application.id.clone(),
            resume: false,
            simulate: None,
        },
    )
    .await?;
    Ok(AutoApproval::Approved)
}

pub async fn reject_application(
    app: Arc<AppContext>,
    application_id: &str,
    reason: &str,
) -> CoreResult<Application> {
    let mut application: Application = app.store.require(application_id)?;
    application.transition(
        ApplicationStatus::Rejected,
        if reason.is_empty() {
            "rejected by user"
        } else {
            reason
        },
    )?;
    if !reason.trim().is_empty() {
        if !application.notes.is_empty() {
            application.notes.push('\n');
        }
        application
            .notes
            .push_str(&format!("Rejected: {}", reason.trim()));
    }
    app.store.put(&application)?;
    if let Ok(mut job) = app.store.require::<Job>(&application.job_id) {
        job.status = JobStatus::Rejected;
        job.touch();
        app.store.put(&job)?;
    }
    Ok(application)
}

/// Run the browser application for an approved application in the background.
pub async fn apply_application(
    app: Arc<AppContext>,
    application_id: &str,
    resuming: bool,
    simulate: Option<String>,
) -> CoreResult<AgentRun> {
    let application: Application = app.store.require(application_id)?;
    if !application.is_approved() {
        return Err(CoreError::InvalidTransition(
            "This application has not been approved. Approve it first.".into(),
        ));
    }
    if matches!(application.status, ApplicationStatus::Applied) {
        return Err(CoreError::InvalidTransition(
            "This application was already submitted.".into(),
        ));
    }
    // Retrying an application that stopped (timeout, CAPTCHA the user has
    // since solved, ...) continues its Claude session and tab, not a new one.
    let resuming = resuming
        || (application.status == ApplicationStatus::ManualActionRequired
            && application.claude_session_id.is_some());
    let mut run = AgentRun::new(&app.user_id(), RunKind::Application, app.is_mock().await);
    run.application_id = Some(application.id.clone());
    run.job_ids = vec![application.job_id.clone()];
    let cancel = app.agent.begin(&run).await?;
    persist_run(&app, &mut run).await;
    let run_id = run.id.clone();
    let app2 = app.clone();
    let app_id = application_id.to_string();
    let task = tokio::spawn(async move {
        let step = step_ctx(&app2, &run_id, cancel);
        let result: CoreResult<AgentState> = async {
            let pre = steps::preflight(&step, true).await?;
            app2.agent.transition(AgentState::Applying, &run_id).await?;
            let mut application: Application = app2.store.require(&app_id)?;
            let mut job: Job = app2.store.require(&application.job_id)?;
            if application.status != ApplicationStatus::Applying {
                application.transition(ApplicationStatus::Applying, if resuming { "continuing after user input" } else { "browser application started" })?;
                app2.store.put(&application)?;
            }
            job.status = JobStatus::Applying;
            job.touch();
            app2.store.put(&job)?;
            step.activity(&format!("Applying to {} at {}", job.title, job.company)).await;
            step.event_with(EventLevel::Info, "STEP_STARTED", format!("Opening the application for {} at {}", job.title, job.company), json!({ "applicationId": application.id }));
            let result = match steps::apply(&step, &pre.truth, &mut application, &mut job, resuming, simulate.as_deref()).await {
                Ok(r) => r,
                Err(CoreError::Cancelled) => {
                    application.failure_reason = Some("Stopped by user before completion.".into());
                    application.transition(ApplicationStatus::ManualActionRequired, "stopped by user")?;
                    job.status = JobStatus::ManualActionRequired;
                    job.touch();
                    app2.store.put(&application)?;
                    app2.store.put(&job)?;
                    return Err(CoreError::Cancelled);
                }
                Err(e) => {
                    application.failure_reason = Some(e.user_message());
                    if let Some(session) = step.last_session() {
                        application.claude_session_id = Some(session);
                    }
                    application.transition(ApplicationStatus::ManualActionRequired, "automatic application failed")?;
                    job.status = JobStatus::ManualActionRequired;
                    job.touch();
                    app2.store.put(&application)?;
                    app2.store.put(&job)?;
                    step.event_with(EventLevel::Error, "APPLICATION_UPDATED", format!("{}: automatic application failed - {}", job.company, e.user_message()), json!({ "applicationId": application.id, "status": "MANUAL_ACTION_REQUIRED" }));
                    return Err(e);
                }
            };
            steps::record_apply_result(&step, &mut application, &mut job, &result)?;
            steps::cleanup_after_applied(&app2, &application).await;
            let final_state = match application.status {
                ApplicationStatus::Applied => {
                    app2.agent.update(|s| s.stats.applied += 1).await;
                    AgentState::Completed
                }
                ApplicationStatus::WaitingForUser => AgentState::WaitingForUser,
                _ => {
                    app2.agent.update(|s| s.stats.manual_action += 1).await;
                    AgentState::ManualActionRequired
                }
            };
            Ok(final_state)
        }
        .await;
        if !matches!(result, Err(CoreError::Cancelled)) {
            notify_application(&app2, &app_id);
        }
        let mut run: AgentRun = app2
            .store
            .get(&run_id)
            .ok()
            .flatten()
            .unwrap_or_else(|| AgentRun::new(&app2.user_id(), RunKind::Application, false));
        run.finished_at = Some(now());
        run.stats = app2.agent.stats_of(&run_id).await;
        match result {
            Ok(state) => {
                run.state = state;
                app2.agent.finish(state, None, &run_id).await;
            }
            Err(CoreError::Cancelled) => {
                run.state = AgentState::ManualActionRequired;
                app2.agent
                    .finish(AgentState::ManualActionRequired, None, &run_id)
                    .await;
            }
            Err(e) => {
                let msg = e.user_message();
                run.state = AgentState::ManualActionRequired;
                run.error = Some(msg.clone());
                app2.agent
                    .finish(AgentState::ManualActionRequired, Some(msg), &run_id)
                    .await;
            }
        }
        persist_run(&app2, &mut run).await;
    });
    app.agent.set_task(task).await;
    Ok(run)
}

/// The user answered the pending questions: store them (for reuse) and resume
/// the application.
pub async fn answer_questions(
    app: Arc<AppContext>,
    application_id: &str,
    answers: Vec<ApplicationAnswer>,
    save_for_reuse: bool,
) -> CoreResult<Application> {
    let mut application: Application = app.store.require(application_id)?;
    if application.status != ApplicationStatus::WaitingForUser {
        return Err(CoreError::InvalidTransition(
            "This application is not waiting for your input.".into(),
        ));
    }
    let targeting = app.settings().await.targeting;
    let scope = match app.store.get::<Job>(&application.job_id)? {
        Some(job) => {
            let target = match &job.analysis_id {
                Some(id) => app.store.get::<JobAnalysis>(id)?.and_then(|a| a.target),
                None => None,
            };
            let home = app.profile()?.preferences.preferred_locations;
            targeting::answer_scope(&targeting, &home, &job, target.as_ref())
        }
        None => targeting::AnswerScope::Unknown,
    };
    for mut a in answers {
        a.source = AnswerSource::User;
        if a.answer.trim().is_empty() {
            continue;
        }
        application
            .pending_questions
            .retain(|q| q.question != a.question);
        application.answers.retain(|x| x.question != a.question);
        // An answer about visas or pay is kept for this job's country only.
        let category = targeting::category_for(&scope, &a.question).filter(|_| save_for_reuse);
        if let Some(category) = category {
            let mut existing = app.store.list::<AnswerRecord>()?;
            let abroad = category.starts_with(targeting::ABROAD_PREFIX);
            existing.retain(|r| {
                if abroad {
                    r.category == category
                } else {
                    !r.category.starts_with(targeting::ABROAD_PREFIX)
                }
            });
            match crate::domain::find_answer(&existing, &a.question).cloned() {
                Some(mut rec) => {
                    rec.answer = a.answer.clone();
                    rec.updated_at = now();
                    app.store.put(&rec)?;
                }
                None => {
                    let rec =
                        AnswerRecord::new(&application.user_id, &a.question, &a.answer, &category);
                    app.store.put(&rec)?;
                }
            }
        }
        application.answers.push(a);
    }
    application.updated_at = now();
    app.store.put(&application)?;
    super::queue::submit(
        app,
        AgentTask::Application {
            application_id: application.id.clone(),
            resume: true,
            simulate: None,
        },
    )
    .await?;
    Ok(application)
}

pub async fn mark_manual_complete(
    app: Arc<AppContext>,
    application_id: &str,
    note: &str,
) -> CoreResult<Application> {
    let mut application: Application = app.store.require(application_id)?;
    application.transition(ApplicationStatus::Applied, "marked as applied by user")?;
    application.manual_completed = true;
    application.failure_reason = None;
    if !note.trim().is_empty() {
        if !application.notes.is_empty() {
            application.notes.push('\n');
        }
        application.notes.push_str(note.trim());
    }
    app.store.put(&application)?;
    steps::cleanup_after_applied(&app, &application).await;
    if let Ok(mut job) = app.store.require::<Job>(&application.job_id) {
        job.status = JobStatus::Applied;
        job.touch();
        app.store.put(&job)?;
    }
    Ok(application)
}

/// Post-application tracking (interview, offer, withdrawn, rejected).
/// The user got an interview call for a sent application: record it (date,
/// mode, round, notes) and move the application to the interview stage.
pub async fn record_interview(
    app: Arc<AppContext>,
    application_id: &str,
    input: InterviewInput,
) -> CoreResult<Application> {
    let mut application: Application = app.store.require(application_id)?;
    if !matches!(
        application.status,
        ApplicationStatus::Applied | ApplicationStatus::Interview | ApplicationStatus::Offer
    ) {
        return Err(CoreError::Validation(
            "Interviews are recorded on applications that were sent. Mark it as applied first."
                .into(),
        ));
    }
    let mode = input.mode.trim().to_uppercase().replace([' ', '-'], "_");
    if !mode.is_empty() && !INTERVIEW_MODES.contains(&mode.as_str()) {
        return Err(CoreError::Validation(format!(
            "Unknown interview mode {mode}; use one of {}",
            INTERVIEW_MODES.join(", ")
        )));
    }
    let ts = now();
    let interview = Interview {
        id: new_id(),
        scheduled_at: input.scheduled_at,
        mode,
        round: input.round.trim().to_string(),
        contact: input.contact.trim().to_string(),
        notes: input.notes.trim().to_string(),
        recorded_at: ts,
    };
    if application.status == ApplicationStatus::Applied {
        application.transition(ApplicationStatus::Interview, "interview call received")?;
    }
    application.interviews.push(interview.clone());
    application.updated_at = ts;
    app.store.put(&application)?;
    if let Ok(mut job) = app.store.require::<Job>(&application.job_id) {
        if matches!(job.status, JobStatus::Applied | JobStatus::Interview) {
            job.status = JobStatus::Interview;
            job.touch();
            app.store.put(&job)?;
        }
    }
    app.emit_event(
        AgentEvent::new(
            application.run_id.as_deref().unwrap_or("manual"),
            EventLevel::Success,
            "APPLICATION_UPDATED",
            match interview.scheduled_at {
                Some(at) => format!("Interview recorded for {}", at.format("%Y-%m-%d %H:%M UTC")),
                None => "Interview recorded".to_string(),
            },
        )
        .with_data(json!({ "applicationId": application.id, "status": "INTERVIEW", "interviewId": interview.id })),
    );
    Ok(application)
}

pub async fn set_application_status(
    app: Arc<AppContext>,
    application_id: &str,
    status: ApplicationStatus,
    note: &str,
) -> CoreResult<Application> {
    let mut application: Application = app.store.require(application_id)?;
    if matches!(
        status,
        ApplicationStatus::Applying | ApplicationStatus::Approved | ApplicationStatus::Applied
    ) {
        return Err(CoreError::Validation(
            "Use the approve / apply / mark-as-applied actions for that status.".into(),
        ));
    }
    application.transition(
        status,
        if note.is_empty() {
            "updated by user"
        } else {
            note
        },
    )?;
    if !note.trim().is_empty() {
        if !application.notes.is_empty() {
            application.notes.push('\n');
        }
        application.notes.push_str(note.trim());
    }
    app.store.put(&application)?;
    if let Ok(mut job) = app.store.require::<Job>(&application.job_id) {
        job.status = match status {
            ApplicationStatus::Interview => JobStatus::Interview,
            ApplicationStatus::Offer => JobStatus::Offer,
            ApplicationStatus::Withdrawn => JobStatus::Withdrawn,
            ApplicationStatus::Rejected => JobStatus::Rejected,
            ApplicationStatus::ReadyForReview => JobStatus::ReadyForReview,
            ApplicationStatus::ManualActionRequired => JobStatus::ManualActionRequired,
            _ => job.status,
        };
        job.touch();
        app.store.put(&job)?;
    }
    Ok(application)
}
