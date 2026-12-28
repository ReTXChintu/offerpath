//! Oracle Recruiting Cloud (Oracle Fusion HCM "Candidate Experience").
//!
//! A company's careers domain (`careers.honeywell.com/en/sites/Honeywell`)
//! is a front for an Oracle Cloud host (`ibqbjb.fa.ocs.oraclecloud.com`).
//! The page names that host and its site number in its own HTML
//! (`data-apibaseurl`, `data-sitenumber`); some domains also redirect their
//! `hcmRestApi` path to it. The job search and each job's details are then
//! public JSON:
//!
//! - `recruitingCEJobRequisitions?…finder=findReqs;siteNumber=CX_1,keyword="…",limit=25,offset=N,sortBy=POSTING_DATES_DESC`
//! - `recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id="…",siteNumber=CX_1`

use std::time::Duration;

use once_cell::sync::Lazy;
use regex::Regex;
use serde_json::Value;

use super::{html_to_text, CareersSite, Http, ListedJob, Listing};
use crate::error::{CoreError, CoreResult};

/// Jobs per page; Oracle's own page size.
const PAGE: usize = 25;
/// Never more pages than this in one search.
const MAX_PAGES: usize = 20;
const API: &str = "/hcmRestApi/resources/latest";

/// Try the pasted domain as an Oracle front: its `hcmRestApi` answers JSON,
/// possibly after a redirect to the real host. `None` when it doesn't.
pub async fn probe(http: &dyn Http, url: &str) -> CoreResult<Option<CareersSite>> {
    let Some(origin) = origin_of(url) else {
        return Ok(None);
    };
    let from_url = site_number_in(url);
    let number = from_url.clone().unwrap_or_else(|| "CX_1".into());
    let probe = format!(
        "{origin}{API}/recruitingCEJobRequisitions?onlyData=true&finder=findReqs;siteNumber={},limit=1",
        encode(&number)
    );
    let Ok(reply) = http.get(&probe).await else {
        return Ok(None);
    };
    let answers = reply
        .json()
        .ok()
        .is_some_and(|v| v.get("items").is_some_and(Value::is_array));
    if !answers {
        return Ok(None);
    }
    let host = origin_of(&reply.final_url).unwrap_or(origin);
    // The site number, when the link didn't carry it, is in the page.
    let site_number = match from_url {
        Some(n) => n,
        None => match http.get(url).await {
            Ok(page) if page.ok() => site_number_in_html(&page.body).unwrap_or(number),
            _ => number,
        },
    };
    Ok(Some(CareersSite::Oracle {
        page_base: page_base(url, &host, &site_number),
        host,
        site_number,
    }))
}

/// A careers page that carries Oracle Candidate Experience settings.
pub fn detect_in_html(html: &str, page_url: &str) -> Option<CareersSite> {
    static API_BASE: Lazy<Regex> = Lazy::new(|| {
        Regex::new(
            r#"data-apibaseurl\s*=\s*["'](https://[a-z0-9.-]+\.oraclecloud\.com)(?::\d+)?/?["']"#,
        )
        .expect("api base")
    });
    static ANY_HOST: Lazy<Regex> =
        Lazy::new(|| Regex::new(r"https://[a-z0-9.-]+\.oraclecloud\.com").expect("oracle host"));
    let host = match API_BASE.captures(html) {
        Some(c) => c[1].to_string(),
        None => {
            if !html.contains("CandidateExperience") {
                return None;
            }
            ANY_HOST.find(html)?.as_str().to_string()
        }
    };
    let site_number = site_number_in_html(html)
        .or_else(|| site_number_in(page_url))
        .unwrap_or_else(|| "CX_1".into());
    Some(CareersSite::Oracle {
        page_base: page_base(page_url, &host, &site_number),
        host,
        site_number,
    })
}

/// One keyword's search (none: every job), newest first, at most `max`.
pub async fn list(
    http: &dyn Http,
    site: &CareersSite,
    keyword: Option<&str>,
    max: usize,
    delay: Duration,
) -> CoreResult<Listing> {
    let CareersSite::Oracle {
        host,
        site_number,
        page_base,
    } = site
    else {
        return Err(CoreError::other("not an Oracle careers site"));
    };
    let keyword = keyword
        .map(|k| k.replace('"', " ").trim().to_string())
        .filter(|k| !k.is_empty())
        .map(|k| format!(",keyword=%22{}%22", encode(&k)))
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
            "{host}{API}/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber={}{keyword},limit={PAGE},offset={offset},sortBy=POSTING_DATES_DESC",
            encode(site_number)
        );
        let body = http.get(&url).await?.json()?;
        let search = body
            .get("items")
            .and_then(|i| i.get(0))
            .cloned()
            .unwrap_or(Value::Null);
        if let Some(total) = search.get("TotalJobsCount").and_then(Value::as_u64) {
            out.total = Some(total as u32);
        }
        let list = search
            .get("requisitionList")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        if list.is_empty() {
            break;
        }
        offset += list.len();
        for r in &list {
            if out.jobs.len() >= max {
                break;
            }
            if let Some(job) = listed(r, page_base) {
                out.jobs.push(job);
            }
        }
        if out.total.is_some_and(|t| offset >= t as usize) {
            break;
        }
    }
    Ok(out)
}

fn listed(r: &Value, page_base: &str) -> Option<ListedJob> {
    let id = str_of(r, "Id")?;
    Some(ListedJob {
        url: format!("{page_base}/job/{id}"),
        title: str_of(r, "Title").unwrap_or_default(),
        location: str_of(r, "PrimaryLocation").unwrap_or_default(),
        country: str_of(r, "PrimaryLocationCountry")
            .map(|c| country_name(&c))
            .unwrap_or_default(),
        other_locations: r
            .get("secondaryLocations")
            .and_then(Value::as_array)
            .map(|list| {
                list.iter()
                    .filter_map(|l| {
                        str_of(l, "Name")
                            .or_else(|| str_of(l, "LocationName"))
                            .or_else(|| l.as_str().map(String::from))
                    })
                    .collect()
            })
            .unwrap_or_default(),
        posted_at: str_of(r, "PostedDate").map(|d| d.chars().take(10).collect()),
        workplace: str_of(r, "WorkplaceType"),
        department: str_of(r, "JobFamily").or_else(|| str_of(r, "Department")),
        description: None,
        detail_ref: None,
        id,
    })
}

/// The job's description, responsibilities and qualifications as text.
pub async fn details(http: &dyn Http, site: &CareersSite, job: &ListedJob) -> CoreResult<String> {
    let CareersSite::Oracle {
        host, site_number, ..
    } = site
    else {
        return Err(CoreError::other("not an Oracle careers site"));
    };
    let url = format!(
        "{host}{API}/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22{}%22,siteNumber={}",
        encode(&job.id),
        encode(site_number)
    );
    let body = http.get(&url).await?.json()?;
    let item = body
        .get("items")
        .and_then(|i| i.get(0))
        .ok_or_else(|| CoreError::Network(format!("{host} has no job {}", job.id)))?;
    let mut parts = Vec::new();
    for (heading, key) in [
        ("", "ExternalDescriptionStr"),
        ("Responsibilities", "ExternalResponsibilitiesStr"),
        ("Qualifications", "ExternalQualificationsStr"),
    ] {
        let text = str_of(item, key)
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
    if parts.is_empty() {
        if let Some(short) = str_of(item, "ShortDescriptionStr") {
            parts.push(html_to_text(&short));
        }
    }
    Ok(parts.join("\n\n"))
}

// ---- helpers (shared with the other readers) ----------------------------------------------

/// A non-empty string field.
pub(crate) fn str_of(v: &Value, key: &str) -> Option<String> {
    match v.get(key)? {
        Value::String(s) if !s.trim().is_empty() => Some(s.trim().to_string()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

/// Percent-encode everything but unreserved characters (for query values
/// and Oracle's finder parameters, where `,` `;` `"` and spaces matter).
pub(crate) fn encode(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

/// A country's name from the two-letter code sites use; anything else as given.
pub(crate) fn country_name(code: &str) -> String {
    let name = match code.trim().to_ascii_uppercase().as_str() {
        "IN" => "India",
        "US" => "United States",
        "GB" | "UK" => "United Kingdom",
        "IE" => "Ireland",
        "DE" => "Germany",
        "NL" => "Netherlands",
        "FR" => "France",
        "ES" => "Spain",
        "IT" => "Italy",
        "PL" => "Poland",
        "CZ" => "Czechia",
        "RO" => "Romania",
        "SE" => "Sweden",
        "CH" => "Switzerland",
        "AU" => "Australia",
        "NZ" => "New Zealand",
        "CA" => "Canada",
        "MX" => "Mexico",
        "BR" => "Brazil",
        "SG" => "Singapore",
        "MY" => "Malaysia",
        "PH" => "Philippines",
        "CN" => "China",
        "JP" => "Japan",
        "KR" => "South Korea",
        "AE" => "United Arab Emirates",
        "SA" => "Saudi Arabia",
        "IL" => "Israel",
        "ZA" => "South Africa",
        _ => return code.trim().to_string(),
    };
    name.into()
}

/// `https://host[:port]` of a URL.
fn origin_of(url: &str) -> Option<String> {
    let parsed = url::Url::parse(url).ok()?;
    let host = parsed.host_str()?;
    Some(match parsed.port() {
        Some(port) if port != 443 && port != 80 => {
            format!("{}://{host}:{port}", parsed.scheme())
        }
        _ => format!("{}://{host}", parsed.scheme()),
    })
}

/// `CX_1` from a link such as `…/sites/CX_1/requisitions`.
fn site_number_in(url: &str) -> Option<String> {
    static IN_URL: Lazy<Regex> =
        Lazy::new(|| Regex::new(r"(?i)/sites/(CX_\d+)\b").expect("site in url"));
    IN_URL.captures(url).map(|c| c[1].to_uppercase())
}

fn site_number_in_html(html: &str) -> Option<String> {
    static ATTR: Lazy<Regex> = Lazy::new(|| {
        Regex::new(r#"(?i)(?:data-sitenumber|siteNumber)["']?\s*[:=]\s*["']?(CX_\d+)"#)
            .expect("site number")
    });
    ATTR.captures(html).map(|c| c[1].to_uppercase())
}

/// The careers page jobs link to: the pasted page up to `/sites/<name>`,
/// or the Oracle host's own Candidate Experience page.
fn page_base(page_url: &str, host: &str, site_number: &str) -> String {
    static SITES: Lazy<Regex> = Lazy::new(|| {
        Regex::new(r"^(https?://[^/?#]+(?:/[^/?#]+)*?/sites/[^/?#]+)").expect("sites")
    });
    match SITES.captures(page_url) {
        Some(c) => c[1].trim_end_matches('/').to_string(),
        None => format!("{host}/hcmUI/CandidateExperience/en/sites/{site_number}"),
    }
}

#[cfg(test)]
mod tests {
    use super::super::testing::FixtureHttp;
    use super::super::{job_details, list_jobs, resolve, CareersSystem, ListQuery};
    use super::*;

    const PAGE_HTML: &str = include_str!("fixtures/oracle-page.html");
    const LIST_1: &str = include_str!("fixtures/oracle-list-1.json");
    const LIST_2: &str = include_str!("fixtures/oracle-list-2.json");
    const DETAIL: &str = include_str!("fixtures/oracle-detail.json");
    const HOST: &str = "https://ibqbjb.fa.ocs.oraclecloud.com";

    fn honeywell() -> CareersSite {
        CareersSite::Oracle {
            host: HOST.into(),
            site_number: "CX_1".into(),
            page_base: "https://careers.honeywell.com/en/sites/Honeywell".into(),
        }
    }

    fn query(max: usize, keywords: &[&str]) -> ListQuery {
        ListQuery {
            keywords: keywords.iter().map(|k| k.to_string()).collect(),
            max_jobs: max,
            delay: Duration::ZERO,
        }
    }

    #[tokio::test]
    async fn a_honeywell_link_resolves_to_its_oracle_host_from_the_page() {
        // The domain's own hcmRestApi path ends on an HTML 404 page; the
        // careers page names the real host and site number.
        let http = FixtureHttp::new()
            .redirect(
                "careers.honeywell.com/hcmRestApi",
                "https://careers.honeywell.com/errors/404",
                "<!doctype html><title>Page not found</title>",
            )
            .get("careers.honeywell.com/en/sites/Honeywell", PAGE_HTML);
        let site = resolve(&http, "https://careers.honeywell.com/en/sites/Honeywell")
            .await
            .unwrap();
        assert_eq!(site, honeywell());
        assert_eq!(site.system(), CareersSystem::Oracle);
    }

    #[tokio::test]
    async fn a_domain_that_redirects_its_api_gives_the_real_host() {
        let http = FixtureHttp::new()
            .redirect(
                "careers.example.com/hcmRestApi",
                "https://abcd.fa.ocs.oraclecloud.com/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true",
                r#"{"items":[{"TotalJobsCount":10,"requisitionList":[]}]}"#,
            )
            .get(
                "careers.example.com/en/sites/Example",
                r#"<div data-sitenumber="CX_2"></div>"#,
            );
        let site = probe(&http, "https://careers.example.com/en/sites/Example")
            .await
            .unwrap()
            .unwrap();
        assert_eq!(
            site,
            CareersSite::Oracle {
                host: "https://abcd.fa.ocs.oraclecloud.com".into(),
                site_number: "CX_2".into(),
                page_base: "https://careers.example.com/en/sites/Example".into(),
            }
        );
    }

    #[tokio::test]
    async fn a_domain_that_is_not_oracle_probes_to_none() {
        let http = FixtureHttp::new().get("example.org", "<html>hello</html>");
        assert_eq!(
            probe(&http, "https://example.org/careers").await.unwrap(),
            None
        );
        assert_eq!(
            detect_in_html("<html>hello</html>", "https://example.org"),
            None
        );
    }

    #[test]
    fn an_oracle_hosted_page_uses_its_own_candidate_experience_link() {
        let html = r#"<script src="https://xyz.fa.em2.oraclecloud.com/hcmUI/CandidateExperience/app.js"></script>"#;
        let site = detect_in_html(
            html,
            "https://xyz.fa.em2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_3/requisitions",
        )
        .unwrap();
        assert_eq!(
            site,
            CareersSite::Oracle {
                host: "https://xyz.fa.em2.oraclecloud.com".into(),
                site_number: "CX_3".into(),
                page_base:
                    "https://xyz.fa.em2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_3"
                        .into(),
            }
        );
    }

    #[tokio::test]
    async fn listing_pages_through_the_search_with_the_keyword() {
        let http = FixtureHttp::new()
            .get("offset=0,", LIST_1)
            .get("offset=2,", LIST_2);
        let listing = list_jobs(&http, &honeywell(), &query(50, &[".NET developer"]))
            .await
            .unwrap();
        assert_eq!(listing.total, Some(3));
        let ids: Vec<_> = listing.jobs.iter().map(|j| j.id.as_str()).collect();
        assert_eq!(ids, ["163530", "163605", "164541"]);
        let second = &listing.jobs[1];
        assert_eq!(second.title, "Sr Advanced Cyb Sec Archt/Engr");
        assert_eq!(second.location, "Bengaluru, Karnataka, India");
        assert_eq!(second.country, "India");
        assert_eq!(second.other_locations, ["Hyderabad, Telangana, India"]);
        assert_eq!(second.posted_at.as_deref(), Some("2026-12-24"));
        assert_eq!(second.workplace.as_deref(), Some("Hybrid"));
        assert_eq!(listing.jobs[0].workplace, None);
        assert_eq!(
            second.url,
            "https://careers.honeywell.com/en/sites/Honeywell/job/163605"
        );
        let urls = http.urls();
        assert_eq!(urls.len(), 2, "stops once the total is reached");
        assert!(urls[0].starts_with(HOST), "{}", urls[0]);
        assert!(
            urls[0].contains("finder=findReqs;siteNumber=CX_1,keyword=%22.NET%20developer%22,limit=25,offset=0,sortBy=POSTING_DATES_DESC"),
            "{}",
            urls[0]
        );
        assert!(urls[0].contains("expand=requisitionList.secondaryLocations"));
    }

    #[tokio::test]
    async fn listing_stops_at_the_cap() {
        let http = FixtureHttp::new()
            .get("offset=0,", LIST_1)
            .get("offset=2,", LIST_2);
        let listing = list_jobs(&http, &honeywell(), &query(1, &[]))
            .await
            .unwrap();
        assert_eq!(listing.jobs.len(), 1);
        assert_eq!(http.urls().len(), 1);
        assert!(!http.urls()[0].contains("keyword"), "no keyword: every job");
    }

    #[tokio::test]
    async fn details_join_description_responsibilities_and_qualifications() {
        let http = FixtureHttp::new().get("recruitingCEJobRequisitionDetails", DETAIL);
        let job = ListedJob {
            id: "163605".into(),
            ..Default::default()
        };
        let text = job_details(&http, &honeywell(), &job).await.unwrap();
        assert_eq!(
            text,
            "Join Honeywell as a security architect for industrial systems.\n\n\
             Responsibilities:\n- Design secure network architectures\n- Review threat models\n\n\
             Qualifications:\nTechnical Qualifications:\n- 8+ years in cyber security\n- Knowledge of IEC 62443"
        );
        assert!(http.urls()[0].contains("finder=ById;Id=%22163605%22,siteNumber=CX_1"));
    }

    #[test]
    fn encoding_and_country_codes() {
        assert_eq!(encode("C# .NET, \"x\""), "C%23%20.NET%2C%20%22x%22");
        assert_eq!(country_name("IN"), "India");
        assert_eq!(country_name("de"), "Germany");
        assert_eq!(country_name("India"), "India");
    }
}
