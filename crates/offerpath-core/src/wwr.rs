//! We Work Remotely publishes its jobs as public RSS feeds, with the full
//! description and who each job is open to. Reading them directly needs no
//! browser and no Claude run.
//!
//! The feed's own "Anywhere in the World" is often wrong (it marks US-only
//! roles that way), so it only rules jobs out here; whether a job really
//! accepts the candidate is judged from its text in the analysis.

use std::time::Duration;

use chrono::{DateTime, Utc};
use once_cell::sync::Lazy;
use regex::Regex;

use crate::domain::DiscoveredJob;
use crate::error::{CoreError, CoreResult};
use crate::util::normalize_text;

pub const SOURCE: &str = "We Work Remotely";

const FEEDS: &[&str] = &[
    "https://weworkremotely.com/categories/remote-full-stack-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-back-end-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-front-end-programming-jobs.rss",
];
const USER_AGENT: &str = concat!("offerpath/", env!("CARGO_PKG_VERSION"));

pub struct Search<'a> {
    pub queries: &'a [String],
    pub home_country: &'a str,
    pub recency_days: u32,
    pub max_jobs: usize,
    pub seen_urls: &'a [String],
}

pub struct Found {
    pub jobs: Vec<DiscoveredJob>,
    /// Feeds that could not be read.
    pub failed: usize,
}

pub async fn discover(search: &Search<'_>) -> CoreResult<Found> {
    let client = reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| CoreError::other(e.to_string()))?;
    let mut items = Vec::new();
    let mut last_error = None;
    let mut failed = 0;
    for feed in FEEDS {
        let body = async {
            client
                .get(*feed)
                .send()
                .await?
                .error_for_status()?
                .text()
                .await
        };
        match body.await {
            Ok(xml) => items.extend(parse(&xml)),
            Err(e) => {
                failed += 1;
                tracing::warn!(error = %e, feed, "could not read a We Work Remotely feed");
                last_error = Some(e);
            }
        }
    }
    if let Some(e) = last_error.filter(|_| failed == FEEDS.len()) {
        return Err(CoreError::other(format!(
            "We Work Remotely could not be read: {e}"
        )));
    }
    Ok(Found {
        jobs: select(items, search, Utc::now()),
        failed,
    })
}

#[derive(Debug, Clone, Default, PartialEq)]
struct Item {
    title: String,
    company: String,
    region: String,
    countries: String,
    kind: String,
    description: String,
    url: String,
    posted: Option<DateTime<Utc>>,
}

fn parse(xml: &str) -> Vec<Item> {
    xml.split("<item>").skip(1).filter_map(parse_item).collect()
}

fn parse_item(raw: &str) -> Option<Item> {
    let raw = raw.split("</item>").next()?;
    let tag = |name: &str| -> String {
        let open = format!("<{name}>");
        let close = format!("</{name}>");
        raw.split_once(&open)
            .and_then(|(_, rest)| rest.split_once(&close))
            .map(|(v, _)| decode(v))
            .unwrap_or_default()
    };
    // "Company: Role"
    let full = tag("title");
    let (company, title) = full.split_once(": ")?;
    let url = [tag("guid"), tag("link")]
        .into_iter()
        .find(|u| u.starts_with("https://"))?;
    Some(Item {
        title: title.trim().into(),
        company: company.trim().into(),
        region: tag("region"),
        countries: tag("country"),
        kind: tag("type"),
        description: to_text(&tag("description")),
        url: url.split('?').next().unwrap_or(&url).into(),
        posted: DateTime::parse_from_rfc2822(&tag("pubDate"))
            .ok()
            .map(|d| d.with_timezone(&Utc)),
    })
}

fn decode(s: &str) -> String {
    let s = s.trim();
    let s = s
        .strip_prefix("<![CDATA[")
        .and_then(|s| s.strip_suffix("]]>"))
        .unwrap_or(s);
    html_escape::decode_html_entities(s).trim().to_string()
}

fn to_text(html: &str) -> String {
    static BREAK: Lazy<Regex> =
        Lazy::new(|| Regex::new(r"(?i)</(p|div|li|h[1-6]|ul|ol)>|<br\s*/?>").expect("line breaks"));
    static TAG: Lazy<Regex> = Lazy::new(|| Regex::new(r"<[^>]*>").expect("tags"));
    let text = BREAK.replace_all(html, "\n");
    let text = TAG.replace_all(&text, "");
    html_escape::decode_html_entities(&text)
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

fn select(items: Vec<Item>, search: &Search<'_>, now: DateTime<Utc>) -> Vec<DiscoveredJob> {
    let oldest = now - chrono::Duration::days(i64::from(search.recency_days.max(1)));
    let mut items: Vec<Item> = items
        .into_iter()
        .filter(|i| i.posted.is_some_and(|p| p >= oldest))
        .filter(|i| !search.seen_urls.contains(&i.url))
        .filter(|i| may_accept(i, search.home_country))
        .filter(|i| title_fits(&i.title, search.queries))
        .collect();
    // Likely open ones first, then the newest: the limit on jobs shouldn't go
    // to US-only roles the feed calls "Anywhere".
    items.sort_by_key(|i| {
        (
            std::cmp::Reverse(openness(i, search.home_country)),
            std::cmp::Reverse(i.posted),
        )
    });
    // One job is often in two feeds, or posted once per office.
    let mut seen = std::collections::HashSet::new();
    items.retain(|i| seen.insert((normalize_text(&i.company), normalize_text(&i.title))));
    items
        .into_iter()
        .take(search.max_jobs)
        .map(|i| DiscoveredJob {
            source_job_id: i.url.rsplit('/').next().map(String::from),
            title: i.title,
            company: i.company,
            url: i.url,
            location: if i.countries.is_empty() {
                format!("Remote ({})", i.region)
            } else {
                format!("Remote ({}; {})", i.region, i.countries)
            },
            posted_at: i.posted.map(|p| p.date_naive().to_string()),
            employment_type: Some(i.kind).filter(|k| !k.is_empty()),
            remote: Some("Remote".into()),
            details_complete: !i.description.is_empty(),
            description: i.description,
            ..Default::default()
        })
        .collect()
}

/// Rule out jobs the feed itself closes to the candidate's country.
fn may_accept(item: &Item, home: &str) -> bool {
    if !item.countries.is_empty() {
        return item.countries.to_lowercase().contains(&home.to_lowercase());
    }
    let region = item.region.to_lowercase();
    region.is_empty()
        || region.contains("anywhere")
        || region.contains(&home.to_lowercase())
        || (region.contains("asia") && is_in_asia(home))
}

/// A hint from the description, for ordering only: 1 when it says it hires
/// worldwide or names the home country, -1 when it reads as closed to
/// others, 0 when it says nothing.
fn openness(item: &Item, home: &str) -> i8 {
    const OPEN: &[&str] = &[
        "worldwide",
        "work from anywhere",
        "anywhere in the world",
        "any country",
        "all over the world",
        "around the world",
        "hire globally",
        "hiring globally",
        "apac",
    ];
    const CLOSED: &[&str] = &[
        "remote - united states",
        "remote - us",
        "remote - canada",
        "remote - poland",
        "us-based",
        "u.s.-based",
        "based in the united states",
        "based in the us",
        "located in the united states",
        "located in the us",
        "located in canada",
        "within the united states",
        "anywhere in the u.s",
        "anywhere in the us",
        "authorized to work in the u",
        "authorization to work in the u",
        "401(k)",
        "401k",
    ];
    let text = item.description.to_lowercase();
    let names_home = normalize_text(&text)
        .split_whitespace()
        .any(|w| w == home.to_lowercase());
    if CLOSED.iter().any(|p| text.contains(p)) {
        -1
    } else {
        i8::from(names_home || OPEN.iter().any(|p| text.contains(p)))
    }
}

fn is_in_asia(country: &str) -> bool {
    [
        "india",
        "pakistan",
        "bangladesh",
        "sri lanka",
        "nepal",
        "philippines",
        "indonesia",
        "vietnam",
        "malaysia",
        "singapore",
        "thailand",
        "japan",
        "south korea",
        "china",
        "taiwan",
        "hong kong",
    ]
    .contains(&country.trim().to_lowercase().as_str())
}

/// The feeds also carry sales, finance and executive roles. A title fits
/// when it shares a telling word with a target role ("node", "backend"), or
/// is a general developer title and the candidate targets one.
fn title_fits(title: &str, queries: &[String]) -> bool {
    const TOO_SENIOR: &[&str] = &[
        "principal",
        "staff",
        "director",
        "head",
        "vp",
        "chief",
        "cto",
        "manager",
        "intern",
    ];
    const GENERAL: &[&str] = &[
        "developer",
        "engineer",
        "software",
        "sde",
        "lead",
        "technical",
        "team",
        "senior",
        "junior",
        "js",
    ];
    let joined = |s: &str| {
        format!(" {} ", normalize_text(s))
            .replace(" full stack ", " fullstack ")
            .replace(" back end ", " backend ")
            .replace(" front end ", " frontend ")
    };
    let title = joined(title);
    let words: Vec<&str> = title.split_whitespace().collect();
    let wanted: Vec<String> = queries.iter().map(|q| joined(q)).collect();
    let wants = |w: &str| wanted.iter().any(|q| q.split_whitespace().any(|x| x == w));
    if words.iter().any(|w| TOO_SENIOR.contains(w) && !wants(w)) {
        return false;
    }
    let telling = wanted
        .iter()
        .flat_map(|q| q.split_whitespace())
        .any(|w| w.len() > 2 && !GENERAL.contains(&w) && words.contains(&w));
    let general = ["software engineer", "software developer", "web developer"]
        .iter()
        .any(|t| title.contains(t));
    let targets_development = wants("developer") || wants("engineer") || wants("sde");
    telling || (general && targets_development)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(title: &str, region: &str, country: &str, date: &str) -> String {
        format!(
            "<item><title>{title}</title><region>{region}</region><country>{country}</country>\
             <type>Full-Time</type><description>&lt;p&gt;Build &amp;amp; ship.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Node.js&lt;/li&gt;&lt;/ul&gt;</description>\
             <pubDate>{date}</pubDate><guid>https://weworkremotely.com/remote-jobs/{}</guid>\
             <link>https://weworkremotely.com/x?utm_source=rss</link></item>",
            crate::util::slugify(title)
        )
    }

    fn run(items: &[String], seen: &[String]) -> Vec<DiscoveredJob> {
        let queries = ["Full Stack Developer", "Node Js. Developer", "SDE"].map(String::from);
        let now = DateTime::parse_from_rfc2822("Sat, 19 Dec 2026 10:00:00 +0000")
            .unwrap()
            .with_timezone(&Utc);
        select(
            parse(&items.join("")),
            &Search {
                queries: &queries,
                home_country: "India",
                recency_days: 15,
                max_jobs: 10,
                seen_urls: seen,
            },
            now,
        )
    }

    const NEW: &str = "Fri, 18 Dec 2026 10:00:00 +0000";
    const OLD: &str = "Sun, 16 Jun 2024 18:08:52 +0000";
    const ANYWHERE: &str = "Anywhere in the World";

    #[test]
    fn reads_a_job_with_its_full_text() {
        let jobs = run(&[item("Acme: Full-Stack Engineer", ANYWHERE, "", NEW)], &[]);
        assert_eq!(jobs.len(), 1);
        let j = &jobs[0];
        assert_eq!(
            (j.company.as_str(), j.title.as_str()),
            ("Acme", "Full-Stack Engineer")
        );
        assert_eq!(j.description, "Build & ship.\nNode.js");
        assert_eq!(j.posted_at.as_deref(), Some("2026-12-18"));
        assert!(j.details_complete);
        assert!(j.url.ends_with("/acme-full-stack-engineer"));
    }

    #[test]
    fn leaves_out_jobs_closed_to_the_home_country() {
        let jobs = run(
            &[
                item("A: Node Developer", "USA Only", "", NEW),
                item("B: Node Developer", ANYWHERE, "Canada", NEW),
                item("C: Node Developer", ANYWHERE, "India, Japan", NEW),
                item("D: Node Developer", "Asia Only", "", NEW),
            ],
            &[],
        );
        let mut companies: Vec<&str> = jobs.iter().map(|j| j.company.as_str()).collect();
        companies.sort();
        assert_eq!(companies, ["C", "D"]);
    }

    #[test]
    fn leaves_out_old_seen_repeated_and_unrelated_jobs() {
        let seen = vec!["https://weworkremotely.com/remote-jobs/s-node-developer".to_string()];
        let jobs = run(
            &[
                item("O: Node Developer", ANYWHERE, "", OLD),
                item("S: Node Developer", ANYWHERE, "", NEW),
                item("T: Compensation Analyst", ANYWHERE, "", NEW),
                item("U: Staff Software Engineer", ANYWHERE, "", NEW),
                item("V: Software Engineer", ANYWHERE, "", NEW),
                item("V: Software Engineer", ANYWHERE, "", NEW),
            ],
            &seen,
        );
        assert_eq!(jobs.len(), 1);
        assert_eq!(jobs[0].company, "V");
    }

    #[test]
    fn likely_open_jobs_come_first() {
        let with = |title: &str, text: &str| {
            item(title, ANYWHERE, "", NEW).replace("ship.", &format!("ship. {text}"))
        };
        let jobs = run(
            &[
                with("A: Node Developer", "We offer a 401(k)."),
                with("B: Node Developer", "Join us."),
                with("C: Node Developer", "We hire worldwide."),
            ],
            &[],
        );
        let order: Vec<&str> = jobs.iter().map(|j| j.company.as_str()).collect();
        assert_eq!(order, ["C", "B", "A"]);
    }

    /// Against the real feeds: `cargo test -p offerpath-core --lib wwr -- --ignored --nocapture`.
    #[tokio::test]
    #[ignore = "reads the real feeds"]
    async fn real_feeds_still_parse() {
        let queries = [
            "Full Stack Developer",
            "MERN Stack Developer",
            "Node Js. Developer",
            "Backend Developer",
            "SDE",
        ]
        .map(String::from);
        let found = discover(&Search {
            queries: &queries,
            home_country: "India",
            recency_days: 15,
            max_jobs: 50,
            seen_urls: &[],
        })
        .await
        .unwrap();
        for j in &found.jobs {
            println!(
                "{} | {} | {} | {:?} | {} chars",
                j.company,
                j.title,
                j.location,
                j.posted_at,
                j.description.len()
            );
        }
        assert_eq!(found.failed, 0);
        assert!(!found.jobs.is_empty());
    }
}
