//! Company scan (`docs/company-scan.md`): every matching role on one
//! company's careers site, scored honestly against the candidate, and a
//! referral pack for a friend who works there.
//!
//! A scan **never applies** to anything: it makes no `Application`, puts
//! nothing in the agent queue that applies, and saves no `Job`. It is a
//! shortlist the user reads; applying stays the user's own step.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use super::Entity;
use crate::careers::CareersSystem;
use crate::util::{new_id, now};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ScanStatus {
    /// Listing, reading and scoring.
    Running,
    /// Scored; the user picks the jobs to be referred for.
    Scored,
    /// Making the referral pack (resumes).
    Packing,
    /// The referral pack is ready.
    Ready,
    Failed,
}

/// Where and what to look for.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct ScanFilters {
    /// Cities or countries, first = most wanted ("Bengaluru", "India").
    /// Empty = anywhere.
    pub locations: Vec<String>,
    /// Searched on the site one by one; empty = every job.
    pub keywords: Vec<String>,
}

/// How well one requirement of a job is met by the candidate's verified data.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RequirementStatus {
    Met,
    Partly,
    NotMet,
}

impl RequirementStatus {
    /// Credit towards the match: met 1, partly ½, not met 0.
    pub fn credit(&self) -> f64 {
        match self {
            RequirementStatus::Met => 1.0,
            RequirementStatus::Partly => 0.5,
            RequirementStatus::NotMet => 0.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RequirementCheck {
    /// The requirement, in the posting's words (shortened).
    pub text: String,
    /// A must-have counts double.
    #[serde(default)]
    pub must_have: bool,
    pub status: RequirementStatus,
    /// Words from the candidate's own profile that show it; empty when not met.
    #[serde(default)]
    pub evidence: String,
    /// One short line: why this status.
    #[serde(default)]
    pub note: String,
}

/// Where a scanned job stands.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ScanVerdict {
    /// Scored; in the sorted list.
    Fit,
    /// Left out, with a one-line reason (an unrelated family, a low match, …).
    NotAFit,
    /// Listed, but its description couldn't be read or scored.
    Unscored,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ScannedJob {
    /// The site's own job id (what the friend's referral form asks for).
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub location: String,
    #[serde(default)]
    pub country: String,
    #[serde(default)]
    pub posted_at: Option<String>,
    #[serde(default)]
    pub workplace: Option<String>,
    #[serde(default)]
    pub department: Option<String>,
    pub url: String,
    /// Plain text, shortened for sync.
    #[serde(default)]
    pub description: String,
    pub verdict: ScanVerdict,
    /// 0-100, computed from `requirements` (never taken from the AI).
    #[serde(default)]
    pub score: Option<u8>,
    #[serde(default)]
    pub requirements: Vec<RequirementCheck>,
    /// What pulls the match up.
    #[serde(default)]
    pub pulls_up: Vec<String>,
    /// What pulls it down.
    #[serde(default)]
    pub pulls_down: Vec<String>,
    /// Skills to brush up on, short names (".NET Web API").
    #[serde(default)]
    pub gaps: Vec<String>,
    /// For "Not a fit" and "Unscored": one line saying why.
    #[serde(default)]
    pub reason: Option<String>,
    /// A job outside the countries the candidate may work in: what that means
    /// ("Needs visa sponsorship to work in Germany").
    #[serde(default)]
    pub abroad: Option<String>,
}

/// A Learn plugin to brush up a gap with.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GapLink {
    /// The gap as the jobs name it.
    pub gap: String,
    /// The plugin's id (`/learn/<id>`), when one teaches it.
    #[serde(default)]
    pub plugin_id: Option<String>,
    #[serde(default)]
    pub plugin_title: Option<String>,
    /// False: the plugin is planned but not in Learn yet.
    #[serde(default)]
    pub available: bool,
    /// How many of the chosen jobs ask for it.
    #[serde(default)]
    pub jobs: u32,
    /// The line shown, e.g. "Brush up: Terraform → open the Terraform and Jenkins plugin when available".
    pub text: String,
}

/// One resume of the pack and the jobs it is for.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PackResume {
    pub resume_id: String,
    pub job_ids: Vec<String>,
    /// "Shared resume for 4 roles" or the job title.
    pub label: String,
    #[serde(default)]
    pub pdf_path: Option<String>,
    #[serde(default)]
    pub docx_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReferralPack {
    /// The note to send the friend; the user may edit it.
    pub note: String,
    #[serde(default)]
    pub friend_name: Option<String>,
    /// One resume for every chosen job, or one per job.
    #[serde(default)]
    pub per_job: bool,
    #[serde(default)]
    pub resumes: Vec<PackResume>,
    #[serde(default)]
    pub gaps: Vec<GapLink>,
    /// Resumes that could not be made, in plain words.
    #[serde(default)]
    pub problems: Vec<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CompanyScan {
    pub id: String,
    pub user_id: String,
    pub company: String,
    /// The careers link the user pasted.
    pub url: String,
    pub system: CareersSystem,
    #[serde(default)]
    pub filters: ScanFilters,
    pub status: ScanStatus,
    #[serde(default)]
    pub error: Option<String>,
    /// What the site listed for the search, before any filter.
    #[serde(default)]
    pub jobs_found: u32,
    /// Listed but in none of the chosen locations.
    #[serde(default)]
    pub outside_locations: u32,
    /// Sorted: fits by match, then not a fit, then unscored.
    #[serde(default)]
    pub jobs: Vec<ScannedJob>,
    /// The job ids the user picked for the referral.
    #[serde(default)]
    pub chosen_ids: Vec<String>,
    #[serde(default)]
    pub pack: Option<ReferralPack>,
    #[serde(default)]
    pub run_id: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl CompanyScan {
    pub fn new(user_id: &str, url: &str, company: &str, system: CareersSystem) -> Self {
        let ts = now();
        Self {
            id: new_id(),
            user_id: user_id.into(),
            company: company.into(),
            url: url.into(),
            system,
            filters: ScanFilters::default(),
            status: ScanStatus::Running,
            error: None,
            jobs_found: 0,
            outside_locations: 0,
            jobs: vec![],
            chosen_ids: vec![],
            pack: None,
            run_id: None,
            created_at: ts,
            updated_at: ts,
        }
    }

    pub fn touch(&mut self) {
        self.updated_at = now();
    }

    pub fn chosen(&self) -> Vec<&ScannedJob> {
        self.chosen_ids
            .iter()
            .filter_map(|id| self.jobs.iter().find(|j| &j.id == id))
            .collect()
    }
}

impl Entity for CompanyScan {
    const COLLECTION: &'static str = "company_scans";
    fn id(&self) -> &str {
        &self.id
    }
    fn updated_at(&self) -> DateTime<Utc> {
        self.updated_at
    }
}
