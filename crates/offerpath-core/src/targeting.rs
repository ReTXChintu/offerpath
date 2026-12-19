//! Where the candidate wants to work: at home, remotely for companies
//! abroad, or abroad with a sponsored visa (user decision, 2026-12-19).
//!
//! Claude reads what a posting says (which country, who it accepts, whether
//! it sponsors, what it pays); the rules here decide what happens to it, so
//! a job is dropped, held, left for review or cleared for auto-apply the
//! same way every time. The same module keeps answers that are only true in
//! one country (visa, work permit, pay) away from jobs in another.

use std::collections::VecDeque;

use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::domain::{AnswerRecord, Job, JobAnalysis};
use crate::util::slugify;

/// One country the candidate would move to with a sponsored visa.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RelocationCountry {
    pub country: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    /// Lowest pay a sponsored job there must offer, in `currency` per
    /// `period`. 0 = no check. The rules change every year, so the user can
    /// edit it.
    #[serde(default)]
    pub minimum_pay: f64,
    #[serde(default)]
    pub currency: String,
    /// "YEAR" or "MONTH".
    #[serde(default = "default_period")]
    pub period: String,
    /// What to answer when a form asks for the expected pay, same currency
    /// and period. Empty = the apply run stops and asks.
    #[serde(default)]
    pub expected_pay: Option<f64>,
}

impl RelocationCountry {
    fn minimum_per_year(&self) -> f64 {
        per_year(self.minimum_pay, &self.period).unwrap_or(0.0)
    }
}

/// How the prepared (and auto-applied) applications are split, in percent.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GroupShares {
    pub remote_abroad: u32,
    pub relocation: u32,
    pub home: u32,
}

impl Default for GroupShares {
    fn default() -> Self {
        Self {
            remote_abroad: 40,
            relocation: 35,
            home: 25,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TargetingSettings {
    /// Off: every search uses the profile's preferred locations only.
    #[serde(default)]
    pub enabled: bool,
    /// Where the candidate lives and works from.
    #[serde(default = "default_home")]
    pub home_country: String,
    /// Countries the candidate may work in without a sponsored visa. Answers
    /// about work permits are derived from this list.
    #[serde(default = "default_work_rights")]
    pub work_rights: Vec<String>,
    #[serde(default = "default_true")]
    pub home: bool,
    /// Remote jobs at companies abroad that accept people in `home_country`.
    #[serde(default = "default_true")]
    pub remote_abroad: bool,
    #[serde(default = "default_remote_regions")]
    pub remote_regions: Vec<String>,
    /// Expected yearly pay in USD for remote jobs abroad. Empty = ask.
    #[serde(default)]
    pub remote_expected_pay_usd: Option<f64>,
    /// Jobs abroad that need a sponsored visa.
    #[serde(default = "default_true")]
    pub relocation: bool,
    #[serde(default = "default_relocation_countries")]
    pub relocation_countries: Vec<RelocationCountry>,
    #[serde(default)]
    pub shares: GroupShares,
}

fn default_true() -> bool {
    true
}
fn default_period() -> String {
    "YEAR".into()
}
fn default_home() -> String {
    "India".into()
}
fn default_work_rights() -> Vec<String> {
    vec![default_home()]
}
fn default_remote_regions() -> Vec<String> {
    [
        "United States",
        "European Union",
        "United Kingdom",
        "Australia",
    ]
    .map(String::from)
    .to_vec()
}

/// Minimum pay for the usual sponsored work visas, as published for 2027
/// (Germany, Netherlands) and 2026 (the rest). Germany is the reduced rate
/// for IT, the Netherlands the rate below age 30, the UK 70% of the £54,700
/// developer rate, which applies below age 26 (£54,700 from 26). The US starts
/// off: its work visa is a lottery that few employers enter for junior staff.
pub const DEFAULT_RELOCATION: &[(&str, bool, f64, &str, &str)] = &[
    ("Germany", true, 48_109.0, "EUR", "YEAR"),
    ("Netherlands", true, 4_523.0, "EUR", "MONTH"),
    ("Ireland", true, 40_904.0, "EUR", "YEAR"),
    ("United Kingdom", true, 38_290.0, "GBP", "YEAR"),
    ("Australia", true, 79_499.0, "AUD", "YEAR"),
    ("United States", false, 0.0, "USD", "YEAR"),
];

fn default_relocation_countries() -> Vec<RelocationCountry> {
    DEFAULT_RELOCATION
        .iter()
        .map(
            |(country, enabled, pay, currency, period)| RelocationCountry {
                country: country.to_string(),
                enabled: *enabled,
                minimum_pay: *pay,
                currency: currency.to_string(),
                period: period.to_string(),
                expected_pay: None,
            },
        )
        .collect()
}

impl Default for TargetingSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            home_country: default_home(),
            work_rights: default_work_rights(),
            home: true,
            remote_abroad: true,
            remote_regions: default_remote_regions(),
            remote_expected_pay_usd: None,
            relocation: true,
            relocation_countries: default_relocation_countries(),
            shares: GroupShares::default(),
        }
    }
}

impl TargetingSettings {
    pub fn may_work_in(&self, country: &str) -> bool {
        same_country(country, &self.home_country)
            || self.work_rights.iter().any(|c| same_country(c, country))
    }

    pub fn relocation_country(&self, country: &str) -> Option<&RelocationCountry> {
        self.relocation_countries
            .iter()
            .find(|c| c.enabled && same_country(&c.country, country))
    }

    pub fn active(&self, group: JobGroup) -> bool {
        match group {
            JobGroup::Home => self.home,
            JobGroup::RemoteAbroad => self.remote_abroad,
            JobGroup::Relocation => {
                self.relocation && self.relocation_countries.iter().any(|c| c.enabled)
            }
        }
    }

    pub fn share(&self, group: JobGroup) -> u32 {
        if !self.active(group) {
            return 0;
        }
        match group {
            JobGroup::Home => self.shares.home,
            JobGroup::RemoteAbroad => self.shares.remote_abroad,
            JobGroup::Relocation => self.shares.relocation,
        }
        .min(100)
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum JobGroup {
    RemoteAbroad,
    Relocation,
    Home,
}

impl JobGroup {
    pub const ALL: [JobGroup; 3] = [JobGroup::RemoteAbroad, JobGroup::Relocation, JobGroup::Home];
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Openness {
    Yes,
    No,
    #[default]
    Unclear,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Sponsorship {
    Offered,
    NotOffered,
    #[default]
    Unstated,
}

/// Whether an employer is on a government's public list of visa sponsors.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RegisterMatch {
    Listed,
    /// A listed name starts with the employer's name ("Monzo" / "Monzo Bank
    /// Limited"): probably the same company.
    Possible,
    NotFound,
}

/// What a posting says about who it hires, as Claude read it.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TargetAssessment {
    #[serde(default)]
    pub group: Option<JobGroup>,
    /// The country the job is in or, for a remote job, the employer's.
    #[serde(default)]
    pub country: String,
    /// Does it accept someone living in the candidate's home country (for
    /// relocation: someone who would move from there)?
    #[serde(default)]
    pub open_to_candidate: Openness,
    #[serde(default)]
    pub sponsorship: Sponsorship,
    /// The posting's own words behind the two fields above.
    #[serde(default)]
    pub evidence: String,
    #[serde(default)]
    pub pay_maximum: Option<f64>,
    #[serde(default)]
    pub pay_currency: String,
    /// "YEAR" or "MONTH"; anything else is not compared.
    #[serde(default)]
    pub pay_period: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TargetDecision {
    /// Open to the candidate: may be auto-applied to.
    Go,
    /// Prepared, but always waits for the user.
    Review,
    /// Kept in Jobs, not prepared by itself.
    Hold,
    /// Can't work out: not relevant.
    Drop,
}

/// Where a job stands against [`TargetingSettings`].
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct JobTarget {
    pub group: Option<JobGroup>,
    #[serde(default)]
    pub country: String,
    pub decision: TargetDecision,
    /// Why, in plain language.
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub sponsorship: Sponsorship,
    #[serde(default)]
    pub sponsor_register: Option<RegisterMatch>,
    #[serde(default)]
    pub evidence: String,
}

/// The rules. `register` is `None` when the country has no public list, or
/// it could not be read.
pub fn decide(
    settings: &TargetingSettings,
    found: Option<&TargetAssessment>,
    register: Option<RegisterMatch>,
) -> JobTarget {
    let empty = TargetAssessment::default();
    let a = found.unwrap_or(&empty);
    let country = canonical_country(&a.country);
    // Countries decide the group, whatever it was called: a job where the
    // candidate may already work is never "relocation", and an on-site job
    // elsewhere is never "home".
    let group = match a.group {
        Some(JobGroup::Relocation) if settings.may_work_in(&country) => Some(JobGroup::Home),
        Some(JobGroup::Home) if !country.is_empty() && !settings.may_work_in(&country) => {
            Some(JobGroup::Relocation)
        }
        g => g,
    };
    let (decision, reason) = judge(settings, a, group, &country, register);
    JobTarget {
        group,
        country,
        decision,
        reason,
        sponsorship: a.sponsorship,
        sponsor_register: register,
        evidence: a.evidence.trim().to_string(),
    }
}

fn judge(
    settings: &TargetingSettings,
    a: &TargetAssessment,
    group: Option<JobGroup>,
    country: &str,
    register: Option<RegisterMatch>,
) -> (TargetDecision, String) {
    use TargetDecision::*;
    let home = &settings.home_country;
    let Some(group) = group else {
        return (
            Review,
            "The posting doesn't make clear which country it hires in; check before applying."
                .into(),
        );
    };
    if country.is_empty() && group != JobGroup::RemoteAbroad {
        return (
            Review,
            "The posting doesn't name its country; check before applying.".into(),
        );
    }
    if a.open_to_candidate == Openness::No {
        return (
            Drop,
            match group {
                JobGroup::Relocation => {
                    format!(
                        "Only for people who can already work in {}.",
                        in_text(country)
                    )
                }
                _ => format!("Doesn't accept people living in {home}."),
            },
        );
    }
    match group {
        JobGroup::Home if !settings.home => (
            Hold,
            format!("Jobs in {home} are switched off in Settings."),
        ),
        JobGroup::Home => (Go, String::new()),
        JobGroup::RemoteAbroad if !settings.remote_abroad => (
            Hold,
            "Remote jobs abroad are switched off in Settings.".into(),
        ),
        JobGroup::RemoteAbroad if a.open_to_candidate == Openness::Yes => {
            (Go, format!("Remote, and open to people in {home}."))
        }
        JobGroup::RemoteAbroad => (
            Review,
            format!("Remote, but the posting doesn't say whether it hires in {home}."),
        ),
        JobGroup::Relocation => judge_relocation(settings, a, country, register),
    }
}

fn judge_relocation(
    settings: &TargetingSettings,
    a: &TargetAssessment,
    country: &str,
    register: Option<RegisterMatch>,
) -> (TargetDecision, String) {
    use TargetDecision::*;
    let target = settings
        .relocation_country(country)
        .filter(|_| settings.relocation);
    let Some(target) = target else {
        return (
            Drop,
            format!(
                "On-site in {}, which isn't a country you'd move to (Settings > Where to work).",
                in_text(country)
            ),
        );
    };
    if a.sponsorship == Sponsorship::NotOffered {
        return (
            Drop,
            format!("No visa sponsorship for {}.", in_text(country)),
        );
    }
    let minimum = target.minimum_per_year();
    let offered = a
        .pay_maximum
        .filter(|_| {
            a.pay_currency
                .trim()
                .eq_ignore_ascii_case(target.currency.trim())
        })
        .and_then(|p| per_year(p, &a.pay_period));
    if let Some(offered) = offered.filter(|o| minimum > 0.0 && *o > 0.0 && *o < minimum) {
        return (
            Drop,
            format!(
                "Pays at most {} {offered:.0} a year, below the {minimum:.0} a sponsored visa for {} needs.",
                target.currency,
                in_text(country)
            ),
        );
    }
    let place = in_text(country);
    let on_list = format!("the public list of visa sponsors for {place}");
    match (a.sponsorship, register) {
        (Sponsorship::Offered, Some(RegisterMatch::NotFound)) => (
            Review,
            format!("Says it sponsors visas, but the employer isn't on {on_list}; check the company name."),
        ),
        (Sponsorship::Offered, _) => (Go, format!("Offers visa sponsorship for {place}.")),
        (_, Some(RegisterMatch::Listed)) => (
            Review,
            format!("The posting doesn't mention sponsorship, but the employer is on {on_list}."),
        ),
        (_, Some(RegisterMatch::Possible)) => (
            Review,
            format!("The posting doesn't mention sponsorship. A company with a similar name is on {on_list}."),
        ),
        (_, Some(RegisterMatch::NotFound)) => (
            Hold,
            format!("The posting doesn't mention sponsorship, and the employer isn't on {on_list}."),
        ),
        (_, None) => (
            Review,
            format!("The posting doesn't say whether it sponsors a visa for {place}."),
        ),
    }
}

impl JobTarget {
    /// Write the outcome onto the analysis, where every app shows it.
    pub fn apply_to(self, analysis: &mut JobAnalysis) {
        match self.decision {
            TargetDecision::Drop => {
                analysis.relevant = false;
                analysis.location_match = false;
            }
            TargetDecision::Go => analysis.location_match = true,
            TargetDecision::Review | TargetDecision::Hold => {}
        }
        if self.decision != TargetDecision::Go && !self.reason.is_empty() {
            analysis.concerns.insert(0, self.reason.clone());
        }
        analysis.target = Some(self);
    }
}

/// May a hunt prepare an application for it without being asked?
pub fn prepared_by_hunt(analysis: &JobAnalysis) -> bool {
    !matches!(
        analysis.target.as_ref().map(|t| t.decision),
        Some(TargetDecision::Hold | TargetDecision::Drop)
    )
}

pub fn group_of(analysis: &JobAnalysis) -> JobGroup {
    analysis
        .target
        .as_ref()
        .and_then(|t| t.group)
        .unwrap_or(JobGroup::Home)
}

/// Order `candidates` (best first) so every stretch of the list follows the
/// shares: a daily or per-run limit then cuts all groups alike. A group
/// with too few jobs leaves its places to the others.
pub fn mix_by_share<T>(
    settings: &TargetingSettings,
    candidates: Vec<T>,
    group_of: impl Fn(&T) -> JobGroup,
) -> Vec<T> {
    if !settings.enabled {
        return candidates;
    }
    struct Queue<T> {
        share: u32,
        taken: u32,
        jobs: VecDeque<T>,
    }
    impl<T> Queue<T> {
        /// Lowest goes next. A share of 0 only fills what the others leave.
        fn due(&self) -> f64 {
            if self.share == 0 {
                f64::INFINITY
            } else {
                f64::from(self.taken + 1) / f64::from(self.share)
            }
        }
    }
    let mut queues: Vec<Queue<T>> = JobGroup::ALL
        .iter()
        .map(|g| Queue {
            share: settings.share(*g),
            taken: 0,
            jobs: VecDeque::new(),
        })
        .collect();
    let total = candidates.len();
    for c in candidates {
        let group = group_of(&c);
        if let Some(i) = JobGroup::ALL.iter().position(|g| *g == group) {
            queues[i].jobs.push_back(c);
        }
    }
    let mut out = Vec::with_capacity(total);
    while let Some(q) = queues
        .iter_mut()
        .filter(|q| !q.jobs.is_empty())
        .min_by(|a, b| a.due().total_cmp(&b.due()))
    {
        q.taken += 1;
        out.extend(q.jobs.pop_front());
    }
    out
}

// ---- discovery ----------------------------------------------------------------

/// Which groups a job site is worth searching for.
fn source_groups(source: &str) -> &'static [JobGroup] {
    use JobGroup::*;
    match source.to_lowercase().as_str() {
        "naukri" | "hirist" | "instahyre" | "foundit" | "cutshort" => &[Home],
        "we work remotely" | "himalayas" => &[RemoteAbroad],
        "welcome to the jungle" => &[RemoteAbroad, Relocation],
        "telegram" | "linkedin posts" => &[RemoteAbroad, Home],
        "company careers" => &[Relocation, Home],
        _ => &[RemoteAbroad, Relocation, Home],
    }
}

/// What to search one site for: `[{group, locations, maxJobs, ...}]`. Empty
/// when none of the groups it covers is on.
pub fn search_plan(
    settings: &TargetingSettings,
    source: &str,
    home_locations: &[String],
    max_jobs: u32,
) -> Vec<Value> {
    let groups: Vec<JobGroup> = source_groups(source)
        .iter()
        .copied()
        .filter(|g| settings.active(*g))
        .collect();
    let total: u32 = groups.iter().map(|g| settings.share(*g).max(1)).sum();
    groups
        .iter()
        .map(|g| {
            let share = settings.share(*g).max(1);
            let locations: Vec<String> = match g {
                JobGroup::Home => home_locations.to_vec(),
                JobGroup::RemoteAbroad => settings.remote_regions.clone(),
                JobGroup::Relocation => settings
                    .relocation_countries
                    .iter()
                    .filter(|c| c.enabled)
                    .map(|c| c.country.clone())
                    .collect(),
            };
            json!({
                "group": g,
                "locations": locations,
                "mustAccept": (*g == JobGroup::RemoteAbroad).then(|| settings.home_country.clone()),
                "needsSponsorship": *g == JobGroup::Relocation,
                "maxJobs": max_jobs.saturating_mul(share).div_ceil(total).max(1),
            })
        })
        .collect()
}

/// How one entry of [`search_plan`] is called in the activity log.
pub fn group_label(part: &Value) -> &'static str {
    match part["group"].as_str() {
        Some("REMOTE_ABROAD") => "remote abroad",
        Some("RELOCATION") => "relocation",
        _ => "at home",
    }
}

/// What the analysis prompt needs to judge the groups.
pub fn for_analysis(settings: &TargetingSettings) -> Value {
    let relocation: Vec<&String> = settings
        .relocation_countries
        .iter()
        .filter(|c| c.enabled && settings.relocation)
        .map(|c| &c.country)
        .collect();
    json!({
        "homeCountry": settings.home_country,
        "mayWorkInWithoutSponsorship": settings.work_rights,
        "remoteRegions": settings.remote_regions,
        "relocationCountries": relocation,
    })
}

/// What a job-site profile says about working abroad, while that is on.
pub fn for_job_sites(settings: &TargetingSettings) -> Option<Value> {
    if !settings.enabled {
        return None;
    }
    let mut out = json!({
        "livesIn": settings.home_country,
        "mayWorkInWithoutSponsorship": settings.work_rights,
    });
    if settings.remote_abroad {
        out["remoteForCompaniesIn"] = json!(settings.remote_regions);
        out["expectedPayRemoteUsdPerYear"] = json!(settings.remote_expected_pay_usd);
    }
    if settings.active(JobGroup::Relocation) {
        out["wouldMoveTo"] = settings
            .relocation_countries
            .iter()
            .filter(|c| c.enabled)
            .map(|c| {
                json!({
                    "country": c.country,
                    "needsSponsoredVisa": !settings.may_work_in(&c.country),
                    "expectedPay": c.expected_pay,
                    "currency": c.currency,
                    "period": c.period,
                })
            })
            .collect();
    }
    Some(out)
}

/// What the documents for a job abroad say about where the candidate is.
pub fn for_documents(settings: &TargetingSettings, target: Option<&JobTarget>) -> Option<Value> {
    if !settings.enabled {
        return None;
    }
    let target = target?;
    let group = target.group?;
    let home = in_text(&settings.home_country);
    let country = in_text(&target.country);
    let facts = match group {
        JobGroup::Home => return None,
        JobGroup::RemoteAbroad => {
            vec![format!(
                "Lives in {home} and would work remotely from there."
            )]
        }
        JobGroup::Relocation => vec![
            format!("Lives in {home} and is open to relocating to {country}."),
            format!("Needs visa sponsorship to work in {country}."),
        ],
    };
    Some(json!({ "group": group, "jobCountry": target.country, "facts": facts }))
}

// ---- answers --------------------------------------------------------------------

/// Category prefix of answers saved for one country only.
pub const ABROAD_PREFIX: &str = "abroad:";

/// Questions whose true answer depends on the country of the job.
static COUNTRY_DEPENDENT: Lazy<Regex> = Lazy::new(|| {
    Regex::new(
        r"(?ix)
        visa | sponsor | residence\s+permit | unrestricted
        | work\s*(permit|authori[sz]ation|eligib) | authori[sz]ed\s+to\s+work
        | \b(eligib\w*|legal\w*|rights?|allowed|permitted|entitled)\b.{0,30}\bwork
        | salary | \bctc\b | compensation | remuneration
        | \bpay\b | \bwages?\b | \b(hourly|daily|day)\s+rate
        ",
    )
    .expect("country-dependent pattern")
});

pub fn is_country_dependent(question: &str) -> bool {
    COUNTRY_DEPENDENT.is_match(question)
}

/// Whose answers fit a job: the home ones, one country abroad's, or nobody
/// knows (then nothing country-dependent is answered).
#[derive(Debug, Clone, PartialEq)]
pub enum AnswerScope {
    Home,
    Abroad { country: String, group: JobGroup },
    Unknown,
}

pub fn answer_scope(
    settings: &TargetingSettings,
    home_locations: &[String],
    job: &Job,
    target: Option<&JobTarget>,
) -> AnswerScope {
    if !settings.enabled {
        return AnswerScope::Home;
    }
    if let Some(t) = target {
        return match t.group {
            _ if t.country.is_empty() => AnswerScope::Unknown,
            Some(JobGroup::Home) => AnswerScope::Home,
            Some(group) => AnswerScope::Abroad {
                country: t.country.clone(),
                group,
            },
            None => AnswerScope::Unknown,
        };
    }
    // Found before targeting was switched on: only the location tells.
    let location = job.location.to_lowercase();
    let at_home = std::iter::once(&settings.home_country)
        .chain(home_locations)
        .map(|l| l.trim().to_lowercase())
        .filter(|l| !l.is_empty() && l != "remote" && l != "anywhere")
        .any(|l| location.contains(&l));
    if at_home {
        AnswerScope::Home
    } else {
        AnswerScope::Unknown
    }
}

/// The saved answers that are true for a job in `scope`, plus the ones that
/// follow from the settings (work permit, sponsorship, expected pay).
pub fn answers_in_scope(
    settings: &TargetingSettings,
    records: &[AnswerRecord],
    scope: &AnswerScope,
) -> Vec<AnswerRecord> {
    let own = match scope {
        AnswerScope::Abroad { country, .. } => Some(abroad_category(country)),
        _ => None,
    };
    let mut out: Vec<AnswerRecord> = records
        .iter()
        .filter(|r| {
            if r.category.starts_with(ABROAD_PREFIX) {
                return own.as_deref() == Some(r.category.as_str());
            }
            *scope == AnswerScope::Home || !is_country_dependent(&r.question)
        })
        .cloned()
        .collect();
    if let AnswerScope::Abroad { country, group } = scope {
        let user = records
            .first()
            .map(|r| r.user_id.clone())
            .unwrap_or_default();
        for (q, a) in derived_answers(settings, country, *group) {
            // The user's own answer for this country wins.
            if !out.iter().any(|r| r.question.eq_ignore_ascii_case(&q)) {
                out.push(AnswerRecord::new(&user, &q, &a, "derived"));
            }
        }
    }
    out
}

fn derived_answers(
    settings: &TargetingSettings,
    country: &str,
    group: JobGroup,
) -> Vec<(String, String)> {
    let may_work = settings.may_work_in(country);
    let relocation = settings.relocation_country(country);
    let country = in_text(country);
    let home = in_text(&settings.home_country);
    let yes_no = |b: bool| if b { "Yes" } else { "No" }.to_string();
    let mut v = vec![
        (
            format!("Are you legally authorised to work in {country} without visa sponsorship?"),
            yes_no(may_work),
        ),
        (
            format!(
                "Will you now or in the future require visa sponsorship to live and work in {country}?"
            ),
            yes_no(!may_work),
        ),
    ];
    if group == JobGroup::RemoteAbroad {
        v.push((
            "Which country will you work from?".into(),
            settings.home_country.clone(),
        ));
        v.push((
            format!("Are you legally authorised to work in {home}, where you will work from?"),
            yes_no(true),
        ));
        if let Some(pay) = settings.remote_expected_pay_usd.filter(|p| *p > 0.0) {
            v.push((
                "What is your expected yearly salary in USD?".into(),
                format!("{pay:.0}"),
            ));
        }
        return v;
    }
    v.push((
        format!("Are you willing to relocate to {country}?"),
        yes_no(true),
    ));
    if let Some(c) = relocation {
        if let Some(pay) = c.expected_pay.filter(|p| *p > 0.0) {
            let period = if c.period.eq_ignore_ascii_case("MONTH") {
                "monthly"
            } else {
                "yearly"
            };
            v.push((
                format!("What is your expected {period} salary in {}?", c.currency),
                format!("{pay:.0}"),
            ));
        }
    }
    v
}

/// The category to save an answer under, so it's only reused where it's
/// true. `None`: don't keep it (its country isn't known).
pub fn category_for(scope: &AnswerScope, question: &str) -> Option<String> {
    match scope {
        AnswerScope::Abroad { country, .. } if is_country_dependent(question) => {
            Some(abroad_category(country))
        }
        AnswerScope::Unknown if is_country_dependent(question) => None,
        _ => Some("application".into()),
    }
}

pub fn abroad_category(country: &str) -> String {
    format!("{ABROAD_PREFIX}{}", slugify(&canonical_country(country)))
}

// ---- countries and pay -------------------------------------------------------------

const ALIASES: &[(&str, &[&str])] = &[
    (
        "United Kingdom",
        &[
            "uk",
            "u.k.",
            "gb",
            "great britain",
            "britain",
            "england",
            "scotland",
            "wales",
            "northern ireland",
        ],
    ),
    (
        "United States",
        &[
            "us",
            "u.s.",
            "usa",
            "u.s.a.",
            "united states of america",
            "the united states",
            "america",
        ],
    ),
    (
        "Netherlands",
        &["the netherlands", "holland", "nl", "nederland"],
    ),
    ("Germany", &["de", "deutschland"]),
    ("Ireland", &["ie", "republic of ireland"]),
    ("Australia", &["au"]),
    ("India", &["in", "bharat"]),
    ("United Arab Emirates", &["uae", "u.a.e."]),
];

pub fn canonical_country(name: &str) -> String {
    let n = name.trim();
    let lower = n.to_lowercase();
    ALIASES
        .iter()
        .find(|(c, aliases)| c.to_lowercase() == lower || aliases.contains(&lower.as_str()))
        .map(|(c, _)| c.to_string())
        .unwrap_or_else(|| n.to_string())
}

/// The name as it reads inside a sentence: "the Netherlands".
fn in_text(country: &str) -> String {
    let plural = ["United ", "Netherlands", "Philippines", "Czech Republic"];
    if plural.iter().any(|p| country.starts_with(p)) {
        format!("the {country}")
    } else {
        country.to_string()
    }
}

pub fn same_country(a: &str, b: &str) -> bool {
    let (a, b) = (canonical_country(a), canonical_country(b));
    !a.is_empty() && a.eq_ignore_ascii_case(&b)
}

fn per_year(amount: f64, period: &str) -> Option<f64> {
    match period.trim().to_uppercase().as_str() {
        "YEAR" => Some(amount),
        "MONTH" => Some(amount * 12.0),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn on() -> TargetingSettings {
        TargetingSettings {
            enabled: true,
            ..Default::default()
        }
    }

    fn found(group: JobGroup, country: &str) -> TargetAssessment {
        TargetAssessment {
            group: Some(group),
            country: country.into(),
            ..Default::default()
        }
    }

    fn outcome(a: &TargetAssessment, register: Option<RegisterMatch>) -> TargetDecision {
        decide(&on(), Some(a), register).decision
    }

    #[test]
    fn home_jobs_go_ahead() {
        let a = found(JobGroup::Home, "India");
        assert_eq!(outcome(&a, None), TargetDecision::Go);
    }

    #[test]
    fn remote_jobs_need_to_accept_the_home_country() {
        let mut a = found(JobGroup::RemoteAbroad, "USA");
        assert_eq!(outcome(&a, None), TargetDecision::Review, "not stated");
        a.open_to_candidate = Openness::Yes;
        assert_eq!(outcome(&a, None), TargetDecision::Go);
        a.open_to_candidate = Openness::No;
        assert_eq!(outcome(&a, None), TargetDecision::Drop, "US only");
    }

    #[test]
    fn relocation_follows_country_sponsorship_register_and_pay() {
        use RegisterMatch::*;
        let mut a = found(JobGroup::Relocation, "UK");
        assert_eq!(outcome(&a, None), TargetDecision::Review);
        assert_eq!(outcome(&a, Some(Listed)), TargetDecision::Review);
        assert_eq!(outcome(&a, Some(NotFound)), TargetDecision::Hold);
        a.sponsorship = Sponsorship::Offered;
        assert_eq!(outcome(&a, Some(Listed)), TargetDecision::Go);
        assert_eq!(outcome(&a, Some(NotFound)), TargetDecision::Review);
        a.pay_maximum = Some(38_000.0);
        a.pay_currency = "GBP".into();
        a.pay_period = "YEAR".into();
        assert_eq!(outcome(&a, None), TargetDecision::Drop, "below the minimum");
        a.pay_currency = "EUR".into();
        assert_eq!(
            outcome(&a, None),
            TargetDecision::Go,
            "other currency: no check"
        );
        a.sponsorship = Sponsorship::NotOffered;
        assert_eq!(outcome(&a, None), TargetDecision::Drop);
        // The US is off by default, other countries aren't on the list.
        for country in ["United States", "Spain"] {
            let mut a = found(JobGroup::Relocation, country);
            a.sponsorship = Sponsorship::Offered;
            assert_eq!(outcome(&a, None), TargetDecision::Drop, "{country}");
        }
    }

    #[test]
    fn monthly_minimums_compare_with_yearly_pay() {
        let mut a = found(JobGroup::Relocation, "The Netherlands");
        a.sponsorship = Sponsorship::Offered;
        a.pay_currency = "EUR".into();
        a.pay_period = "YEAR".into();
        a.pay_maximum = Some(50_000.0);
        assert_eq!(outcome(&a, None), TargetDecision::Drop);
        a.pay_maximum = Some(60_000.0);
        assert_eq!(outcome(&a, None), TargetDecision::Go);
    }

    #[test]
    fn the_country_overrules_a_wrong_group() {
        let group = |g, c| decide(&on(), Some(&found(g, c)), None).group;
        assert_eq!(group(JobGroup::Relocation, "India"), Some(JobGroup::Home));
        assert_eq!(group(JobGroup::Home, "Germany"), Some(JobGroup::Relocation));
        assert_eq!(decide(&on(), None, None).decision, TargetDecision::Review);
    }

    #[test]
    fn a_limit_cuts_every_group_by_its_share() {
        use JobGroup::*;
        let mut jobs = vec![Home; 40];
        jobs.extend(vec![RemoteAbroad; 40]);
        jobs.extend(vec![Relocation; 40]);
        let mixed = mix_by_share(&on(), jobs, |g| *g);
        assert_eq!(mixed.len(), 120);
        let count = |g| mixed.iter().take(20).filter(|x| **x == g).count();
        assert_eq!(
            [count(RemoteAbroad), count(Relocation), count(Home)],
            [8, 7, 5]
        );
        // A short group leaves its places to the others; nothing is lost.
        let mixed = mix_by_share(&on(), vec![Home, Home, Home, RemoteAbroad], |g| *g);
        assert_eq!(mixed.len(), 4);
    }

    #[test]
    fn every_site_is_searched_for_the_groups_it_covers() {
        let home = vec!["Pune".to_string()];
        let plan = search_plan(&on(), "Naukri", &home, 20);
        assert_eq!(plan.len(), 1);
        assert_eq!(plan[0]["locations"], json!(["Pune"]));
        assert_eq!(plan[0]["maxJobs"], 20);
        let plan = search_plan(&on(), "Y Combinator", &home, 20);
        let counts: Vec<u64> = plan
            .iter()
            .map(|p| p["maxJobs"].as_u64().unwrap())
            .collect();
        assert_eq!(counts, [8, 7, 5]);
        assert_eq!(plan[0]["mustAccept"], "India");
        let countries = plan[1]["locations"].as_array().unwrap();
        assert!(!countries.contains(&json!("United States")));
        let mut only_abroad = on();
        only_abroad.home = false;
        assert!(search_plan(&only_abroad, "Naukri", &home, 20).is_empty());
    }

    fn records() -> Vec<AnswerRecord> {
        [
            (
                "Do you now or in the future require visa sponsorship to continue working in the country where this role is posted?",
                "No",
                "application",
            ),
            (
                "Are you currently eligible to work in the country where this role is posted without visa sponsorship?",
                "Yes",
                "application",
            ),
            ("Please enter your expected ctc in INR", "1400000", "application"),
            ("How many years of Node.js experience do you have?", "3.4", "application"),
            ("Citizenship", "India", "application"),
            ("Do you have the right to work in Germany?", "No", "abroad:germany"),
        ]
        .map(|(q, a, c)| AnswerRecord::new("u", q, a, c))
        .to_vec()
    }

    fn abroad(country: &str, group: JobGroup) -> AnswerScope {
        AnswerScope::Abroad {
            country: country.into(),
            group,
        }
    }

    fn answer<'a>(answers: &'a [AnswerRecord], question: &str) -> Option<&'a str> {
        answers
            .iter()
            .find(|r| r.question.contains(question))
            .map(|r| r.answer.as_str())
    }

    #[test]
    fn home_answers_about_visa_and_pay_never_go_abroad() {
        let scope = abroad("Germany", JobGroup::Relocation);
        let out = answers_in_scope(&on(), &records(), &scope);
        assert_eq!(answer(&out, "where this role is posted"), None);
        assert_eq!(answer(&out, "INR"), None);
        assert_eq!(answer(&out, "Node.js"), Some("3.4"));
        assert_eq!(answer(&out, "Citizenship"), Some("India"));
        assert_eq!(answer(&out, "right to work in Germany"), Some("No"));
        assert_eq!(answer(&out, "authorised to work in Germany"), Some("No"));
        assert_eq!(answer(&out, "require visa sponsorship"), Some("Yes"));
        assert_eq!(answer(&out, "salary"), None, "asked until it's set");
    }

    #[test]
    fn home_and_unknown_scopes() {
        let home = answers_in_scope(&on(), &records(), &AnswerScope::Home);
        assert_eq!(home.len(), 5, "everything but the answer for Germany");
        let unknown = answers_in_scope(&on(), &records(), &AnswerScope::Unknown);
        assert_eq!(unknown.len(), 2, "only Node.js and citizenship");
    }

    #[test]
    fn a_remote_job_is_worked_from_home() {
        let mut s = on();
        s.remote_expected_pay_usd = Some(45_000.0);
        let scope = abroad("United States", JobGroup::RemoteAbroad);
        let out = answers_in_scope(&s, &[], &scope);
        assert_eq!(answer(&out, "work from?"), Some("India"));
        assert_eq!(
            answer(&out, "authorised to work in the United States"),
            Some("No")
        );
        assert_eq!(answer(&out, "authorised to work in India"), Some("Yes"));
        assert_eq!(answer(&out, "USD"), Some("45000"));
    }

    #[test]
    fn jobs_without_a_target_are_home_only_by_location() {
        let mut job = Job::new("u", "LinkedIn", "https://x", "Acme", "Dev");
        let home = vec!["Pune".to_string(), "Remote".to_string()];
        job.location = "Remote".into();
        assert_eq!(answer_scope(&on(), &home, &job, None), AnswerScope::Unknown);
        job.location = "Pune, Maharashtra".into();
        assert_eq!(answer_scope(&on(), &home, &job, None), AnswerScope::Home);
        // Switched off: exactly as before.
        job.location = "Berlin".into();
        let off = TargetingSettings::default();
        assert_eq!(answer_scope(&off, &home, &job, None), AnswerScope::Home);
    }

    #[test]
    fn answers_are_saved_for_the_country_they_are_true_in() {
        let de = abroad("Germany", JobGroup::Relocation);
        let visa = "Do you require a visa?";
        let category = |scope: &AnswerScope, q: &str| category_for(scope, q);
        assert_eq!(category(&de, visa).as_deref(), Some("abroad:germany"));
        assert_eq!(
            category(&de, "Years of React?").as_deref(),
            Some("application")
        );
        assert_eq!(
            category(&AnswerScope::Home, visa).as_deref(),
            Some("application")
        );
        assert_eq!(category(&AnswerScope::Unknown, visa), None);
    }

    #[test]
    fn old_settings_load_with_targeting_off() {
        let s: TargetingSettings = serde_json::from_str("{}").unwrap();
        assert_eq!(s, TargetingSettings::default());
        assert!(!s.enabled);
    }
}
