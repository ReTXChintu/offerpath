//! Which of the good matches come first (user decision, 2026-12-30): fresh
//! postings, and job sites whose employers have answered the user before.
//!
//! This only orders the jobs, and changes how many are read on each site.
//! Whether a job is good enough at all, and whether it may be approved by
//! itself, stay decided by its match score alone.

use std::collections::HashMap;
use std::sync::LazyLock;

use chrono::{DateTime, Duration, NaiveDate, Utc};
use regex::Regex;

use crate::domain::{Application, ApplicationStatus, Job};

/// An application younger than this has had no time to be answered, so it
/// doesn't count for or against its site yet.
const SETTLED_AFTER_DAYS: i64 = 3;
/// Fewer answers than this in all say nothing about any one site.
const MIN_ANSWERS: u32 = 3;
/// How many average applications each site starts with, so one lucky or
/// unlucky application doesn't decide much.
const PRIOR_WEIGHT: f64 = 10.0;
/// The most points a site's record adds or takes away.
const MAX_SITE_POINTS: f64 = 5.0;
/// Reading fewer jobs on a site needs this many unanswered applications.
const MIN_SENT_TO_READ_LESS: u32 = 20;

/// What became of the applications sent through one site.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct SiteRecord {
    pub sent: u32,
    /// An employer took a next step: a question, a test, an interview, an offer.
    pub answered: u32,
}

/// Every site's record.
#[derive(Debug, Clone, Default)]
pub struct SiteRecords {
    sites: HashMap<String, SiteRecord>,
    all: SiteRecord,
}

fn took_next_step(a: &Application) -> bool {
    matches!(
        a.status,
        ApplicationStatus::Interview | ApplicationStatus::Offer
    ) || !a.interviews.is_empty()
        || a.replies.iter().any(|r| {
            matches!(
                r.kind.as_str(),
                "QUESTION" | "ASSESSMENT" | "INTERVIEW" | "OFFER"
            )
        })
}

impl SiteRecords {
    pub fn from_applications(applications: &[Application], now: DateTime<Utc>) -> Self {
        let mut records = Self::default();
        let settled = now - Duration::days(SETTLED_AFTER_DAYS);
        for a in applications {
            if a.source.trim().is_empty() || !a.applied_at.is_some_and(|at| at <= settled) {
                continue;
            }
            let answered = u32::from(took_next_step(a));
            let site = records.sites.entry(key(&a.source)).or_default();
            site.sent += 1;
            site.answered += answered;
            records.all.sent += 1;
            records.all.answered += answered;
        }
        records
    }

    pub fn site(&self, source: &str) -> SiteRecord {
        self.sites.get(&key(source)).copied().unwrap_or_default()
    }

    /// From -5 (never answers) to +5 (answers far more than the others);
    /// 0 without enough answers to compare.
    pub fn points(&self, source: &str) -> f64 {
        if self.all.answered < MIN_ANSWERS {
            return 0.0;
        }
        let usual = f64::from(self.all.answered) / f64::from(self.all.sent);
        let site = self.site(source);
        let rate = (f64::from(site.answered) + usual * PRIOR_WEIGHT)
            / (f64::from(site.sent) + PRIOR_WEIGHT);
        ((rate / usual).log2() * 2.5).clamp(-MAX_SITE_POINTS, MAX_SITE_POINTS)
    }

    /// How many jobs to read on a site: half as many again where employers
    /// answer, half (never under 3) where many applications brought nothing.
    pub fn jobs_to_read(&self, source: &str, usual: u32) -> u32 {
        let site = self.site(source);
        let points = self.points(source);
        if points >= 3.0 {
            usual + usual / 2
        } else if points < 0.0 && site.answered == 0 && site.sent >= MIN_SENT_TO_READ_LESS {
            (usual / 2).max(3).min(usual)
        } else {
            usual
        }
    }
}

fn key(source: &str) -> String {
    source.trim().to_lowercase()
}

/// How old a posting is, in days. Sites write the date in many ways
/// ("2026-12-28", "3 days ago", "Reposted 2 weeks ago", "Yesterday"); what a
/// site counts back from is the day the job was found.
pub fn posting_age_days(job: &Job, now: DateTime<Utc>) -> Option<i64> {
    static AGO: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?i)\b(\d+|an?)\+?\s*(minutes?|mins?|hours?|hrs?|h|days?|d|weeks?|wks?|w|months?|mos?)\s+ago\b")
            .expect("a valid pattern")
    });
    static DATE: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\b\d{4}-\d{2}-\d{2}").expect("a valid pattern"));

    let text = job.posted_at.as_deref()?.trim();
    let since_found = (now - job.discovered_at).num_days().max(0);
    if let Some(m) = AGO.captures(text) {
        let n = m[1].parse::<i64>().unwrap_or(1);
        let unit = m[2].to_lowercase();
        let days = match unit.as_str() {
            u if u.starts_with("mo") => n.checked_mul(30)?,
            u if u.starts_with('w') => n.checked_mul(7)?,
            u if u.starts_with('d') => n,
            _ => 0,
        };
        return days.checked_add(since_found);
    }
    if let Some(m) = DATE.find(text) {
        let on = NaiveDate::parse_from_str(m.as_str(), "%Y-%m-%d").ok()?;
        return Some((now.date_naive() - on).num_days().max(0));
    }
    let lower = text.to_lowercase();
    if lower.contains("yesterday") {
        return Some(1 + since_found);
    }
    if lower.contains("today") || lower.contains("just now") {
        return Some(since_found);
    }
    None
}

/// Points for a posting's age: early applications get read.
fn freshness(age_days: Option<i64>) -> f64 {
    match age_days {
        None => 0.0,
        Some(d) if d <= 2 => 5.0,
        Some(d) if d <= 7 => 3.0,
        Some(d) if d <= 14 => 0.0,
        Some(d) if d <= 30 => -5.0,
        Some(_) => -10.0,
    }
}

/// The number the hunt orders good matches by, highest first.
pub fn order_score(job: &Job, match_score: u8, sites: &SiteRecords, now: DateTime<Utc>) -> f64 {
    f64::from(match_score) + freshness(posting_age_days(job, now)) + sites.points(&job.source)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::EmailReply;

    fn at(s: &str) -> DateTime<Utc> {
        DateTime::parse_from_rfc3339(s).unwrap().with_timezone(&Utc)
    }

    fn now() -> DateTime<Utc> {
        at("2026-12-30T10:00:00Z")
    }

    fn sent(source: &str, days_ago: i64, reply: Option<&str>) -> Application {
        let job = Job::new("u", source, "https://x", "Acme", "Developer");
        let mut a = Application::new("u", &job.id, "https://x", source);
        a.status = ApplicationStatus::Applied;
        a.applied_at = Some(now() - Duration::days(days_ago));
        if let Some(kind) = reply {
            let reply: EmailReply = serde_json::from_value(serde_json::json!({
                "from": "hr@acme.com", "subject": "Hello", "kind": kind,
            }))
            .unwrap();
            a.replies.push(reply);
        }
        a
    }

    fn records() -> SiteRecords {
        let mut all: Vec<Application> = (0..27).map(|_| sent("Naukri", 20, None)).collect();
        all.extend((0..3).map(|_| sent("Cutshort", 20, Some("QUESTION"))));
        all.extend((0..10).map(|i| sent("LinkedIn", 20, (i == 0).then_some("ASSESSMENT"))));
        // Too new to count, and answers that are no next step.
        all.push(sent("Hirist", 1, None));
        all.push(sent("LinkedIn", 20, Some("ACKNOWLEDGEMENT")));
        SiteRecords::from_applications(&all, now())
    }

    #[test]
    fn sites_that_answer_come_first() {
        let r = records();
        assert_eq!(
            r.site("naukri"),
            SiteRecord {
                sent: 27,
                answered: 0
            }
        );
        assert_eq!(r.site("Hirist"), SiteRecord::default());
        assert_eq!(r.site("LinkedIn").answered, 1);
        assert!(r.points("Cutshort") > 3.0);
        assert!(r.points("Naukri") < -3.0);
        assert_eq!(r.points("A new site"), 0.0);
    }

    #[test]
    fn a_silent_site_is_read_less_but_never_dropped() {
        let r = records();
        assert_eq!(r.jobs_to_read("Naukri", 10), 5);
        assert_eq!(r.jobs_to_read("Naukri", 4), 3);
        assert_eq!(r.jobs_to_read("Naukri", 2), 2);
        assert_eq!(r.jobs_to_read("Cutshort", 10), 15);
        assert_eq!(r.jobs_to_read("LinkedIn", 10), 10);
        assert_eq!(r.jobs_to_read("A new site", 10), 10);
    }

    #[test]
    fn too_few_answers_change_nothing() {
        let all: Vec<Application> = (0..40)
            .map(|i| sent("Naukri", 20, (i < 2).then_some("QUESTION")))
            .collect();
        let r = SiteRecords::from_applications(&all, now());
        assert_eq!(r.points("Naukri"), 0.0);
        assert_eq!(r.jobs_to_read("Naukri", 10), 10);
    }

    fn age(posted: &str, found: &str) -> Option<i64> {
        let mut job = Job::new("u", "Naukri", "https://x", "Acme", "Developer");
        job.posted_at = Some(posted.into());
        job.discovered_at = at(found);
        posting_age_days(&job, now())
    }

    #[test]
    fn reads_the_dates_sites_write() {
        let today = "2026-12-30T08:00:00Z";
        assert_eq!(age("2026-12-28", today), Some(2));
        assert_eq!(age("2026-12-23T08:15:00+05:30", today), Some(7));
        assert_eq!(age("3 days ago", today), Some(3));
        assert_eq!(age("3 days ago", "2026-12-25T08:00:00Z"), Some(8));
        assert_eq!(age("Reposted 2 weeks ago", today), Some(14));
        assert_eq!(age("Posted a day ago (2026-12-01)", today), Some(1));
        assert_eq!(age("17h ago", today), Some(0));
        assert_eq!(age("30+ days ago", today), Some(30));
        assert_eq!(age("2 months ago", today), Some(60));
        assert_eq!(age("Yesterday", today), Some(1));
        assert_eq!(
            age("Within last 7 days (Indeed fromage=7 filter)", today),
            None
        );
        assert_eq!(age("99999999999999999999 days ago", today), Some(1));
        assert_eq!(age("", today), None);
    }

    #[test]
    fn fresh_beats_slightly_better_and_stale() {
        let sites = SiteRecords::default();
        let mut fresh = Job::new("u", "Naukri", "https://x", "Acme", "Developer");
        fresh.posted_at = Some("2026-12-29".into());
        let mut stale = fresh.clone();
        stale.posted_at = Some("2026-11-20".into());
        assert!(order_score(&fresh, 78, &sites, now()) > order_score(&stale, 85, &sites, now()));
        // But not a much weaker match.
        assert!(order_score(&fresh, 65, &sites, now()) < order_score(&stale, 85, &sites, now()));
    }
}
