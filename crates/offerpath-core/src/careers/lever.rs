//! Lever: `jobs.lever.co/<company>` (or `jobs.eu.lever.co`).
//!
//! `GET https://api.lever.co/v0/postings/<company>?mode=json` returns every
//! open posting with its full text in one request; keywords are matched here.

use chrono::{TimeZone, Utc};
use serde_json::Value;

use super::greenhouse::matches_keyword;
use super::oracle::{country_name, str_of};
use super::{html_to_text, CareersSite, Http, ListedJob, Listing};
use crate::error::{CoreError, CoreResult};

pub fn detect(host: &str, segments: &[&str]) -> Option<CareersSite> {
    let eu = match host {
        "jobs.lever.co" | "api.lever.co" => false,
        "jobs.eu.lever.co" | "api.eu.lever.co" => true,
        _ => return None,
    };
    // api.lever.co/v0/postings/<company>
    let company = if host.starts_with("api.") {
        let at = segments.iter().position(|s| *s == "postings")?;
        segments.get(at + 1)?
    } else {
        segments.first()?
    };
    Some(CareersSite::Lever {
        company: company.to_string(),
        eu,
    })
}

/// Every posting that matches `keyword` (none: all), at most `max`.
pub async fn list(
    http: &dyn Http,
    site: &CareersSite,
    keyword: Option<&str>,
    max: usize,
) -> CoreResult<Listing> {
    let CareersSite::Lever { company, eu } = site else {
        return Err(CoreError::other("not a Lever careers site"));
    };
    let api = if *eu {
        "https://api.eu.lever.co"
    } else {
        "https://api.lever.co"
    };
    let url = format!(
        "{api}/v0/postings/{}?mode=json",
        super::oracle::encode(company)
    );
    let body = http.get(&url).await?.json()?;
    let postings = body.as_array().cloned().unwrap_or_default();
    let mut out = Listing {
        total: Some(postings.len() as u32),
        jobs: vec![],
    };
    for p in &postings {
        if out.jobs.len() >= max {
            break;
        }
        let Some(job) = listed(p) else { continue };
        let department = job.department.clone().unwrap_or_default();
        if matches_keyword(keyword, &[&job.title, &department]) {
            out.jobs.push(job);
        }
    }
    Ok(out)
}

fn listed(p: &Value) -> Option<ListedJob> {
    let id = str_of(p, "id")?;
    let categories = p.get("categories").cloned().unwrap_or(Value::Null);
    let location = str_of(&categories, "location").unwrap_or_default();
    let other_locations = categories
        .get("allLocations")
        .and_then(Value::as_array)
        .map(|all| {
            all.iter()
                .filter_map(Value::as_str)
                .filter(|l| *l != location)
                .map(String::from)
                .collect()
        })
        .unwrap_or_default();
    Some(ListedJob {
        id,
        title: str_of(p, "text").unwrap_or_default(),
        location,
        country: str_of(p, "country")
            .map(|c| country_name(&c))
            .unwrap_or_default(),
        other_locations,
        posted_at: p
            .get("createdAt")
            .and_then(Value::as_i64)
            .and_then(|ms| Utc.timestamp_millis_opt(ms).single())
            .map(|d| d.date_naive().to_string()),
        workplace: str_of(p, "workplaceType").and_then(|w| workplace(&w)),
        department: str_of(&categories, "team").or_else(|| str_of(&categories, "department")),
        url: str_of(p, "hostedUrl").unwrap_or_default(),
        description: Some(description(p)).filter(|d| !d.is_empty()),
        detail_ref: None,
    })
}

fn workplace(raw: &str) -> Option<String> {
    Some(
        match raw.to_lowercase().as_str() {
            "onsite" | "on-site" => "On-site",
            "hybrid" => "Hybrid",
            "remote" => "Remote",
            _ => return None,
        }
        .into(),
    )
}

/// The opening text, each list with its heading, and the closing text.
fn description(p: &Value) -> String {
    let mut parts = Vec::new();
    if let Some(intro) = str_of(p, "descriptionPlain") {
        parts.push(intro);
    }
    for list in p
        .get("lists")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        let items = str_of(list, "content")
            .map(|c| html_to_text(&c))
            .unwrap_or_default();
        if items.is_empty() {
            continue;
        }
        parts.push(match str_of(list, "text") {
            Some(heading) => format!("{heading}:\n{items}"),
            None => items,
        });
    }
    if let Some(outro) = str_of(p, "additionalPlain") {
        parts.push(outro);
    }
    parts.join("\n\n")
}

#[cfg(test)]
mod tests {
    use super::super::testing::FixtureHttp;
    use super::super::{detect as detect_url, list_jobs, ListQuery};
    use super::*;

    const POSTINGS: &str = include_str!("fixtures/lever-postings.json");

    fn acme(eu: bool) -> CareersSite {
        CareersSite::Lever {
            company: "acme".into(),
            eu,
        }
    }

    #[test]
    fn lever_links_are_detected() {
        assert_eq!(detect_url("https://jobs.lever.co/acme"), Some(acme(false)));
        assert_eq!(
            detect_url("https://jobs.lever.co/acme/5f1c2d3e-0000-4000-8000-000000000001"),
            Some(acme(false))
        );
        assert_eq!(detect_url("jobs.eu.lever.co/acme"), Some(acme(true)));
        assert_eq!(
            detect_url("https://api.lever.co/v0/postings/acme?mode=json"),
            Some(acme(false))
        );
        assert_eq!(detect_url("https://jobs.lever.co/"), None);
    }

    #[tokio::test]
    async fn listing_reads_every_posting_and_filters_by_keyword() {
        let http = FixtureHttp::new().get("api.lever.co/v0/postings/acme", POSTINGS);
        let query = ListQuery {
            keywords: vec!["software engineer".into()],
            max_jobs: 10,
            delay: std::time::Duration::ZERO,
        };
        let listing = list_jobs(&http, &acme(false), &query).await.unwrap();
        assert_eq!(listing.jobs.len(), 1);
        let job = &listing.jobs[0];
        assert_eq!(job.id, "5f1c2d3e-0000-4000-8000-000000000001");
        assert_eq!(job.title, "Software Engineer - Platform");
        assert_eq!(job.location, "Bengaluru");
        assert_eq!(job.other_locations, ["Pune"]);
        assert_eq!(job.country, "India");
        assert_eq!(job.workplace.as_deref(), Some("Hybrid"));
        assert_eq!(job.department.as_deref(), Some("Platform"));
        assert_eq!(job.posted_at.as_deref(), Some("2026-12-23"));
        assert_eq!(
            job.description.as_deref(),
            Some(
                "Acme builds developer tools.\n\nWhat you'll do:\n- Build APIs in TypeScript\n- Own services end to end\n\nWhat we look for:\n- 3+ years of backend work\n\nWe offer health insurance."
            )
        );
        assert_eq!(
            http.urls(),
            ["https://api.lever.co/v0/postings/acme?mode=json"]
        );
    }

    #[tokio::test]
    async fn the_eu_site_uses_the_eu_api_and_the_cap_holds() {
        let http = FixtureHttp::new().get("api.eu.lever.co/v0/postings/acme", POSTINGS);
        let listing = list(&http, &acme(true), None, 1).await.unwrap();
        assert_eq!(listing.jobs.len(), 1);
        assert_eq!(listing.total, Some(2));
        assert!(http.urls()[0].starts_with("https://api.eu.lever.co/"));
        let all = list(&http, &acme(true), None, 10).await.unwrap();
        assert_eq!(all.jobs[1].country, "Germany");
        assert_eq!(all.jobs[1].workplace.as_deref(), Some("On-site"));
    }
}
