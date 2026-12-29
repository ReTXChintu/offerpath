//! Company scan runs (`docs/company-scan.md`).
//!
//! A scan reads one company's careers site through its public job search
//! (or Claude in Chrome when it has none), keeps the jobs in the chosen
//! places and away from unrelated families, reads their descriptions, and
//! has Claude check each one requirement by requirement against the
//! candidate. The rules in `company_scan::score` then check Claude's reading
//! against the candidate's own data and compute the match.
//!
//! The referral pack makes a note for the friend, maps the gaps to Learn
//! plugins and writes one shared resume (or one per job) with the usual
//! resume generation.
//!
//! **Neither run ever applies.** They save only the `CompanyScan` record and
//! the resumes: no `Job`, no `Application`, no apply task in the queue.

use std::sync::Arc;
use std::time::Duration;

use serde_json::{json, Value};

use super::steps::{self, StepCtx};
use crate::careers::{self, CareersSite, CareersSystem, Http, ListQuery, ListedJob};
use crate::company_scan::{self as rules, filter, pack, score};
use crate::context::AppContext;
use crate::domain::*;
use crate::error::{CoreError, CoreResult};
use crate::prompts;
use crate::util::{now, slugify, truncate};

/// What the user asked to scan.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct ScanRequest {
    pub url: String,
    /// Empty: taken from the link.
    pub company: String,
    /// Empty: the candidate's places, Bengaluru first, then their country.
    pub locations: Vec<String>,
    pub keywords: Vec<String>,
}

/// How a scan reaches the web: the real client, or recorded fixtures in tests.
#[derive(Clone)]
pub struct ScanNet {
    pub http: Arc<dyn Http>,
    pub delay: Duration,
}

impl ScanNet {
    pub fn live() -> CoreResult<Self> {
        Ok(Self {
            http: Arc::new(careers::ReqwestHttp::new()?),
            delay: careers::REQUEST_DELAY,
        })
    }
}

fn clean(list: &[String]) -> Vec<String> {
    let mut seen = std::collections::HashSet::new();
    list.iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && seen.insert(s.to_lowercase()))
        .take(10)
        .collect()
}

pub fn validate(request: &ScanRequest) -> CoreResult<String> {
    careers::normalize_url(&request.url)
}

/// Start a scan over the network.
pub async fn start_company_scan(
    app: Arc<AppContext>,
    request: ScanRequest,
) -> CoreResult<AgentRun> {
    start_company_scan_with(app, request, ScanNet::live()?).await
}

/// Start a scan with the given network (tests pass fixtures).
pub async fn start_company_scan_with(
    app: Arc<AppContext>,
    request: ScanRequest,
    net: ScanNet,
) -> CoreResult<AgentRun> {
    let url = validate(&request)?;
    let mut run = AgentRun::new(&app.user_id(), RunKind::CompanyScan, app.is_mock().await);
    run.sources = vec!["Company scan".into()];
    let cancel = app.agent.begin(&run).await?;
    let mut scan = CompanyScan::new(
        &app.user_id(),
        &url,
        request.company.trim(),
        CareersSystem::Other,
    );
    scan.filters = ScanFilters {
        locations: clean(&request.locations),
        keywords: clean(&request.keywords),
    };
    scan.run_id = Some(run.id.clone());
    app.store.put(&scan)?;
    run.updated_at = now();
    app.store.put(&run)?;
    let run_id = run.id.clone();
    let scan_id = scan.id.clone();
    let app2 = app.clone();
    let task = tokio::spawn(async move {
        let step = StepCtx::new(app2.clone(), &run_id, cancel);
        let result = scan_process(&step, &scan_id, &net).await;
        finish(&app2, &run_id, &scan_id, result, "COMPANY_SCAN").await;
    });
    app.agent.set_task(task).await;
    Ok(run)
}

/// End a run: the scan's status, the run's state and a notification.
async fn finish(
    app: &Arc<AppContext>,
    run_id: &str,
    scan_id: &str,
    result: CoreResult<String>,
    kind: &str,
) {
    let mut run: AgentRun = app
        .store
        .get(run_id)
        .ok()
        .flatten()
        .unwrap_or_else(|| AgentRun::new(&app.user_id(), RunKind::CompanyScan, false));
    run.finished_at = Some(now());
    run.stats = app.agent.stats_of(run_id).await;
    let scan: Option<CompanyScan> = app.store.get(scan_id).ok().flatten();
    let company = scan
        .as_ref()
        .map(|s| s.company.clone())
        .filter(|c| !c.is_empty())
        .unwrap_or_else(|| "the company".into());
    let (state, error) = match &result {
        Ok(message) => {
            app.notify(
                Notification::new(
                    &app.user_id(),
                    EventLevel::Success,
                    &format!("{kind}_READY"),
                    message.clone(),
                    if kind == "COMPANY_SCAN" {
                        "Open Company scan to see each role's match and pick the ones to be referred for."
                    } else {
                        "Open Company scan to copy the note for your friend and open the resume."
                    },
                )
                .link("company-scan", Some(scan_id)),
            );
            (AgentState::Completed, None)
        }
        Err(CoreError::Cancelled) => (AgentState::Completed, None),
        Err(e) => {
            app.notify(
                Notification::new(
                    &app.user_id(),
                    EventLevel::Error,
                    &format!("{kind}_FAILED"),
                    if kind == "COMPANY_SCAN" {
                        format!("Couldn't scan {company}'s careers site")
                    } else {
                        "Couldn't make the referral pack".to_string()
                    },
                    e.user_message(),
                )
                .link("company-scan", Some(scan_id)),
            );
            (AgentState::Failed, Some(e.user_message()))
        }
    };
    if let Some(mut scan) = scan {
        match &result {
            Ok(_) => {}
            Err(CoreError::Cancelled) => {
                if matches!(scan.status, ScanStatus::Running) {
                    scan.status = ScanStatus::Failed;
                    scan.error = Some("Stopped before it finished.".into());
                } else if matches!(scan.status, ScanStatus::Packing) {
                    scan.status = ScanStatus::Scored;
                }
            }
            Err(e) => {
                scan.error = Some(e.user_message());
                scan.status = if matches!(scan.status, ScanStatus::Packing) {
                    ScanStatus::Scored
                } else {
                    ScanStatus::Failed
                };
            }
        }
        scan.touch();
        let _ = app.store.put(&scan);
    }
    run.state = state;
    run.error = error.clone();
    app.agent.finish(state, error, run_id).await;
    run.updated_at = now();
    let _ = app.store.put(&run);
}

fn save(app: &AppContext, scan: &mut CompanyScan) -> CoreResult<()> {
    scan.touch();
    app.store.put(scan)
}

/// The scan itself. Returns the line for the notification.
async fn scan_process(step: &StepCtx, scan_id: &str, net: &ScanNet) -> CoreResult<String> {
    let app = &step.app;
    let mut scan: CompanyScan = app.store.require(scan_id)?;
    let http = net.http.as_ref();

    step.activity("Finding the careers system").await;
    let site = careers::resolve(http, &scan.url).await?;
    scan.system = site.system();
    if scan.company.is_empty() {
        scan.company = rules::company_from_url(&scan.url, &site);
    }
    save(app, &mut scan)?;
    step.event(
        EventLevel::Info,
        "MESSAGE",
        format!(
            "{}'s careers site runs on {}",
            scan.company,
            scan.system.label()
        ),
    );

    let (truth, _mock) = steps::preflight_candidate(step, !scan.system.has_public_api()).await?;
    let settings = app.settings().await;
    if scan.filters.locations.is_empty() {
        scan.filters.locations =
            filter::default_locations(&truth, &settings.targeting.home_country);
    }
    let locations = scan.filters.locations.clone();

    // 1. List.
    app.agent
        .transition(AgentState::Discovering, &step.run_id)
        .await?;
    step.activity(&format!("Listing {} jobs", scan.company))
        .await;
    let (listed, total) = if scan.system.has_public_api() {
        let listing = careers::list_jobs(
            http,
            &site,
            &ListQuery {
                keywords: scan.filters.keywords.clone(),
                max_jobs: careers::MAX_LISTED,
                delay: net.delay,
            },
        )
        .await?;
        let total = listing.total.unwrap_or(listing.jobs.len() as u32);
        (listing.jobs, total)
    } else {
        let jobs = read_in_chrome(step, &truth, &scan, &site).await?;
        let total = jobs.len() as u32;
        (jobs, total)
    };
    scan.jobs_found = total.max(listed.len() as u32);
    step.event(
        EventLevel::Info,
        "MESSAGE",
        format!("{} listed {} jobs", scan.company, listed.len()),
    );

    // 2. Keep the ones in the chosen places, then set aside unrelated families.
    let mut placed: Vec<(usize, ListedJob)> = listed
        .into_iter()
        .filter_map(|j| filter::location_rank(&j, &locations).map(|r| (r, j)))
        .collect();
    scan.outside_locations = scan.jobs_found.saturating_sub(placed.len() as u32);
    placed.sort_by(|(ra, a), (rb, b)| ra.cmp(rb).then(b.posted_at.cmp(&a.posted_at)));
    let mut jobs: Vec<ScannedJob> = Vec::new();
    let mut to_read: Vec<ListedJob> = Vec::new();
    for (_, listed) in &placed {
        let mut job = rules::scanned_from(listed);
        if let Some(reason) = filter::unrelated_family(&job.title, &truth) {
            job.verdict = ScanVerdict::NotAFit;
            job.reason = Some(reason);
        } else if to_read.len() >= rules::MAX_SCORED {
            job.reason = Some(format!(
                "Not read: a scan reads at most {} jobs. Add keywords to narrow it.",
                rules::MAX_SCORED
            ));
        } else {
            to_read.push(listed.clone());
        }
        jobs.push(job);
    }
    scan.jobs = jobs;
    save(app, &mut scan)?;
    if to_read.is_empty() {
        return finish_scan(app, &mut scan, &locations, &settings.targeting);
    }

    // 3. Read each description.
    app.agent
        .transition(AgentState::Extracting, &step.run_id)
        .await?;
    for (i, listed) in to_read.iter().enumerate() {
        app.agent.checkpoint(&step.cancel).await?;
        step.activity(&format!(
            "Reading {} ({} of {})",
            listed.title,
            i + 1,
            to_read.len()
        ))
        .await;
        step.progress(((i + 1) * 40 / to_read.len()) as u8).await;
        let text = match careers::job_details(http, &site, listed).await {
            Ok(text) => text,
            Err(e) => {
                tracing::warn!(error = %e, job = %listed.id, "could not read a job's description");
                String::new()
            }
        };
        if let Some(job) = scan.jobs.iter_mut().find(|j| j.id == listed.id) {
            if text.trim().is_empty() {
                job.reason = Some("Couldn't read its description.".into());
            } else {
                job.description = text;
            }
        }
        if listed.description.is_none() {
            tokio::time::sleep(net.delay).await;
        }
    }
    save(app, &mut scan)?;

    // 4. Score, a few jobs per Claude call.
    app.agent
        .transition(AgentState::Analyzing, &step.run_id)
        .await?;
    let corpus = score::Corpus::from_truth(&truth);
    let readable: Vec<String> = scan
        .jobs
        .iter()
        .filter(|j| j.verdict == ScanVerdict::Unscored && !j.description.is_empty())
        .map(|j| j.id.clone())
        .collect();
    let batches: Vec<&[String]> = readable.chunks(rules::SCORE_BATCH).collect();
    for (b, ids) in batches.iter().enumerate() {
        app.agent.checkpoint(&step.cancel).await?;
        step.activity(&format!(
            "Checking {} jobs against your profile ({} of {})",
            scan.company,
            (b * rules::SCORE_BATCH + ids.len()).min(readable.len()),
            readable.len()
        ))
        .await;
        step.progress((40 + (b + 1) * 55 / batches.len()) as u8)
            .await;
        let batch_jobs: Vec<&ScannedJob> = ids
            .iter()
            .filter_map(|id| scan.jobs.iter().find(|j| &j.id == id))
            .collect();
        match score_batch(step, &truth, &scan.company, &batch_jobs, b).await {
            Ok(fits) => {
                for id in ids.iter() {
                    let Some(job) = scan.jobs.iter_mut().find(|j| &j.id == id) else {
                        continue;
                    };
                    match fits.iter().find(|f| f.job_id == *id) {
                        Some(fit) => score::grade(job, fit, &corpus),
                        None => job.reason = Some("Claude didn't score it.".into()),
                    }
                }
            }
            Err(e) if ends_the_scan(&e) => return Err(e),
            Err(e) => {
                step.event(
                    EventLevel::Warn,
                    "STEP_FAILED",
                    format!(
                        "Scoring failed for {} jobs: {}",
                        ids.len(),
                        e.user_message()
                    ),
                );
                for id in ids.iter() {
                    if let Some(job) = scan.jobs.iter_mut().find(|j| &j.id == id) {
                        job.reason = Some(format!("Couldn't be scored: {}", e.user_message()));
                    }
                }
            }
        }
        save(app, &mut scan)?;
    }
    finish_scan(app, &mut scan, &locations, &settings.targeting)
}

fn ends_the_scan(e: &CoreError) -> bool {
    matches!(
        e,
        CoreError::Cancelled
            | CoreError::ClaudeNotAuthenticated { .. }
            | CoreError::ClaudeCliUnavailable { .. }
    )
}

/// Abroad notes, the order, the final status and description sizes.
fn finish_scan(
    app: &AppContext,
    scan: &mut CompanyScan,
    locations: &[String],
    targeting: &crate::targeting::TargetingSettings,
) -> CoreResult<String> {
    for job in &mut scan.jobs {
        job.abroad = pack::abroad_note(job, targeting);
        job.description = truncate(&job.description, rules::DESCRIPTION_CHARS);
    }
    let rank = |j: &ScannedJob| {
        let listed = ListedJob {
            location: j.location.clone(),
            country: j.country.clone(),
            workplace: j.workplace.clone(),
            ..Default::default()
        };
        filter::location_rank(&listed, locations).unwrap_or(usize::MAX)
    };
    score::sort_jobs(&mut scan.jobs, rank);
    scan.status = ScanStatus::Scored;
    scan.error = None;
    save(app, scan)?;
    let fits = scan
        .jobs
        .iter()
        .filter(|j| j.verdict == ScanVerdict::Fit)
        .count();
    Ok(match fits {
        0 => format!("Company scan done: no role at {} fits yet", scan.company),
        1 => format!("Company scan done: 1 role at {} fits", scan.company),
        n => format!("Company scan done: {n} roles at {} fit", scan.company),
    })
}

async fn score_batch(
    step: &StepCtx,
    truth: &CandidateTruth,
    company: &str,
    jobs: &[&ScannedJob],
    index: usize,
) -> CoreResult<Vec<score::FitOut>> {
    let input: Vec<Value> = jobs
        .iter()
        .map(|j| {
            json!({
                "jobId": j.id,
                "title": j.title,
                "location": j.location,
                "workplace": j.workplace,
                "description": truncate(&j.description, rules::PROMPT_DESCRIPTION_CHARS),
            })
        })
        .collect();
    let mut req = step
        .request(
            &format!("company_fit:{}-{index}", slugify(company)),
            prompts::company_fit_prompt(truth, company, &input),
        )
        .await?;
    req.json_schema = Some(prompts::schemas::company_fit());
    req.max_turns = 4;
    req.mock_context = json!({
        "jobs": input,
        "candidateSkills": rules::all_skills(&truth.profile),
    });
    let resp = step.run_claude(req).await?;
    let out: score::FitBatch = steps::structured(&resp, "company fit")?;
    Ok(out.jobs)
}

/// A site with no public job API: Claude in Chrome reads the careers page,
/// read-only, the way the hunt's company-careers source does.
async fn read_in_chrome(
    step: &StepCtx,
    truth: &CandidateTruth,
    scan: &CompanyScan,
    site: &CareersSite,
) -> CoreResult<Vec<ListedJob>> {
    let settings = step.app.settings().await;
    let url = match site {
        CareersSite::Page { url, .. } => url.clone(),
        _ => scan.url.clone(),
    };
    let queries = if scan.filters.keywords.is_empty() {
        steps::build_queries(&truth.profile)
    } else {
        scan.filters.keywords.clone()
    };
    let remote = format!("{:?}", truth.profile.preferences.remote_preference).to_uppercase();
    let max_jobs = (rules::MAX_SCORED as u32).min(settings.max_jobs_per_source.max(10) * 2);
    let params = prompts::DiscoveryParams {
        source: crate::settings::COMPANY_CAREERS,
        queries: &queries,
        locations: &scan.filters.locations,
        remote_preference: &remote,
        recency_days: settings.recency_days.max(60),
        max_jobs,
        seen_urls: &[],
        careers_url: Some(&url),
        company: Some(&scan.company),
        telegram_channels: None,
        search_plan: None,
    };
    let mut req = step
        .request(
            &format!("discover:{}-scan", slugify(&scan.company)),
            prompts::discovery_prompt(&params),
        )
        .await?;
    req.chrome = true;
    req.allowed_tools = prompts::chrome_tools(false);
    req.json_schema = Some(prompts::schemas::discovery());
    req.max_turns = settings.claude.max_turns_browser;
    req.mock_context = json!({
        "source": crate::settings::COMPANY_CAREERS,
        "maxJobs": max_jobs,
        "seenUrls": [],
        "company": scan.company,
        "careersUrl": url,
    });
    let resp = step.run_claude(req).await?;
    #[derive(serde::Deserialize)]
    struct Out {
        #[serde(default)]
        jobs: Vec<DiscoveredJob>,
    }
    let out: Out = steps::structured(&resp, "careers page")?;
    Ok(out
        .jobs
        .into_iter()
        .filter(|j| !j.title.trim().is_empty())
        .map(|j| {
            let mut description = j.description.clone();
            for (head, list) in [
                ("Responsibilities", &j.responsibilities),
                ("Requirements", &j.requirements),
            ] {
                if !list.is_empty() {
                    description.push_str(&format!("\n\n{head}:\n- {}", list.join("\n- ")));
                }
            }
            ListedJob {
                id: j
                    .source_job_id
                    .clone()
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| {
                        j.url
                            .trim_end_matches('/')
                            .rsplit('/')
                            .next()
                            .unwrap_or("")
                            .to_string()
                    }),
                title: j.title,
                country: j
                    .location
                    .rsplit(',')
                    .next()
                    .map(|c| c.trim().to_string())
                    .unwrap_or_default(),
                location: j.location,
                posted_at: j.posted_at,
                workplace: j.remote,
                url: j.url,
                description: Some(description.trim().to_string()).filter(|d| !d.is_empty()),
                ..Default::default()
            }
        })
        .collect())
}

// ---- choosing and the referral pack ------------------------------------------------------

/// Save which jobs the user wants to be referred for.
pub fn choose_jobs(app: &AppContext, scan_id: &str, job_ids: &[String]) -> CoreResult<CompanyScan> {
    let mut scan: CompanyScan = app.store.require(scan_id)?;
    let mut chosen = Vec::new();
    for id in job_ids {
        if !scan.jobs.iter().any(|j| &j.id == id) {
            return Err(CoreError::Validation(format!(
                "Job {id} isn't in this scan."
            )));
        }
        if !chosen.contains(id) {
            chosen.push(id.clone());
        }
    }
    scan.chosen_ids = chosen;
    save(app, &mut scan)?;
    Ok(scan)
}

/// Save the note after the user edited it.
pub fn save_note(app: &AppContext, scan_id: &str, note: &str) -> CoreResult<CompanyScan> {
    let mut scan: CompanyScan = app.store.require(scan_id)?;
    let pack = scan
        .pack
        .as_mut()
        .ok_or_else(|| CoreError::Validation("Make the referral pack first.".into()))?;
    pack.note = note.trim().to_string();
    save(app, &mut scan)?;
    Ok(scan)
}

pub fn delete_scan(app: &AppContext, scan_id: &str) -> CoreResult<bool> {
    app.store.delete::<CompanyScan>(scan_id)
}

/// What the referral pack needs from the user.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct PackRequest {
    pub scan_id: String,
    /// One resume per job instead of one shared resume.
    pub per_job: bool,
    pub friend_name: Option<String>,
}

pub fn validate_pack(app: &AppContext, request: &PackRequest) -> CoreResult<()> {
    let scan: CompanyScan = app.store.require(&request.scan_id)?;
    if scan.chosen().is_empty() {
        return Err(CoreError::Validation(
            "Pick at least one job to be referred for.".into(),
        ));
    }
    if matches!(scan.status, ScanStatus::Running | ScanStatus::Failed) {
        return Err(CoreError::Validation(
            "This scan hasn't finished scoring.".into(),
        ));
    }
    Ok(())
}

/// Make the referral pack in the background.
pub async fn start_referral_pack(
    app: Arc<AppContext>,
    request: PackRequest,
) -> CoreResult<AgentRun> {
    validate_pack(&app, &request)?;
    let mut run = AgentRun::new(&app.user_id(), RunKind::ReferralPack, app.is_mock().await);
    run.sources = vec!["Company scan".into()];
    let cancel = app.agent.begin(&run).await?;
    let mut scan: CompanyScan = app.store.require(&request.scan_id)?;
    scan.status = ScanStatus::Packing;
    scan.error = None;
    save(&app, &mut scan)?;
    run.updated_at = now();
    app.store.put(&run)?;
    let run_id = run.id.clone();
    let app2 = app.clone();
    let task = tokio::spawn(async move {
        let step = StepCtx::new(app2.clone(), &run_id, cancel);
        let result = pack_process(&step, &request).await;
        finish(&app2, &run_id, &request.scan_id, result, "REFERRAL_PACK").await;
    });
    app.agent.set_task(task).await;
    Ok(run)
}

async fn pack_process(step: &StepCtx, request: &PackRequest) -> CoreResult<String> {
    let app = &step.app;
    let (truth, _) = steps::preflight_candidate(step, false).await?;
    app.agent
        .transition(AgentState::PreparingApplications, &step.run_id)
        .await?;
    let mut scan: CompanyScan = app.store.require(&request.scan_id)?;
    let settings = app.settings().await;
    let chosen: Vec<ScannedJob> = scan.chosen().into_iter().cloned().collect();
    let chosen_refs: Vec<&ScannedJob> = chosen.iter().collect();
    let friend = request
        .friend_name
        .clone()
        .map(|n| n.trim().to_string())
        .filter(|n| !n.is_empty());
    let mut pack = ReferralPack {
        note: pack::referral_note(
            &scan.company,
            friend.as_deref(),
            &truth.profile.personal.name,
            &chosen_refs,
        ),
        friend_name: friend,
        per_job: request.per_job,
        resumes: vec![],
        gaps: pack::gap_links(&chosen_refs),
        problems: vec![],
        created_at: now(),
    };
    // Show the note and gaps at once; the resumes follow.
    scan.pack = Some(pack.clone());
    save(app, &mut scan)?;

    let groups = pack::resume_groups(&chosen_refs, request.per_job, &settings.targeting);
    for (i, (abroad, ids)) in groups.iter().enumerate() {
        app.agent.checkpoint(&step.cancel).await?;
        step.progress(((i * 100) / groups.len().max(1)) as u8).await;
        let jobs: Vec<&ScannedJob> = ids
            .iter()
            .filter_map(|id| chosen.iter().find(|j| &j.id == id))
            .collect();
        let (job, analysis) =
            shortlist_job(&scan, &jobs, abroad.as_deref(), &settings.targeting, i);
        let label = if jobs.len() == 1 {
            jobs[0].title.clone()
        } else {
            format!("Shared resume for {} roles", jobs.len())
        };
        let label = match abroad {
            Some(c) => format!("{label} ({c})"),
            None => label,
        };
        match steps::generate_resume(step, &truth, &job, Some(&analysis)).await {
            Ok(generated) => pack.resumes.push(PackResume {
                resume_id: generated.resume.id.clone(),
                job_ids: ids.clone(),
                label,
                pdf_path: generated.resume.pdf_path.clone(),
                docx_path: generated.resume.docx_path.clone(),
            }),
            Err(CoreError::Cancelled) => return Err(CoreError::Cancelled),
            Err(e) if ends_the_scan(&e) => return Err(e),
            Err(e) => pack.problems.push(format!("{label}: {}", e.user_message())),
        }
        let mut latest: CompanyScan = app.store.require(&request.scan_id)?;
        // Keep a note the user edited meanwhile.
        if let Some(existing) = &latest.pack {
            pack.note = existing.note.clone();
        }
        latest.pack = Some(pack.clone());
        save(app, &mut latest)?;
        scan = latest;
    }
    if pack.resumes.is_empty() {
        return Err(CoreError::DocumentGeneration(
            pack.problems
                .first()
                .cloned()
                .unwrap_or_else(|| "no resume was made".into()),
        ));
    }
    scan.status = ScanStatus::Ready;
    save(app, &mut scan)?;
    Ok(format!("Referral pack ready for {}", scan.company))
}

/// The chosen jobs as one in-memory job for the resume writer, never saved:
/// their descriptions together, and only requirements the checks found met
/// (or partly met) as keywords, so the resume can't be steered towards
/// skills the candidate lacks.
fn shortlist_job(
    scan: &CompanyScan,
    jobs: &[&ScannedJob],
    abroad: Option<&str>,
    targeting: &crate::targeting::TargetingSettings,
    index: usize,
) -> (Job, JobAnalysis) {
    let title = if jobs.len() == 1 {
        jobs[0].title.clone()
    } else {
        format!(
            "{} roles: {}",
            jobs.len(),
            truncate(
                &jobs
                    .iter()
                    .map(|j| j.title.as_str())
                    .collect::<Vec<_>>()
                    .join("; "),
                140
            )
        )
    };
    let mut job = Job::new(
        &scan.user_id,
        "Company scan",
        &jobs.first().map(|j| j.url.clone()).unwrap_or_default(),
        &scan.company,
        &title,
    );
    job.id = format!("scan-{}-{index}", scan.id);
    job.location = jobs.first().map(|j| j.location.clone()).unwrap_or_default();
    let per_job = (8_500 / jobs.len().max(1)).max(1_200);
    let mut description = String::new();
    if let Some(country) = abroad {
        description.push_str(&format!(
            "Where the candidate is: lives in {} and would need visa sponsorship to work in {country}.\n\n",
            targeting.home_country
        ));
    }
    for j in jobs {
        description.push_str(&format!(
            "## {} (Job ID {}, {})\n{}\n\n",
            j.title,
            j.id,
            j.location,
            truncate(&j.description, per_job)
        ));
    }
    job.description = description.trim().to_string();
    let mut met: Vec<String> = Vec::new();
    let mut must: Vec<String> = Vec::new();
    for j in jobs {
        for r in &j.requirements {
            if r.status != RequirementStatus::NotMet && !met.contains(&r.text) {
                met.push(r.text.clone());
            }
            if r.must_have && !must.contains(&r.text) {
                must.push(r.text.clone());
            }
        }
    }
    job.requirements = must.clone();
    job.skills = met.clone();
    job.details_complete = true;
    let gaps: Vec<String> = pack::gap_links(jobs).into_iter().map(|g| g.gap).collect();
    let ts = now();
    let target = abroad.map(|country| crate::targeting::JobTarget {
        group: Some(crate::targeting::JobGroup::Relocation),
        country: country.to_string(),
        decision: crate::targeting::TargetDecision::Review,
        reason: "Company scan: a job abroad".into(),
        sponsorship: crate::targeting::Sponsorship::Unstated,
        sponsor_register: None,
        evidence: String::new(),
    });
    let analysis = JobAnalysis {
        id: format!("scan-analysis-{}-{index}", scan.id),
        job_id: job.id.clone(),
        user_id: scan.user_id.clone(),
        relevant: true,
        match_score: jobs.iter().filter_map(|j| j.score).max().unwrap_or(0),
        matched_skills: met.clone(),
        missing_skills: gaps,
        required_experience_met: true,
        seniority_match: true,
        location_match: true,
        employment_type_match: true,
        salary_assessment: String::new(),
        required_qualifications: must,
        nice_to_have: vec![],
        concerns: vec![],
        important_keywords: met,
        summary: format!(
            "One resume for {} role(s) at {}, for a referral. Use only the candidate's own facts.",
            jobs.len(),
            scan.company
        ),
        target,
        run_id: None,
        created_at: ts,
        updated_at: ts,
    };
    (job, analysis)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::careers::testing::FixtureHttp;

    const PAGE: &str = r#"<html><body data-apibaseurl="https://acme.fa.ocs.oraclecloud.com:443" data-sitenumber="CX_1">Careers</body></html>"#;

    fn listing() -> String {
        json!({
            "items": [{
                "TotalJobsCount": 4,
                "requisitionList": [
                    { "Id": "101", "Title": "Senior Software Engineer - Node.js", "PrimaryLocation": "Bengaluru, Karnataka, India", "PrimaryLocationCountry": "IN", "PostedDate": "2026-12-20", "WorkplaceType": "Hybrid" },
                    { "Id": "102", "Title": "Software Engineer - .NET", "PrimaryLocation": "Hyderabad, Telangana, India", "PrimaryLocationCountry": "IN", "PostedDate": "2026-12-18" },
                    { "Id": "103", "Title": "Embedded Firmware Engineer", "PrimaryLocation": "Bengaluru, Karnataka, India", "PrimaryLocationCountry": "IN", "PostedDate": "2026-12-19" },
                    { "Id": "104", "Title": "Full Stack Developer", "PrimaryLocation": "Atlanta, Georgia, United States", "PrimaryLocationCountry": "US", "PostedDate": "2026-12-21" }
                ]
            }]
        })
        .to_string()
    }

    fn detail(id: &str, text: &str) -> String {
        json!({ "items": [{ "Id": id, "ExternalDescriptionStr": format!("<p>{text}</p>"), "ExternalQualificationsStr": "<ul><li>3+ years</li></ul>" }] })
            .to_string()
    }

    fn net() -> ScanNet {
        let http = FixtureHttp::new()
            // The careers domain itself has no API (Honeywell's ends on an error page).
            .status("GET", "careers.acme.test/hcmRestApi", 404)
            .get("careers.acme.test/en/sites/Acme", PAGE)
            .get(
                "oraclecloud.com/hcmRestApi/resources/latest/recruitingCEJobRequisitions?",
                &listing(),
            )
            .get(
                "oraclecloud.com/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22101%22",
                &detail("101", "Build REST APIs in Node.js"),
            )
            .get(
                "oraclecloud.com/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22102%22",
                &detail("102", "Build Web APIs in C# and .NET"),
            );
        ScanNet {
            http: Arc::new(http),
            delay: Duration::ZERO,
        }
    }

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

    async fn context() -> (tempfile::TempDir, Arc<AppContext>) {
        let dir = tempfile::tempdir().unwrap();
        let ctx = AppContext::init_mock(dir.path().join("data"))
            .await
            .unwrap();
        let fixture = crate::claude::MockClaudeRunner::fixture_candidate();
        let mut profile: CandidateProfile =
            serde_json::from_value(fixture["profile"].clone()).unwrap();
        profile.user_id = LOCAL_USER_ID.into();
        ctx.save_profile(profile).unwrap();
        for e in fixture["experiences"].as_array().unwrap() {
            let mut e: Experience = serde_json::from_value(e.clone()).unwrap();
            e.user_id = LOCAL_USER_ID.into();
            ctx.save_experience(e).unwrap();
        }
        (dir, ctx)
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_scan_scores_honestly_and_never_applies() {
        let (_dir, ctx) = context().await;
        let run = start_company_scan_with(
            ctx.clone(),
            ScanRequest {
                url: "https://careers.acme.test/en/sites/Acme".into(),
                locations: vec!["Bengaluru".into(), "India".into()],
                ..Default::default()
            },
            net(),
        )
        .await
        .unwrap();
        assert_eq!(run.kind, RunKind::CompanyScan);
        wait_idle(&ctx).await;

        let scans = ctx.store.list::<CompanyScan>().unwrap();
        assert_eq!(scans.len(), 1);
        let scan = &scans[0];
        assert_eq!(scan.status, ScanStatus::Scored, "{:?}", scan.error);
        assert_eq!(scan.system, CareersSystem::Oracle);
        assert_eq!(scan.company, "Acme");
        assert_eq!(scan.jobs_found, 4);
        // Atlanta is in none of the chosen places.
        assert_eq!(scan.outside_locations, 1);
        assert!(scan.jobs.iter().all(|j| j.id != "104"));
        let firmware = scan.jobs.iter().find(|j| j.id == "103").unwrap();
        assert_eq!(firmware.verdict, ScanVerdict::NotAFit);
        assert!(firmware.reason.as_deref().unwrap().contains("embedded"));
        // The Node.js role leads; .NET (not in the profile) is never "met".
        assert_eq!(scan.jobs[0].id, "101");
        let dotnet = scan.jobs.iter().find(|j| j.id == "102").unwrap();
        assert!(dotnet.score.unwrap() < scan.jobs[0].score.unwrap());
        for r in &dotnet.requirements {
            if r.text.contains(".NET") || r.text.contains("C#") {
                assert_ne!(r.status, RequirementStatus::Met, "{r:?}");
            }
        }
        assert!(scan.jobs[0].url.ends_with("/job/101"));

        // Choose and pack: a note, gaps and a resume, and still nothing applied.
        choose_jobs(&ctx, &scan.id, &["101".into(), "102".into()]).unwrap();
        start_referral_pack(
            ctx.clone(),
            PackRequest {
                scan_id: scan.id.clone(),
                per_job: false,
                friend_name: Some("Asha".into()),
            },
        )
        .await
        .unwrap();
        wait_idle(&ctx).await;
        let scan: CompanyScan = ctx.store.require(&scan.id).unwrap();
        assert_eq!(scan.status, ScanStatus::Ready, "{:?}", scan.error);
        let pack = scan.pack.unwrap();
        assert!(pack.note.starts_with("Hi Asha,"));
        assert!(pack.note.contains("Job ID 101"));
        assert_eq!(pack.resumes.len(), 1);
        assert_eq!(pack.resumes[0].job_ids, vec!["101", "102"]);
        assert!(pack
            .gaps
            .iter()
            .any(|g| g.plugin_id.as_deref() == Some("dotnet")));

        assert!(ctx.store.list::<Application>().unwrap().is_empty());
        assert!(ctx.store.list::<Job>().unwrap().is_empty());
        assert!(ctx.store.list::<QueuedTask>().unwrap().is_empty());
        let runs = ctx.store.list::<AgentRun>().unwrap();
        assert!(runs
            .iter()
            .all(|r| matches!(r.kind, RunKind::CompanyScan | RunKind::ReferralPack)));
    }

    #[tokio::test]
    async fn bad_links_and_empty_choices_are_refused() {
        let (_dir, ctx) = context().await;
        assert!(start_company_scan_with(
            ctx.clone(),
            ScanRequest {
                url: "not a link".into(),
                ..Default::default()
            },
            net(),
        )
        .await
        .is_err());
        let mut scan = CompanyScan::new(LOCAL_USER_ID, "https://x.test", "X", CareersSystem::Other);
        scan.status = ScanStatus::Scored;
        ctx.store.put(&scan).unwrap();
        assert!(validate_pack(
            &ctx,
            &PackRequest {
                scan_id: scan.id.clone(),
                ..Default::default()
            }
        )
        .is_err());
        assert!(choose_jobs(&ctx, &scan.id, &["nope".into()]).is_err());
    }
}
