//! Workday: `https://<tenant>.wdN.myworkdayjobs.com/[<locale>/]<site>`.
//!
//! The careers page's own search is public JSON:
//! `POST <host>/wday/cxs/<tenant>/<site>/jobs` with
//! `{"appliedFacets":{},"limit":20,"offset":N,"searchText":"…"}`, and each
//! job's details are `GET <host>/wday/cxs/<tenant>/<site><externalPath>`.

use std::time::Duration;

use chrono::Utc;
use once_cell::sync::Lazy;
use regex::Regex;
use serde_json::{json, Value};

use super::oracle::str_of;
use super::{html_to_text, CareersSite, Http, ListedJob, Listing};
use crate::error::{CoreError, CoreResult};

const PAGE: usize = 20;
const MAX_PAGES: usize = 20;

/// A Workday careers link: the tenant is the host's first label, the site
/// the first path segment after an optional locale (`en-US`).
pub fn detect(_parsed: &url::Url, host: &str, segments: &[&str]) -> Option<CareersSite> {
    static LOCALE: Lazy<Regex> =
        Lazy::new(|| Regex::new(r"^[a-zA-Z]{2}(-[a-zA-Z]{2})?$").expect("locale"));
    if !host.ends_with(".myworkdayjobs.com") {
        return None;
    }
    let tenant = host.split('.').next()?.to_string();
    // Already an API link: /wday/cxs/<tenant>/<site>/…
    let site = if segments.first() == Some(&"wday") {
        segments.get(3)?.to_string()
    } else {
        segments
            .iter()
            .find(|s| !LOCALE.is_match(s))
            .map(|s| s.to_string())?
    };
    if site.eq_ignore_ascii_case("job") || site.eq_ignore_ascii_case("details") {
        return None;
    }
    Some(CareersSite::Workday {
        host: format!("https://{host}"),
        tenant,
        site,
    })
}

/// One keyword's search (none: every job), at most `max`.
pub async fn list(
    http: &dyn Http,
    site: &CareersSite,
    keyword: Option<&str>,
    max: usize,
    delay: Duration,
) -> CoreResult<Listing> {
    let CareersSite::Workday { host, tenant, site } = site else {
        return Err(CoreError::other("not a Workday careers site"));
    };
    let url = format!("{host}/wday/cxs/{tenant}/{site}/jobs");
    let mut out = Listing::default();
    let mut offset = 0;
    for page in 0..MAX_PAGES {
        if out.jobs.len() >= max {
            break;
        }
        if page > 0 {
            tokio::time::sleep(delay).await;
        }
        let body = json!({
            "appliedFacets": {},
            "limit": PAGE,
            "offset": offset,
            "searchText": keyword.unwrap_or("").trim(),
        });
        let reply = http.post_json(&url, &body).await?.json()?;
        // Workday sends the total on the first page only (0 after it).
        if let Some(total) = reply
            .get("total")
            .and_then(Value::as_u64)
            .filter(|t| *t > 0)
        {
            out.total = Some(total as u32);
        }
        let postings = reply
            .get("jobPostings")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        if postings.is_empty() {
            break;
        }
        offset += postings.len();
        for p in &postings {
            if out.jobs.len() >= max {
                break;
            }
            if let Some(job) = listed(p, host, site) {
                out.jobs.push(job);
            }
        }
        if out.total.is_some_and(|t| offset >= t as usize) {
            break;
        }
    }
    Ok(out)
}

fn listed(p: &Value, host: &str, site: &str) -> Option<ListedJob> {
    let path = str_of(p, "externalPath")?;
    let id = p
        .get("bulletFields")
        .and_then(|b| b.get(0))
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .map(String::from)
        .or_else(|| {
            path.rsplit('/')
                .next()
                .map(|last| last.rsplit('_').next().unwrap_or(last).to_string())
        })?;
    let location = str_of(p, "locationsText").unwrap_or_default();
    // "Bangalore, India" names its country; "2 Locations" doesn't.
    let country = location
        .rsplit_once(',')
        .map(|(_, c)| c.trim().to_string())
        .unwrap_or_default();
    Some(ListedJob {
        id,
        title: str_of(p, "title").unwrap_or_default(),
        location,
        country,
        other_locations: vec![],
        posted_at: str_of(p, "postedOn").and_then(|t| posted_date(&t)),
        workplace: None,
        department: None,
        url: format!("{host}/en-US/{site}{path}"),
        description: None,
        detail_ref: Some(path),
    })
}

/// "Posted Today" / "Posted Yesterday" / "Posted 3 Days Ago" as a date;
/// "Posted 30+ Days Ago" says too little.
fn posted_date(text: &str) -> Option<String> {
    static DAYS: Lazy<Regex> =
        Lazy::new(|| Regex::new(r"(?i)posted\s+(\d+)\s+days?\s+ago").expect("days ago"));
    let lower = text.to_lowercase();
    let days = if lower.contains("today") {
        0
    } else if lower.contains("yesterday") {
        1
    } else {
        DAYS.captures(text)?[1].parse::<i64>().ok()?
    };
    Some((Utc::now().date_naive() - chrono::Duration::days(days)).to_string())
}

/// The job's description as text.
pub async fn details(http: &dyn Http, site: &CareersSite, job: &ListedJob) -> CoreResult<String> {
    let CareersSite::Workday { host, tenant, site } = site else {
        return Err(CoreError::other("not a Workday careers site"));
    };
    let path = job
        .detail_ref
        .clone()
        .or_else(|| {
            job.url
                .split_once(&format!("/{site}/"))
                .map(|(_, rest)| format!("/{rest}"))
        })
        .ok_or_else(|| CoreError::other(format!("no Workday path for job {}", job.id)))?;
    let body = http
        .get(&format!("{host}/wday/cxs/{tenant}/{site}{path}"))
        .await?
        .json()?;
    Ok(body
        .get("jobPostingInfo")
        .and_then(|i| str_of(i, "jobDescription"))
        .map(|h| html_to_text(&h))
        .unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use super::super::testing::FixtureHttp;
    use super::super::{detect as detect_url, job_details, list_jobs, ListQuery};
    use super::*;

    const JOBS_1: &str = include_str!("fixtures/workday-jobs-1.json");
    const JOBS_2: &str = include_str!("fixtures/workday-jobs-2.json");
    const JOB: &str = include_str!("fixtures/workday-job.json");

    fn acme() -> CareersSite {
        CareersSite::Workday {
            host: "https://acme.wd5.myworkdayjobs.com".into(),
            tenant: "acme".into(),
            site: "External".into(),
        }
    }

    #[test]
    fn workday_links_are_detected_with_or_without_a_locale() {
        for url in [
            "https://acme.wd5.myworkdayjobs.com/en-US/External",
            "https://acme.wd5.myworkdayjobs.com/External",
            "https://acme.wd5.myworkdayjobs.com/en-US/External/job/Bangalore/Senior-NET-Developer_JR101",
            "acme.wd5.myworkdayjobs.com/wday/cxs/acme/External/jobs",
        ] {
            assert_eq!(detect_url(url), Some(acme()), "{url}");
        }
        assert_eq!(detect_url("https://acme.wd5.myworkdayjobs.com/"), None);
        assert_eq!(detect_url("https://example.com/External"), None);
    }

    #[tokio::test]
    async fn listing_posts_the_search_and_pages_on() {
        // Both pages share one URL: answer them in order instead of by URL.
        let http = PagedPosts {
            inner: FixtureHttp::new(),
            pages: vec![JOBS_1, JOBS_2],
        };
        let listing = list_jobs(
            &http,
            &acme(),
            &ListQuery {
                keywords: vec![".NET".into()],
                max_jobs: 50,
                delay: Duration::ZERO,
            },
        )
        .await
        .unwrap();
        assert_eq!(listing.total, Some(3));
        let ids: Vec<_> = listing.jobs.iter().map(|j| j.id.as_str()).collect();
        assert_eq!(
            ids,
            ["JR101", "JR102", "JR103"],
            "id from the path when no bullet"
        );
        let first = &listing.jobs[0];
        assert_eq!(first.title, "Senior .NET Developer");
        assert_eq!(first.location, "Bangalore, India");
        assert_eq!(first.country, "India");
        assert_eq!(listing.jobs[1].country, "");
        assert_eq!(
            first.posted_at.as_deref(),
            Some(Utc::now().date_naive().to_string().as_str())
        );
        assert_eq!(listing.jobs[2].posted_at, None, "30+ days says too little");
        assert_eq!(
            first.url,
            "https://acme.wd5.myworkdayjobs.com/en-US/External/job/Bangalore/Senior-NET-Developer_JR101"
        );
        let requests = http.inner.requests.lock().unwrap().clone();
        assert_eq!(requests.len(), 2);
        let (method, url, body) = &requests[0];
        assert_eq!(method, "POST");
        assert_eq!(
            url,
            "https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/External/jobs"
        );
        let body = body.clone().unwrap();
        assert_eq!(body["searchText"], ".NET");
        assert_eq!(body["offset"], 0);
        assert_eq!(body["limit"], 20);
        assert_eq!(requests[1].2.clone().unwrap()["offset"], 2);
    }

    #[tokio::test]
    async fn listing_stops_at_the_cap() {
        let http = FixtureHttp::new().post("/wday/cxs/acme/External/jobs", JOBS_1);
        let listing = list(&http, &acme(), None, 1, Duration::ZERO).await.unwrap();
        assert_eq!(listing.jobs.len(), 1);
        let requests = http.requests.lock().unwrap().clone();
        assert_eq!(requests.len(), 1);
        assert_eq!(requests[0].2.clone().unwrap()["searchText"], "");
    }

    #[tokio::test]
    async fn details_read_the_job_description() {
        let http = FixtureHttp::new().get(
            "/wday/cxs/acme/External/job/Bangalore/Senior-NET-Developer_JR101",
            JOB,
        );
        let job = ListedJob {
            id: "JR101".into(),
            detail_ref: Some("/job/Bangalore/Senior-NET-Developer_JR101".into()),
            ..Default::default()
        };
        let text = job_details(&http, &acme(), &job).await.unwrap();
        assert_eq!(
            text,
            "About the role\nBuild services with C# and ASP.NET Core.\n- 5+ years of .NET\n- SQL Server"
        );
    }

    /// Answers each POST with the next page, recording it in `inner`.
    struct PagedPosts {
        inner: FixtureHttp,
        pages: Vec<&'static str>,
    }

    #[async_trait::async_trait]
    impl Http for PagedPosts {
        async fn get(&self, url: &str) -> CoreResult<super::super::HttpReply> {
            Http::get(&self.inner, url).await
        }
        async fn post_json(&self, url: &str, body: &Value) -> CoreResult<super::super::HttpReply> {
            let _ = Http::post_json(&self.inner, url, body).await;
            let n = self.inner.requests.lock().unwrap().len();
            Ok(super::super::HttpReply {
                final_url: url.into(),
                status: 200,
                body: self.pages.get(n - 1).copied().unwrap_or("{}").into(),
            })
        }
    }
}
