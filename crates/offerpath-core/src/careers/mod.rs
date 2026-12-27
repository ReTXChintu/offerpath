//! Company careers sites read through their own **public** job-search
//! endpoints, for Company scan (`docs/company-scan.md`).
//!
//! Most big employers run their careers page on one of a handful of
//! applicant-tracking systems, and each of them answers the page's own job
//! search with JSON that anyone may read: Oracle Recruiting Cloud, Workday,
//! Greenhouse, Lever and SmartRecruiters. Reading that is faster, cheaper and
//! more complete than a browser. SuccessFactors, iCIMS and anything unknown
//! have no clean public API; for those the scan falls back to Claude in
//! Chrome reading the page, the way the hunt already reads job sites.
//!
//! Rules every reader keeps: no login and nothing behind authentication,
//! no personal data in any request (no cookies, no candidate details; the
//! user agent names only the app), a small delay between pages, and a cap
//! on how many jobs one scan lists.

use std::time::Duration;

use async_trait::async_trait;
use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::{CoreError, CoreResult};

pub mod greenhouse;
pub mod lever;
pub mod oracle;
pub mod smartrecruiters;
pub mod workday;

/// The most jobs one scan lists from a site, across every keyword.
pub const MAX_LISTED: usize = 250;
/// Pause between two requests to the same site.
pub const REQUEST_DELAY: Duration = Duration::from_millis(400);
const USER_AGENT: &str = concat!("offerpath/", env!("CARGO_PKG_VERSION"));

/// The applicant-tracking system behind a careers page.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum CareersSystem {
    Oracle,
    Workday,
    Greenhouse,
    Lever,
    SmartRecruiters,
    SuccessFactors,
    Icims,
    /// Not recognised: read with Claude in Chrome.
    Other,
}

impl CareersSystem {
    pub fn label(&self) -> &'static str {
        match self {
            CareersSystem::Oracle => "Oracle Recruiting Cloud",
            CareersSystem::Workday => "Workday",
            CareersSystem::Greenhouse => "Greenhouse",
            CareersSystem::Lever => "Lever",
            CareersSystem::SmartRecruiters => "SmartRecruiters",
            CareersSystem::SuccessFactors => "SAP SuccessFactors",
            CareersSystem::Icims => "iCIMS",
            CareersSystem::Other => "Careers page",
        }
    }

    /// Read through a public JSON API (otherwise: Claude in Chrome).
    pub fn has_public_api(&self) -> bool {
        !matches!(
            self,
            CareersSystem::SuccessFactors | CareersSystem::Icims | CareersSystem::Other
        )
    }
}

/// Where a careers site's API lives, once it is known.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "system", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum CareersSite {
    /// `host` is the real Oracle Cloud host (`https://xxxx.fa.ocs.oraclecloud.com`),
    /// found by following the careers domain's redirect; `site_number` is
    /// the Candidate Experience site (`CX_1`).
    #[serde(rename_all = "camelCase")]
    Oracle {
        host: String,
        site_number: String,
        /// The careers page the user pasted, for job links
        /// (`<page_base>/job/<id>`).
        page_base: String,
    },
    /// `host` like `https://acme.wd5.myworkdayjobs.com`.
    #[serde(rename_all = "camelCase")]
    Workday {
        host: String,
        tenant: String,
        site: String,
    },
    #[serde(rename_all = "camelCase")]
    Greenhouse { board: String },
    #[serde(rename_all = "camelCase")]
    Lever { company: String, eu: bool },
    #[serde(rename_all = "camelCase")]
    SmartRecruiters { company: String },
    /// No public API: a page for Claude in Chrome to read.
    #[serde(rename_all = "camelCase")]
    Page {
        url: String,
        #[serde(rename = "pageSystem")]
        system: CareersSystemTag,
    },
}

/// `CareersSystem` inside [`CareersSite::Page`] (a tagged enum can't hold
/// its own tag name twice).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum CareersSystemTag {
    SuccessFactors,
    Icims,
    Other,
}

impl CareersSite {
    pub fn system(&self) -> CareersSystem {
        match self {
            CareersSite::Oracle { .. } => CareersSystem::Oracle,
            CareersSite::Workday { .. } => CareersSystem::Workday,
            CareersSite::Greenhouse { .. } => CareersSystem::Greenhouse,
            CareersSite::Lever { .. } => CareersSystem::Lever,
            CareersSite::SmartRecruiters { .. } => CareersSystem::SmartRecruiters,
            CareersSite::Page { system, .. } => match system {
                CareersSystemTag::SuccessFactors => CareersSystem::SuccessFactors,
                CareersSystemTag::Icims => CareersSystem::Icims,
                CareersSystemTag::Other => CareersSystem::Other,
            },
        }
    }
}

/// One job as a site's search lists it.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ListedJob {
    /// The site's own id (Oracle requisition id, Workday `JR…`, …).
    pub id: String,
    pub title: String,
    /// As the site writes it, e.g. "Bengaluru, Karnataka, India".
    pub location: String,
    /// Country name when the site gives one ("India"); may be empty.
    #[serde(default)]
    pub country: String,
    /// Other locations the same opening is listed in.
    #[serde(default)]
    pub other_locations: Vec<String>,
    /// ISO date when known.
    #[serde(default)]
    pub posted_at: Option<String>,
    /// "On-site", "Hybrid", "Remote" when the site says.
    #[serde(default)]
    pub workplace: Option<String>,
    #[serde(default)]
    pub department: Option<String>,
    /// The public page for this job.
    pub url: String,
    /// Plain-text description, when the listing already carries it
    /// (Greenhouse, Lever); otherwise fetched with [`job_details`].
    #[serde(default)]
    pub description: Option<String>,
    /// Reader-specific handle for the detail request (Workday's
    /// `externalPath`); not shown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail_ref: Option<String>,
}

/// What one search returned.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Listing {
    /// The site's own total for the search, when it gives one.
    pub total: Option<u32>,
    pub jobs: Vec<ListedJob>,
}

/// A search: keywords (each searched on its own; none = every job) and a cap.
#[derive(Debug, Clone)]
pub struct ListQuery {
    pub keywords: Vec<String>,
    pub max_jobs: usize,
    /// Pause between pages; zero in tests.
    pub delay: Duration,
}

impl Default for ListQuery {
    fn default() -> Self {
        Self {
            keywords: vec![],
            max_jobs: MAX_LISTED,
            delay: REQUEST_DELAY,
        }
    }
}

// ---- HTTP ---------------------------------------------------------------------------------

/// A response: the URL it finally came from (after redirects), its status and body.
#[derive(Debug, Clone)]
pub struct HttpReply {
    pub final_url: String,
    pub status: u16,
    pub body: String,
}

impl HttpReply {
    pub fn ok(&self) -> bool {
        (200..300).contains(&self.status)
    }

    pub fn json(&self) -> CoreResult<Value> {
        if !self.ok() {
            return Err(CoreError::Network(format!(
                "{} answered {}",
                self.final_url, self.status
            )));
        }
        serde_json::from_str(&self.body)
            .map_err(|e| CoreError::Network(format!("{} did not answer JSON: {e}", self.final_url)))
    }
}

/// The readers' only way out. Tests pass recorded fixtures; the app passes
/// [`ReqwestHttp`]. Never sends cookies or anything about the user.
#[async_trait]
pub trait Http: Send + Sync {
    async fn get(&self, url: &str) -> CoreResult<HttpReply>;
    async fn post_json(&self, url: &str, body: &Value) -> CoreResult<HttpReply>;
}

/// The real client: follows redirects, no cookie store, a short timeout.
pub struct ReqwestHttp {
    client: reqwest::Client,
}

impl ReqwestHttp {
    pub fn new() -> CoreResult<Self> {
        let client = reqwest::Client::builder()
            .user_agent(USER_AGENT)
            .timeout(Duration::from_secs(30))
            .redirect(reqwest::redirect::Policy::limited(8))
            .build()
            .map_err(|e| CoreError::other(e.to_string()))?;
        Ok(Self { client })
    }

    async fn reply(resp: reqwest::Response) -> CoreResult<HttpReply> {
        let final_url = resp.url().to_string();
        let status = resp.status().as_u16();
        let body = resp
            .text()
            .await
            .map_err(|e| CoreError::Network(e.to_string()))?;
        Ok(HttpReply {
            final_url,
            status,
            body,
        })
    }
}

#[async_trait]
impl Http for ReqwestHttp {
    async fn get(&self, url: &str) -> CoreResult<HttpReply> {
        let resp = self
            .client
            .get(url)
            .header("Accept", "application/json, text/html;q=0.9, */*;q=0.5")
            .send()
            .await
            .map_err(|e| CoreError::Network(format!("{url}: {e}")))?;
        Self::reply(resp).await
    }

    async fn post_json(&self, url: &str, body: &Value) -> CoreResult<HttpReply> {
        let resp = self
            .client
            .post(url)
            .header("Accept", "application/json")
            .json(body)
            .send()
            .await
            .map_err(|e| CoreError::Network(format!("{url}: {e}")))?;
        Self::reply(resp).await
    }
}

// ---- the readers ---------------------------------------------------------------------------

/// Which system a URL belongs to, from the URL alone. `None` when the page
/// itself has to be read ([`resolve`]).
pub fn detect(url: &str) -> Option<CareersSite> {
    let url = normalize_url(url).ok()?;
    let parsed = url::Url::parse(&url).ok()?;
    let host = parsed.host_str()?.to_lowercase();
    let segments: Vec<&str> = parsed
        .path_segments()
        .map(|s| s.filter(|p| !p.is_empty()).collect())
        .unwrap_or_default();
    if let Some(site) = workday::detect(&parsed, &host, &segments) {
        return Some(site);
    }
    if let Some(site) = greenhouse::detect(&parsed, &host, &segments) {
        return Some(site);
    }
    if let Some(site) = lever::detect(&host, &segments) {
        return Some(site);
    }
    if let Some(site) = smartrecruiters::detect(&host, &segments) {
        return Some(site);
    }
    if host.contains("successfactors") || host.ends_with("sapsf.com") || host.ends_with("sapsf.eu")
    {
        return Some(CareersSite::Page {
            url,
            system: CareersSystemTag::SuccessFactors,
        });
    }
    if host.ends_with("icims.com") {
        return Some(CareersSite::Page {
            url,
            system: CareersSystemTag::Icims,
        });
    }
    None
}

/// Find the system behind a careers link: from the URL when it says
/// ([`detect`]), else by probing (Oracle's `hcmRestApi` on the same domain)
/// and reading the page's HTML for the systems it embeds. Anything still
/// unknown becomes a [`CareersSite::Page`] for Claude in Chrome.
pub async fn resolve(http: &dyn Http, url: &str) -> CoreResult<CareersSite> {
    let url = normalize_url(url)?;
    if let Some(site) = detect(&url) {
        return Ok(site);
    }
    if let Some(site) = oracle::probe(http, &url).await? {
        return Ok(site);
    }
    let page = http.get(&url).await?;
    if page.ok() {
        if let Some(site) = detect_in_html(&page.body, &page.final_url) {
            return Ok(site);
        }
        // A careers domain that redirects to the system's own host.
        if page.final_url != url {
            if let Some(site) = detect(&page.final_url) {
                return Ok(site);
            }
        }
    }
    Ok(CareersSite::Page {
        url,
        system: CareersSystemTag::Other,
    })
}

/// A page that embeds a known system: a Workday, Greenhouse, Lever or
/// SmartRecruiters link or script, or Oracle Candidate Experience settings.
pub fn detect_in_html(html: &str, page_url: &str) -> Option<CareersSite> {
    static LINK: Lazy<Regex> = Lazy::new(|| {
        Regex::new(
            r#"https?://[a-z0-9.-]+\.(?:myworkdayjobs\.com|greenhouse\.io|lever\.co|smartrecruiters\.com|icims\.com|successfactors\.(?:com|eu)|sapsf\.(?:com|eu))[^"'\s<>)]*"#,
        )
        .expect("embedded link")
    });
    for m in LINK.find_iter(html) {
        let link = html_escape::decode_html_entities(m.as_str()).to_string();
        // An embedded board script names its board in the query
        // (`boards.greenhouse.io/embed/job_board/js?for=acme`).
        if let Some(site) = detect(&link) {
            return Some(site);
        }
    }
    oracle::detect_in_html(html, page_url)
}

/// List jobs, each keyword on its own (none: every job), merged by id, at
/// most `query.max_jobs`.
pub async fn list_jobs(
    http: &dyn Http,
    site: &CareersSite,
    query: &ListQuery,
) -> CoreResult<Listing> {
    let keywords: Vec<Option<&str>> = if query.keywords.is_empty() {
        vec![None]
    } else {
        query
            .keywords
            .iter()
            .map(|k| k.trim())
            .filter(|k| !k.is_empty())
            .map(Some)
            .collect()
    };
    let mut out = Listing::default();
    let mut seen = std::collections::HashSet::new();
    let mut failures = Vec::new();
    for keyword in keywords {
        if out.jobs.len() >= query.max_jobs {
            break;
        }
        let room = query.max_jobs - out.jobs.len();
        let found = match site {
            CareersSite::Oracle { .. } => {
                oracle::list(http, site, keyword, room, query.delay).await
            }
            CareersSite::Workday { .. } => {
                workday::list(http, site, keyword, room, query.delay).await
            }
            CareersSite::Greenhouse { .. } => greenhouse::list(http, site, keyword, room).await,
            CareersSite::Lever { .. } => lever::list(http, site, keyword, room).await,
            CareersSite::SmartRecruiters { .. } => {
                smartrecruiters::list(http, site, keyword, room, query.delay).await
            }
            CareersSite::Page { .. } => {
                return Err(CoreError::Validation(
                    "This careers site has no public job API; Offerpath reads it in Chrome.".into(),
                ))
            }
        };
        match found {
            Ok(listing) => {
                out.total = match (out.total, listing.total) {
                    (Some(a), Some(b)) => Some(a.max(b)),
                    (a, b) => a.or(b),
                };
                for job in listing.jobs {
                    if seen.insert(job.id.clone()) {
                        out.jobs.push(job);
                    }
                }
            }
            Err(e) => failures.push(e),
        }
        tokio::time::sleep(query.delay).await;
    }
    if out.jobs.is_empty() {
        if let Some(e) = failures.pop() {
            return Err(e);
        }
    }
    out.jobs.truncate(query.max_jobs);
    Ok(out)
}

/// The full description of one listed job, as plain text. Uses what the
/// listing already carried when it has it.
pub async fn job_details(
    http: &dyn Http,
    site: &CareersSite,
    job: &ListedJob,
) -> CoreResult<String> {
    if let Some(text) = job.description.as_deref().filter(|t| !t.trim().is_empty()) {
        return Ok(text.to_string());
    }
    match site {
        CareersSite::Oracle { .. } => oracle::details(http, site, job).await,
        CareersSite::Workday { .. } => workday::details(http, site, job).await,
        CareersSite::SmartRecruiters { .. } => smartrecruiters::details(http, site, job).await,
        CareersSite::Greenhouse { .. } | CareersSite::Lever { .. } => Ok(String::new()),
        CareersSite::Page { .. } => Ok(String::new()),
    }
}

// ---- helpers ------------------------------------------------------------------------------

/// `https://` added when missing; must be an http(s) URL with a host.
pub fn normalize_url(raw: &str) -> CoreResult<String> {
    let raw = raw.trim();
    if raw.is_empty() {
        return Err(CoreError::Validation(
            "Paste the link to the company's careers page.".into(),
        ));
    }
    let with_scheme = if raw.contains("://") {
        raw.to_string()
    } else {
        format!("https://{raw}")
    };
    let parsed = url::Url::parse(&with_scheme)
        .map_err(|_| CoreError::Validation(format!("\"{raw}\" isn't a web link.")))?;
    if !matches!(parsed.scheme(), "http" | "https") || parsed.host_str().is_none() {
        return Err(CoreError::Validation(format!(
            "\"{raw}\" isn't a web link."
        )));
    }
    Ok(parsed.to_string())
}

/// HTML (or HTML-escaped HTML) to readable plain text: block ends become
/// line breaks, list items keep a dash, entities are decoded.
pub fn html_to_text(html: &str) -> String {
    static BREAK: Lazy<Regex> = Lazy::new(|| {
        Regex::new(r"(?i)</(p|div|li|h[1-6]|ul|ol|tr|section)>|<br\s*/?>").expect("line breaks")
    });
    static ITEM: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)<li[^>]*>").expect("list items"));
    static TAG: Lazy<Regex> = Lazy::new(|| Regex::new(r"<[^>]*>").expect("tags"));
    // Greenhouse escapes its HTML once more.
    let html = if html.contains("&lt;") && !html.contains('<') {
        html_escape::decode_html_entities(html).to_string()
    } else {
        html.to_string()
    };
    let text = ITEM.replace_all(&html, "\n- ");
    let text = BREAK.replace_all(&text, "\n");
    let text = TAG.replace_all(&text, "");
    html_escape::decode_html_entities(&text)
        .replace('\u{a0}', " ")
        .lines()
        .map(|l| l.split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|l| !l.is_empty() && l != "-")
        .collect::<Vec<_>>()
        .join("\n")
}

#[cfg(test)]
pub(crate) mod testing {
    //! A fake [`Http`] that answers from recorded fixtures, so reader tests
    //! never touch the network.

    use std::sync::Mutex;

    use super::*;

    pub struct FixtureHttp {
        /// (method, URL substring, status, final URL or "" for the request's own, body)
        routes: Vec<(&'static str, String, u16, String, String)>,
        pub requests: Mutex<Vec<(String, String, Option<Value>)>>,
    }

    impl FixtureHttp {
        pub fn new() -> Self {
            Self {
                routes: vec![],
                requests: Mutex::new(vec![]),
            }
        }

        /// Answer a GET whose URL contains `fragment`.
        pub fn get(mut self, fragment: &str, body: &str) -> Self {
            self.routes
                .push(("GET", fragment.into(), 200, String::new(), body.into()));
            self
        }

        /// Answer a GET whose URL contains `fragment` as if redirected to `final_url`.
        pub fn redirect(mut self, fragment: &str, final_url: &str, body: &str) -> Self {
            self.routes
                .push(("GET", fragment.into(), 200, final_url.into(), body.into()));
            self
        }

        pub fn status(mut self, method: &'static str, fragment: &str, status: u16) -> Self {
            self.routes.push((
                method,
                fragment.into(),
                status,
                String::new(),
                String::new(),
            ));
            self
        }

        /// Answer a POST whose URL contains `fragment`.
        pub fn post(mut self, fragment: &str, body: &str) -> Self {
            self.routes
                .push(("POST", fragment.into(), 200, String::new(), body.into()));
            self
        }

        fn answer(&self, method: &str, url: &str, body: Option<&Value>) -> CoreResult<HttpReply> {
            self.requests
                .lock()
                .unwrap()
                .push((method.into(), url.into(), body.cloned()));
            // The longest matching fragment wins, so specific routes beat general ones.
            let route = self
                .routes
                .iter()
                .filter(|(m, f, ..)| *m == method && url.contains(f.as_str()))
                .max_by_key(|(_, f, ..)| f.len());
            match route {
                Some((_, _, status, final_url, body)) => Ok(HttpReply {
                    final_url: if final_url.is_empty() {
                        url.to_string()
                    } else {
                        final_url.clone()
                    },
                    status: *status,
                    body: body.clone(),
                }),
                None => Ok(HttpReply {
                    final_url: url.to_string(),
                    status: 404,
                    body: String::new(),
                }),
            }
        }

        pub fn urls(&self) -> Vec<String> {
            self.requests
                .lock()
                .unwrap()
                .iter()
                .map(|(_, u, _)| u.clone())
                .collect()
        }
    }

    #[async_trait]
    impl Http for FixtureHttp {
        async fn get(&self, url: &str) -> CoreResult<HttpReply> {
            self.answer("GET", url, None)
        }
        async fn post_json(&self, url: &str, body: &Value) -> CoreResult<HttpReply> {
            self.answer("POST", url, Some(body))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn urls_are_normalised_or_refused() {
        assert_eq!(
            normalize_url("careers.example.com/jobs").unwrap(),
            "https://careers.example.com/jobs"
        );
        assert!(normalize_url("").is_err());
        assert!(normalize_url("ftp://x.example").is_err());
        assert!(normalize_url("not a link").is_err());
    }

    #[test]
    fn html_becomes_readable_text() {
        let text = html_to_text(
            "<p>We build <b>APIs</b>.</p><ul><li>5+ years&nbsp;C#</li><li>.NET Core</li></ul><br>Apply &amp; grow",
        );
        assert_eq!(
            text,
            "We build APIs.\n- 5+ years C#\n- .NET Core\nApply & grow"
        );
        // Escaped once more (Greenhouse).
        assert_eq!(html_to_text("&lt;p&gt;Hello&lt;/p&gt;"), "Hello");
    }
}

#[cfg(test)]
mod live {
    //! A manual smoke test against Honeywell's public Oracle job search:
    //! `cargo test -p offerpath-core careers::live -- --ignored --nocapture`.
    //! A handful of requests, no cookies, nothing about the user.

    use super::*;

    #[tokio::test]
    #[ignore = "live network: run by hand"]
    async fn honeywell_lists_and_reads_a_job() {
        let http = ReqwestHttp::new().unwrap();
        let site = resolve(&http, "https://careers.honeywell.com/en/sites/Honeywell")
            .await
            .unwrap();
        assert_eq!(site.system(), CareersSystem::Oracle);
        let listing = list_jobs(
            &http,
            &site,
            &ListQuery {
                keywords: vec![".NET".into()],
                max_jobs: 5,
                delay: REQUEST_DELAY,
            },
        )
        .await
        .unwrap();
        assert!(!listing.jobs.is_empty());
        let text = job_details(&http, &site, &listing.jobs[0]).await.unwrap();
        eprintln!(
            "site {site:?}\ntotal {:?}, listed {}, first {:?} in {:?}, description {} chars",
            listing.total,
            listing.jobs.len(),
            listing.jobs[0].title,
            listing.jobs[0].location,
            text.len()
        );
        assert!(text.len() > 200);
    }
}
