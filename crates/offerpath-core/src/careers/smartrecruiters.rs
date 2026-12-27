//! SmartRecruiters: `jobs.smartrecruiters.com/<company>` or
//! `careers.smartrecruiters.com/<company>`.
//!
//! - `GET https://api.smartrecruiters.com/v1/companies/<company>/postings?limit=100&offset=N[&q=…]`
//! - `GET https://api.smartrecruiters.com/v1/companies/<company>/postings/<id>` for the text.

use std::time::Duration;

use serde_json::Value;

use super::oracle::{country_name, encode, str_of};
use super::{html_to_text, CareersSite, Http, ListedJob, Listing};
use crate::error::{CoreError, CoreResult};

const API: &str = "https://api.smartrecruiters.com/v1/companies";
const PAGE: usize = 100;
const MAX_PAGES: usize = 20;

pub fn detect(host: &str, segments: &[&str]) -> Option<CareersSite> {
    let company = match host {
        "jobs.smartrecruiters.com" | "careers.smartrecruiters.com" => segments.first()?,
        // api.smartrecruiters.com/v1/companies/<company>/…
        "api.smartrecruiters.com" => {
            let at = segments.iter().position(|s| *s == "companies")?;
            segments.get(at + 1)?
        }
        _ => return None,
    };
    Some(CareersSite::SmartRecruiters {
        company: company.to_string(),
    })
}

/// One keyword's search (none: every posting), at most `max`.
pub async fn list(
    http: &dyn Http,
    site: &CareersSite,
    keyword: Option<&str>,
    max: usize,
    delay: Duration,
) -> CoreResult<Listing> {
    let CareersSite::SmartRecruiters { company } = site else {
        return Err(CoreError::other("not a SmartRecruiters careers site"));
    };
    let q = keyword
        .map(str::trim)
        .filter(|k| !k.is_empty())
        .map(|k| format!("&q={}", encode(k)))
        .unwrap_or_default();
    let mut out = Listing::default();
    let mut offset = 0;
    for page in 0..MAX_PAGES {
        if out.jobs.len() >= max {
            break;
        }
        if page > 0 {
            tokio::time::sleep(delay).await;
        }
        let url = format!(
            "{API}/{}/postings?limit={PAGE}&offset={offset}{q}",
            encode(company)
        );
        let body = http.get(&url).await?.json()?;
        if let Some(total) = body.get("totalFound").and_then(Value::as_u64) {
            out.total = Some(total as u32);
        }
        let content = body
            .get("content")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        if content.is_empty() {
            break;
        }
        offset += content.len();
        for p in &content {
            if out.jobs.len() >= max {
                break;
            }
            if let Some(job) = listed(p, company) {
                out.jobs.push(job);
            }
        }
        if out.total.is_some_and(|t| offset >= t as usize) {
            break;
        }
    }
    Ok(out)
}

fn listed(p: &Value, company: &str) -> Option<ListedJob> {
    let id = str_of(p, "id")?;
    let loc = p.get("location").cloned().unwrap_or(Value::Null);
    let country = str_of(&loc, "country")
        .map(|c| country_name(&c))
        .unwrap_or_default();
    let location = str_of(&loc, "fullLocation").unwrap_or_else(|| {
        [
            str_of(&loc, "city"),
            str_of(&loc, "region"),
            Some(country.clone()),
        ]
        .into_iter()
        .flatten()
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(", ")
    });
    Some(ListedJob {
        url: format!("https://jobs.smartrecruiters.com/{company}/{id}"),
        title: str_of(p, "name").unwrap_or_default(),
        location,
        country,
        other_locations: vec![],
        posted_at: str_of(p, "releasedDate").map(|d| d.chars().take(10).collect()),
        workplace: loc
            .get("remote")
            .and_then(Value::as_bool)
            .filter(|r| *r)
            .map(|_| "Remote".to_string()),
        department: p.get("department").and_then(|d| str_of(d, "label")),
        description: None,
        detail_ref: None,
        id,
    })
}

/// The job description, qualifications and additional information as text.
pub async fn details(http: &dyn Http, site: &CareersSite, job: &ListedJob) -> CoreResult<String> {
    let CareersSite::SmartRecruiters { company } = site else {
        return Err(CoreError::other("not a SmartRecruiters careers site"));
    };
    let body = http
        .get(&format!(
            "{API}/{}/postings/{}",
            encode(company),
            encode(&job.id)
        ))
        .await?
        .json()?;
    let sections = body
        .get("jobAd")
        .and_then(|a| a.get("sections"))
        .cloned()
        .unwrap_or(Value::Null);
    let mut parts = Vec::new();
    for (heading, key) in [
        ("", "jobDescription"),
        ("Qualifications", "qualifications"),
        ("Additional information", "additionalInformation"),
    ] {
        let text = sections
            .get(key)
            .and_then(|s| str_of(s, "text"))
            .map(|h| html_to_text(&h))
            .unwrap_or_default();
        if text.is_empty() {
            continue;
        }
        parts.push(if heading.is_empty() {
            text
        } else {
            format!("{heading}:\n{text}")
        });
    }
    Ok(parts.join("\n\n"))
}

#[cfg(test)]
mod tests {
    use super::super::testing::FixtureHttp;
    use super::super::{detect as detect_url, job_details, list_jobs, ListQuery};
    use super::*;

    const PAGE_1: &str = include_str!("fixtures/smartrecruiters-postings-1.json");
    const PAGE_2: &str = include_str!("fixtures/smartrecruiters-postings-2.json");
    const POSTING: &str = include_str!("fixtures/smartrecruiters-posting.json");

    fn acme() -> CareersSite {
        CareersSite::SmartRecruiters {
            company: "AcmeGroup".into(),
        }
    }

    #[test]
    fn smartrecruiters_links_are_detected() {
        for url in [
            "https://jobs.smartrecruiters.com/AcmeGroup",
            "https://careers.smartrecruiters.com/AcmeGroup/",
            "https://jobs.smartrecruiters.com/AcmeGroup/744000012345678-java-backend-developer",
            "https://api.smartrecruiters.com/v1/companies/AcmeGroup/postings",
        ] {
            assert_eq!(detect_url(url), Some(acme()), "{url}");
        }
        assert_eq!(detect_url("https://jobs.smartrecruiters.com/"), None);
    }

    #[tokio::test]
    async fn listing_pages_on_with_the_keyword() {
        let http = FixtureHttp::new()
            .get("offset=0&q=", PAGE_1)
            .get("offset=2&q=", PAGE_2);
        let query = ListQuery {
            keywords: vec!["backend developer".into()],
            max_jobs: 50,
            delay: Duration::ZERO,
        };
        let listing = list_jobs(&http, &acme(), &query).await.unwrap();
        assert_eq!(listing.total, Some(3));
        let ids: Vec<_> = listing.jobs.iter().map(|j| j.id.as_str()).collect();
        assert_eq!(
            ids,
            ["744000012345678", "744000012345679", "744000012345680"]
        );
        let first = &listing.jobs[0];
        assert_eq!(first.title, "Java Backend Developer");
        assert_eq!(first.location, "Bengaluru, KA, India");
        assert_eq!(first.country, "India");
        assert_eq!(first.workplace, None);
        assert_eq!(first.department.as_deref(), Some("Technology"));
        assert_eq!(first.posted_at.as_deref(), Some("2026-12-22"));
        assert_eq!(
            first.url,
            "https://jobs.smartrecruiters.com/AcmeGroup/744000012345678"
        );
        let second = &listing.jobs[1];
        assert_eq!(second.location, "Chennai, India");
        assert_eq!(second.workplace.as_deref(), Some("Remote"));
        assert_eq!(listing.jobs[2].country, "Ireland");
        let urls = http.urls();
        assert_eq!(urls.len(), 2);
        assert_eq!(
            urls[0],
            "https://api.smartrecruiters.com/v1/companies/AcmeGroup/postings?limit=100&offset=0&q=backend%20developer"
        );
    }

    #[tokio::test]
    async fn listing_stops_at_the_cap() {
        let http = FixtureHttp::new().get("offset=0", PAGE_1);
        let listing = list(&http, &acme(), None, 1, Duration::ZERO).await.unwrap();
        assert_eq!(listing.jobs.len(), 1);
        assert_eq!(http.urls().len(), 1);
        assert!(!http.urls()[0].contains("&q="));
    }

    #[tokio::test]
    async fn details_join_the_ad_sections() {
        let http = FixtureHttp::new().get("/postings/744000012345678", POSTING);
        let job = ListedJob {
            id: "744000012345678".into(),
            ..Default::default()
        };
        assert_eq!(
            job_details(&http, &acme(), &job).await.unwrap(),
            "Build Spring Boot services.\n\nQualifications:\n- 4+ years Java\n- Kafka\n\nAdditional information:\nHybrid, 3 days in office."
        );
    }
}
