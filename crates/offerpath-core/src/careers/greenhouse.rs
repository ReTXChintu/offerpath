//! Greenhouse job boards: `boards.greenhouse.io/<board>`,
//! `job-boards.greenhouse.io/<board>` (and their `.eu.` twins), or a board
//! embedded in a company's own page (`…/embed/job_board?for=<board>`).
//!
//! `GET https://boards-api.greenhouse.io/v1/boards/<board>/jobs?content=true`
//! returns every open job with its description in one request, so keywords
//! are matched here rather than by the site.

use serde_json::Value;

use super::oracle::str_of;
use super::{html_to_text, CareersSite, Http, ListedJob, Listing};
use crate::error::{CoreError, CoreResult};

pub fn detect(parsed: &url::Url, host: &str, segments: &[&str]) -> Option<CareersSite> {
    let board_host = matches!(
        host,
        "boards.greenhouse.io"
            | "job-boards.greenhouse.io"
            | "boards.eu.greenhouse.io"
            | "job-boards.eu.greenhouse.io"
    );
    let api_host = matches!(
        host,
        "boards-api.greenhouse.io" | "api.greenhouse.io" | "boards-api.eu.greenhouse.io"
    );
    if !board_host && !api_host {
        return None;
    }
    // An embed names its board in the query.
    if let Some((_, board)) = parsed.query_pairs().find(|(k, _)| k == "for") {
        return board_site(&board);
    }
    let board = if api_host {
        // /v1/boards/<board>/…
        let at = segments.iter().position(|s| *s == "boards")?;
        segments.get(at + 1)?
    } else {
        segments.first().filter(|s| **s != "embed")?
    };
    board_site(board)
}

fn board_site(board: &str) -> Option<CareersSite> {
    let board = board.trim();
    (!board.is_empty()).then(|| CareersSite::Greenhouse {
        board: board.to_string(),
    })
}

/// Every job on the board that matches `keyword` (none: all), at most `max`.
pub async fn list(
    http: &dyn Http,
    site: &CareersSite,
    keyword: Option<&str>,
    max: usize,
) -> CoreResult<Listing> {
    let CareersSite::Greenhouse { board } = site else {
        return Err(CoreError::other("not a Greenhouse board"));
    };
    let url = format!(
        "https://boards-api.greenhouse.io/v1/boards/{}/jobs?content=true",
        super::oracle::encode(board)
    );
    let body = http.get(&url).await?.json()?;
    let jobs = body
        .get("jobs")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let total = body
        .get("meta")
        .and_then(|m| m.get("total"))
        .and_then(Value::as_u64)
        .map(|t| t as u32)
        .or(Some(jobs.len() as u32));
    let mut out = Listing {
        total,
        jobs: vec![],
    };
    for j in &jobs {
        if out.jobs.len() >= max {
            break;
        }
        let Some(job) = listed(j) else { continue };
        let department = job.department.clone().unwrap_or_default();
        if !matches_keyword(keyword, &[&job.title, &department]) {
            continue;
        }
        out.jobs.push(job);
    }
    Ok(out)
}

fn listed(j: &Value) -> Option<ListedJob> {
    let id = str_of(j, "id")?;
    let location = j
        .get("location")
        .and_then(|l| str_of(l, "name"))
        .unwrap_or_default();
    // An office's location usually ends with its country.
    let country = j
        .get("offices")
        .and_then(Value::as_array)
        .and_then(|o| o.iter().find_map(|o| str_of(o, "location")))
        .and_then(|l| l.rsplit_once(',').map(|(_, c)| c.trim().to_string()))
        .unwrap_or_default();
    Some(ListedJob {
        id,
        title: str_of(j, "title").unwrap_or_default(),
        location,
        country,
        other_locations: vec![],
        posted_at: str_of(j, "updated_at").map(|d| d.chars().take(10).collect()),
        workplace: None,
        department: j
            .get("departments")
            .and_then(|d| d.get(0))
            .and_then(|d| str_of(d, "name")),
        url: str_of(j, "absolute_url").unwrap_or_default(),
        description: str_of(j, "content").map(|c| html_to_text(&c)),
        detail_ref: None,
    })
}

/// Every word of the keyword appears in one of `fields` (case ignored);
/// no keyword matches everything. For boards that return all jobs at once.
pub(crate) fn matches_keyword(keyword: Option<&str>, fields: &[&str]) -> bool {
    let Some(keyword) = keyword.map(str::trim).filter(|k| !k.is_empty()) else {
        return true;
    };
    let haystack = fields.join(" ").to_lowercase();
    keyword
        .to_lowercase()
        .split_whitespace()
        .all(|word| haystack.contains(word))
}

#[cfg(test)]
mod tests {
    use super::super::testing::FixtureHttp;
    use super::super::{detect as detect_url, job_details, list_jobs, ListQuery};
    use super::*;

    const JOBS: &str = include_str!("fixtures/greenhouse-jobs.json");

    fn acme() -> CareersSite {
        CareersSite::Greenhouse {
            board: "acme".into(),
        }
    }

    #[test]
    fn greenhouse_boards_and_embeds_are_detected() {
        for url in [
            "https://boards.greenhouse.io/acme",
            "https://job-boards.greenhouse.io/acme/jobs/4012345",
            "https://job-boards.eu.greenhouse.io/acme",
            "https://boards.greenhouse.io/embed/job_board?for=acme",
            "https://boards-api.greenhouse.io/v1/boards/acme/jobs",
        ] {
            assert_eq!(detect_url(url), Some(acme()), "{url}");
        }
        assert_eq!(detect_url("https://boards.greenhouse.io/"), None);
        assert_eq!(detect_url("https://greenhouse.example.com/acme"), None);
    }

    #[test]
    fn an_embedded_board_is_found_in_the_page() {
        let html =
            r#"<script src="https://boards.greenhouse.io/embed/job_board/js?for=acme"></script>"#;
        assert_eq!(
            super::super::detect_in_html(html, "https://acme.example/careers"),
            Some(acme())
        );
    }

    #[tokio::test]
    async fn listing_reads_the_board_once_and_filters_by_keyword() {
        let http = FixtureHttp::new().get("boards-api.greenhouse.io/v1/boards/acme/jobs", JOBS);
        let query = ListQuery {
            keywords: vec!["engineer".into(), "sales".into()],
            max_jobs: 50,
            delay: std::time::Duration::ZERO,
        };
        let listing = list_jobs(&http, &acme(), &query).await.unwrap();
        let ids: Vec<_> = listing.jobs.iter().map(|j| j.id.as_str()).collect();
        // "sales" matches the Account Executive's department.
        assert_eq!(ids, ["4012345", "4012347", "4012346"]);
        assert_eq!(listing.total, Some(3));
        let first = &listing.jobs[0];
        assert_eq!(first.title, "Backend Engineer, Payments");
        assert_eq!(first.location, "Bengaluru, India");
        assert_eq!(first.country, "India");
        assert_eq!(first.department.as_deref(), Some("Engineering"));
        assert_eq!(first.posted_at.as_deref(), Some("2026-12-18"));
        assert_eq!(first.url, "https://boards.greenhouse.io/acme/jobs/4012345");
        // The listing already carries the description.
        assert_eq!(
            job_details(&http, &acme(), first).await.unwrap(),
            "We build payment APIs in Node.js.\n- 4+ years with Node.js\n- PostgreSQL"
        );
        assert!(http
            .urls()
            .iter()
            .all(|u| u == "https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true"));
    }

    #[tokio::test]
    async fn listing_stops_at_the_cap_and_reports_a_missing_board() {
        let http = FixtureHttp::new().get("boards-api.greenhouse.io", JOBS);
        let listing = list(&http, &acme(), None, 2).await.unwrap();
        assert_eq!(listing.jobs.len(), 2);

        let gone = FixtureHttp::new().status("GET", "boards-api.greenhouse.io", 404);
        assert!(list(&gone, &acme(), None, 10).await.is_err());
    }

    #[test]
    fn keywords_match_every_word() {
        assert!(matches_keyword(None, &["anything"]));
        assert!(matches_keyword(
            Some("backend engineer"),
            &["Backend Engineer, Payments"]
        ));
        assert!(!matches_keyword(
            Some("frontend engineer"),
            &["Backend Engineer"]
        ));
    }
}
