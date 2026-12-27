//! Company scan's rules (`docs/company-scan.md`): which listed jobs to read,
//! how a match is checked and computed, and what goes in the referral pack.
//! The run itself (listing, Claude, resumes) is `agent::company_scan`.
//!
//! **It never applies.** Nothing here or in the run creates an
//! `Application`, queues an apply run or saves a `Job`.

pub mod filter;
pub mod pack;
pub mod score;

use crate::careers::ListedJob;
use crate::domain::*;

/// The most jobs one scan reads in full and scores.
pub const MAX_SCORED: usize = 40;
/// Jobs scored per Claude call.
pub const SCORE_BATCH: usize = 5;
/// Characters of each description kept in the synced scan.
pub const DESCRIPTION_CHARS: usize = 4_000;
/// Characters of each description sent to Claude.
pub const PROMPT_DESCRIPTION_CHARS: usize = 7_000;

/// Every skill the profile lists, across its groups.
pub fn all_skills(p: &CandidateProfile) -> Vec<String> {
    let s = &p.skills;
    [
        &s.frontend,
        &s.backend,
        &s.database,
        &s.devops,
        &s.cloud,
        &s.testing,
        &s.other,
    ]
    .into_iter()
    .flatten()
    .cloned()
    .collect()
}

/// A readable company name from a careers link when the user gave none:
/// `careers.honeywell.com` → "Honeywell", `boards.greenhouse.io/acme` → "Acme".
pub fn company_from_url(url: &str, site: &crate::careers::CareersSite) -> String {
    use crate::careers::CareersSite;
    let from_slug = |s: &str| {
        s.split(['-', '_'])
            .filter(|w| !w.is_empty())
            .map(|w| {
                let mut c = w.chars();
                c.next()
                    .map(|f| f.to_uppercase().collect::<String>() + c.as_str())
                    .unwrap_or_default()
            })
            .collect::<Vec<_>>()
            .join(" ")
    };
    match site {
        CareersSite::Greenhouse { board } => return from_slug(board),
        CareersSite::Lever { company, .. } | CareersSite::SmartRecruiters { company } => {
            return from_slug(company)
        }
        CareersSite::Workday { tenant, .. } => return from_slug(tenant),
        _ => {}
    }
    let host = url::Url::parse(url)
        .ok()
        .and_then(|u| u.host_str().map(str::to_lowercase))
        .unwrap_or_default();
    let generic = [
        "www",
        "careers",
        "career",
        "jobs",
        "job",
        "apply",
        "work",
        "join",
        "recruiting",
        "hire",
    ];
    let labels: Vec<&str> = host.split('.').collect();
    let name = labels
        .iter()
        .rev()
        .skip(1) // the top-level domain
        .find(|l| !generic.contains(l) && l.len() > 2)
        .copied()
        .unwrap_or("");
    from_slug(name)
}

/// A listed job as the scan keeps it, before it is read and scored.
pub fn scanned_from(job: &ListedJob) -> ScannedJob {
    ScannedJob {
        id: job.id.clone(),
        title: job.title.trim().to_string(),
        location: job.location.clone(),
        country: crate::targeting::canonical_country(&job.country),
        posted_at: job.posted_at.clone(),
        workplace: job.workplace.clone(),
        department: job.department.clone(),
        url: job.url.clone(),
        description: String::new(),
        verdict: ScanVerdict::Unscored,
        score: None,
        requirements: vec![],
        pulls_up: vec![],
        pulls_down: vec![],
        gaps: vec![],
        reason: None,
        abroad: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::careers::{CareersSite, CareersSystemTag};

    #[test]
    fn company_names_come_from_the_link() {
        let page = |u: &str| CareersSite::Page {
            url: u.into(),
            system: CareersSystemTag::Other,
        };
        let u = "https://careers.honeywell.com/en/sites/Honeywell";
        assert_eq!(company_from_url(u, &page(u)), "Honeywell");
        let u = "https://jobs.acme-labs.co.uk/";
        assert_eq!(company_from_url(u, &page(u)), "Acme Labs");
        assert_eq!(
            company_from_url(
                "https://boards.greenhouse.io/stripe",
                &CareersSite::Greenhouse {
                    board: "stripe".into()
                }
            ),
            "Stripe"
        );
    }
}
