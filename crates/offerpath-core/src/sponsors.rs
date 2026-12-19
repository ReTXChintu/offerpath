//! Public lists of employers allowed to sponsor work visas: the UK's
//! register of licensed sponsors and the Dutch register of recognised
//! sponsors. Each list is downloaded whole and kept for a week, and names
//! are looked up on this computer: no company name is ever sent anywhere.

use std::path::{Path, PathBuf};
use std::time::Duration;

use once_cell::sync::Lazy;
use regex::Regex;

use crate::error::{CoreError, CoreResult};
use crate::targeting::{canonical_country, RegisterMatch};

const UK_PUBLICATION: &str =
    "https://www.gov.uk/api/content/government/publications/register-of-licensed-sponsors-workers";
const NL_REGISTER: &str =
    "https://ind.nl/en/public-register-recognised-sponsors/public-register-work";
const MAX_AGE: Duration = Duration::from_secs(7 * 24 * 3600);
const USER_AGENT: &str = concat!("offerpath/", env!("CARGO_PKG_VERSION"));
/// Fewer names than this means the page changed and was not understood.
const MIN_NAMES: usize = 1_000;

/// Is `company` on `country`'s list? `None` when the country has no list
/// here, or it can't be read now (a stale copy is better than none).
pub async fn lookup(dir: &Path, country: &str, company: &str) -> Option<RegisterMatch> {
    let names = load(dir, &canonical_country(country)).await?;
    Some(find(&names, company))
}

async fn load(dir: &Path, country: &str) -> Option<Vec<String>> {
    let file = match country {
        "United Kingdom" => "uk.txt",
        "Netherlands" => "nl.txt",
        _ => return None,
    };
    let path: PathBuf = dir.join(file);
    let fresh = std::fs::metadata(&path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.elapsed().ok())
        .is_some_and(|age| age < MAX_AGE);
    if !fresh {
        match download(country).await {
            Ok(names) => {
                let _ = std::fs::create_dir_all(dir);
                if let Err(e) = std::fs::write(&path, names.join("\n")) {
                    tracing::warn!(error = %e, country, "could not keep the sponsor list");
                }
                return Some(names);
            }
            Err(e) => tracing::warn!(error = %e, country, "could not download the sponsor list"),
        }
    }
    let raw = std::fs::read_to_string(&path).ok()?;
    Some(raw.lines().map(String::from).collect())
}

async fn download(country: &str) -> CoreResult<Vec<String>> {
    let client = reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| CoreError::other(e.to_string()))?;
    let get = |url: String| {
        let client = client.clone();
        async move {
            client
                .get(url)
                .send()
                .await
                .and_then(|r| r.error_for_status())
                .map_err(|e| CoreError::other(e.to_string()))?
                .text()
                .await
                .map_err(|e| CoreError::other(e.to_string()))
        }
    };
    let names = if country == "United Kingdom" {
        // The file's address changes with every update; the publication's
        // page names the current one.
        let page = get(UK_PUBLICATION.into()).await?;
        let csv = csv_url(&page)
            .ok_or_else(|| CoreError::other("the UK sponsor list was not found on its page"))?;
        parse_uk(&get(csv).await?)
    } else {
        parse_nl(&get(NL_REGISTER.into()).await?)
    };
    if names.len() < MIN_NAMES {
        return Err(CoreError::other(format!(
            "the sponsor list looks wrong: only {} names",
            names.len()
        )));
    }
    Ok(names)
}

fn csv_url(page: &str) -> Option<String> {
    static URL: Lazy<Regex> = Lazy::new(|| {
        Regex::new(r#"https://assets\.publishing\.service\.gov\.uk/[^"\\\s]+\.csv"#)
            .expect("csv link")
    });
    URL.find(page).map(|m| m.as_str().to_string())
}

/// `Organisation Name,Town/City,County,Type & Rating,Route`: the employers
/// with an A rating who may sponsor skilled workers, as normalised names.
fn parse_uk(csv: &str) -> Vec<String> {
    let names = csv
        .lines()
        .skip(1)
        .filter(|l| l.contains("Skilled Worker") && l.contains("A rating"))
        .filter_map(first_csv_field);
    tidy(names)
}

fn first_csv_field(line: &str) -> Option<String> {
    let Some(quoted) = line.strip_prefix('"') else {
        return line.split(',').next().map(String::from);
    };
    let mut out = String::new();
    let mut chars = quoted.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '"' if chars.peek() == Some(&'"') => {
                chars.next();
                out.push('"');
            }
            '"' => return Some(out),
            c => out.push(c),
        }
    }
    None
}

fn parse_nl(html: &str) -> Vec<String> {
    static ROW: Lazy<Regex> =
        Lazy::new(|| Regex::new(r#"<th scope="row">([^<]+)</th>"#).expect("register row"));
    tidy(
        ROW.captures_iter(html)
            .map(|c| html_escape::decode_html_entities(&c[1]).into_owned()),
    )
}

fn tidy(names: impl Iterator<Item = String>) -> Vec<String> {
    let mut v: Vec<String> = names
        .map(|n| normalize(&n))
        .filter(|n| !n.is_empty())
        .collect();
    v.sort();
    v.dedup();
    v
}

/// "Monzo Bank Limited" and "MONZO BANK LTD." are one name.
fn normalize(name: &str) -> String {
    // Trading names follow the legal one: "ACME LTD t/a Acme Digital".
    let lower = name.to_lowercase();
    let legal = [" t/a ", " trading as "]
        .iter()
        .filter_map(|sep| lower.find(sep))
        .min()
        .map_or(lower.as_str(), |i| &lower[..i]);
    let cleaned: String = legal
        .replace('&', " and ")
        .replace(['.', '\'', '’'], "")
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect();
    let mut words: Vec<&str> = cleaned.split_whitespace().collect();
    while words.len() > 1
        && matches!(
            words.last().copied(),
            Some(
                "ltd"
                    | "limited"
                    | "plc"
                    | "llp"
                    | "llc"
                    | "inc"
                    | "bv"
                    | "nv"
                    | "gmbh"
                    | "uk"
                    | "nederland"
                    | "netherlands"
            )
        )
    {
        words.pop();
    }
    words.join(" ")
}

/// `names` are normalised and sorted.
fn find(names: &[String], company: &str) -> RegisterMatch {
    let company = normalize(company);
    if company.is_empty() {
        return RegisterMatch::NotFound;
    }
    match names.binary_search(&company) {
        Ok(_) => RegisterMatch::Listed,
        Err(i) => {
            // Whole words only, so "Mon" is not "Monzo". One short word
            // ("Sun", "AI") starts too many unrelated names to mean much.
            let prefix = format!("{company} ");
            let telling = company.contains(' ') || company.chars().count() >= 5;
            if telling && names[i..].iter().take(1).any(|n| n.starts_with(&prefix)) {
                RegisterMatch::Possible
            } else {
                RegisterMatch::NotFound
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const UK: &str = "Organisation Name,Town/City,County,Type & Rating,Route
 ALT,Glasgow,,Worker (A rating),Skilled Worker
Monzo Bank Limited,London,,Worker (A rating),Skilled Worker
\"Smith, Jones & Co LTD\",Leeds,,Worker (A rating),Skilled Worker
Charity Aid,Hull,,Temporary Worker (A rating),Charity Worker
ACME TECHNOLOGIES LTD t/a Acme Digital,York,,Worker (A rating),Skilled Worker
Demoted Ltd,York,,Worker (B rating),Skilled Worker
";

    #[test]
    fn uk_list_keeps_skilled_worker_sponsors() {
        let names = parse_uk(UK);
        assert_eq!(
            names,
            [
                "acme technologies",
                "alt",
                "monzo bank",
                "smith jones and co"
            ]
        );
    }

    #[test]
    fn names_match_however_they_are_written() {
        let names = parse_uk(UK);
        assert_eq!(find(&names, "Monzo Bank Ltd."), RegisterMatch::Listed);
        assert_eq!(find(&names, "Monzo"), RegisterMatch::Possible);
        assert_eq!(find(&names, "Acme Technologies"), RegisterMatch::Listed);
        assert_eq!(find(&names, "Smith, Jones & Co"), RegisterMatch::Listed);
        assert_eq!(find(&names, "Monz"), RegisterMatch::NotFound);
        assert_eq!(find(&names, "Nowhere Systems"), RegisterMatch::NotFound);
        assert_eq!(find(&names, ""), RegisterMatch::NotFound);
    }

    #[test]
    fn dutch_list_is_read_from_the_page() {
        let html = r#"<tr><th scope="col">Organisation</th></tr><tr><th scope="row">Adyen N.V.</th><td>1</td></tr><tr><th scope="row">Bol &amp; Zonen B.V.</th><td>2</td></tr>"#;
        let names = parse_nl(html);
        assert_eq!(names, ["adyen", "bol and zonen"]);
        assert_eq!(find(&names, "Adyen"), RegisterMatch::Listed);
    }

    #[test]
    fn the_current_uk_file_is_found_on_its_page() {
        let page = r#"{"details":{"attachments":[{"url":"https://assets.publishing.service.gov.uk/media/6b2/Register_-_2026-12-18.csv"}]}}"#;
        assert_eq!(
            csv_url(page).as_deref(),
            Some("https://assets.publishing.service.gov.uk/media/6b2/Register_-_2026-12-18.csv")
        );
    }

    #[tokio::test]
    async fn countries_without_a_list_are_not_looked_up() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(lookup(dir.path(), "Germany", "SAP").await, None);
    }

    #[tokio::test]
    async fn a_kept_list_is_used_without_downloading() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("uk.txt"), "alt\nmonzo bank").unwrap();
        assert_eq!(
            lookup(dir.path(), "UK", "Monzo Bank Ltd").await,
            Some(RegisterMatch::Listed)
        );
    }

    /// Against the real sites: `cargo test -p offerpath-core --lib sponsors -- --ignored`.
    #[tokio::test]
    #[ignore = "downloads the real lists"]
    async fn real_lists_still_parse() {
        let dir = tempfile::tempdir().unwrap();
        for (country, company) in [("United Kingdom", "Monzo Bank"), ("Netherlands", "Adyen")] {
            let found = lookup(dir.path(), country, company).await;
            println!("{country}: {company} -> {found:?}");
            assert!(matches!(
                found,
                Some(RegisterMatch::Listed | RegisterMatch::Possible)
            ));
        }
    }
}
