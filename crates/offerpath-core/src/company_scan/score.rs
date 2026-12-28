//! Turning Claude's requirement-by-requirement reading of a job into a
//! match the user can trust.
//!
//! Claude lists each requirement with met / partly / not met and the words
//! from the candidate's profile that show it. The rules here then check it
//! against the candidate's own data, so the score is never inflated:
//!
//! - "met" or "partly" needs evidence whose words really are in the
//!   candidate's profile, CV or projects; otherwise it is "not met";
//! - a requirement that names a technology the candidate's data never
//!   mentions (none of the ones it names) is never "met": at most "partly",
//!   for experience that carries over, and only with real evidence;
//! - the percentage is computed here from the statuses (met 1, partly ½,
//!   not met 0, a must-have counts double), never taken from the AI.

use std::collections::HashSet;

use once_cell::sync::Lazy;
use serde::Deserialize;

use crate::domain::*;

/// Below this match a scored job goes to "Not a fit".
pub const NOT_A_FIT_BELOW: u8 = 40;

/// One job as Claude reads it (the `company-fit` schema).
#[derive(Debug, Clone, Default, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct FitOut {
    pub job_id: String,
    pub requirements: Vec<RequirementOut>,
    pub pulls_up: Vec<String>,
    pub pulls_down: Vec<String>,
    pub gaps: Vec<String>,
    /// Non-empty when a hard requirement rules the job out ("needs 10+ years").
    pub not_a_fit: String,
}

#[derive(Debug, Clone, Default, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct RequirementOut {
    pub text: String,
    pub must_have: bool,
    /// "MET", "PARTLY" or "NOT_MET".
    pub status: String,
    pub evidence: String,
    pub note: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FitBatch {
    pub jobs: Vec<FitOut>,
}

/// Everything the candidate's verified data says, as searchable words.
pub struct Corpus {
    words: HashSet<String>,
    /// Lower-case words joined by single spaces, padded, for phrases.
    text: String,
}

impl Corpus {
    pub fn from_truth(truth: &CandidateTruth) -> Self {
        let p = &truth.profile;
        let mut parts: Vec<String> = vec![
            p.summary.clone(),
            p.personal.current_title.clone(),
            p.achievements.join(". "),
        ];
        parts.extend(super::all_skills(p));
        parts.extend(p.certifications.iter().map(|c| c.name.clone()));
        parts.extend(
            p.education
                .iter()
                .map(|e| format!("{} {} {}", e.degree, e.field, e.description)),
        );
        for e in &truth.experiences {
            parts.push(format!(
                "{} {} {} {} {}",
                e.role,
                e.company,
                e.description,
                e.technologies.join(", "),
                e.achievements.join(". ")
            ));
        }
        for pr in &truth.projects {
            parts.push(format!(
                "{} {} {} {} {}",
                pr.name,
                pr.description,
                pr.technologies.join(", "),
                pr.responsibilities.join(". "),
                pr.achievements.join(". ")
            ));
        }
        if let Some(cv) = &truth.master_resume_text {
            parts.push(cv.clone());
        }
        Self::from_text(&parts.join("\n"))
    }

    pub fn from_text(text: &str) -> Self {
        let tokens = tokens(text);
        Self {
            words: tokens.iter().cloned().collect(),
            text: format!(" {} ", tokens.join(" ")),
        }
    }

    fn has_phrase(&self, phrase: &str) -> bool {
        let t = tokens(phrase);
        !t.is_empty() && self.text.contains(&format!(" {} ", t.join(" ")))
    }

    /// Evidence counts when most of its meaningful words are the
    /// candidate's own (a short quote, lightly reworded, still passes;
    /// words the profile never uses do not).
    pub fn supports(&self, evidence: &str) -> bool {
        let meaningful: Vec<String> = tokens(evidence)
            .into_iter()
            .filter(|w| !STOPWORDS.contains(&w.as_str()))
            .collect();
        if meaningful.is_empty() {
            return false;
        }
        let found = meaningful
            .iter()
            .filter(|w| self.words.contains(*w))
            .count();
        found * 10 >= meaningful.len() * 7
    }

    /// Does the candidate's data name this technology (by any of its names)?
    fn knows(&self, tech: &Tech) -> bool {
        tech.names.iter().any(|n| self.has_phrase(n))
    }
}

/// Lower-case words; keeps the characters technology names use (C#, C++, .NET, Node.js).
fn tokens(text: &str) -> Vec<String> {
    text.to_lowercase()
        .split(|c: char| !(c.is_alphanumeric() || matches!(c, '#' | '+' | '.')))
        .map(|w| w.trim_matches('.'))
        .filter(|w| !w.is_empty())
        .map(|w| {
            // ".net" loses its dot to trim_matches; keep the common forms.
            match w {
                "net" => ".net".to_string(),
                other => other.to_string(),
            }
        })
        .collect()
}

const STOPWORDS: &[&str] = &[
    "a",
    "an",
    "the",
    "and",
    "or",
    "of",
    "in",
    "on",
    "at",
    "to",
    "for",
    "with",
    "by",
    "as",
    "is",
    "are",
    "was",
    "were",
    "be",
    "it",
    "its",
    "from",
    "into",
    "using",
    "used",
    "use",
    "via",
    "experience",
    "years",
    "year",
    "yrs",
    "plus",
    "built",
    "build",
    "building",
    "worked",
    "work",
    "working",
    "developed",
    "development",
    "strong",
    "good",
    "knowledge",
    "hands",
    "skills",
];

/// A technology with every name it goes by.
struct Tech {
    names: &'static [&'static str],
}

/// Technologies a requirement can name. A requirement that names one or
/// more of these is "met" only if the candidate's data names at least one.
static TECHS: Lazy<Vec<Tech>> = Lazy::new(|| {
    let t = |names: &'static [&'static str]| Tech { names };
    vec![
        t(&[".net", "dotnet", "asp.net", ".net core", "asp.net core"]),
        t(&["c#", "csharp"]),
        t(&["java", "j2ee"]),
        t(&["spring", "spring boot"]),
        t(&["python"]),
        t(&["django"]),
        t(&["flask"]),
        t(&["golang"]),
        t(&["rust"]),
        t(&["kotlin"]),
        t(&["swift"]),
        t(&["c++", "cpp"]),
        t(&["php", "laravel"]),
        t(&["ruby", "rails"]),
        t(&["scala"]),
        t(&["angular", "angularjs"]),
        t(&["vue", "vue.js", "vuejs"]),
        t(&["react", "react.js", "reactjs"]),
        t(&["next.js", "nextjs"]),
        t(&["node", "node.js", "nodejs"]),
        t(&["nestjs", "nest.js"]),
        t(&["express", "express.js", "expressjs"]),
        t(&["typescript", "ts"]),
        t(&["javascript", "js", "es6"]),
        t(&["graphql"]),
        t(&["aws", "amazon web services"]),
        t(&["azure"]),
        t(&["gcp", "google cloud"]),
        t(&["docker"]),
        t(&["kubernetes", "k8s"]),
        t(&["terraform"]),
        t(&["jenkins"]),
        t(&["kafka"]),
        t(&["rabbitmq"]),
        t(&["redis"]),
        t(&["mongodb", "mongo"]),
        t(&["postgresql", "postgres"]),
        t(&["mysql"]),
        t(&["sql server", "mssql", "t-sql"]),
        t(&["oracle db", "pl/sql", "plsql"]),
        t(&["elasticsearch"]),
        t(&["salesforce"]),
        t(&["sap"]),
        t(&["power bi"]),
        t(&["tableau"]),
        t(&["spark", "pyspark"]),
        t(&["hadoop"]),
        t(&["snowflake"]),
        t(&["tensorflow"]),
        t(&["pytorch"]),
        t(&["flutter"]),
        t(&["react native"]),
        t(&["android"]),
        t(&["ios"]),
        t(&["selenium"]),
        t(&["cypress"]),
        t(&["playwright"]),
    ]
});

/// The technologies a requirement names.
fn named_techs(requirement: &str) -> Vec<&'static Tech> {
    let corpus = Corpus::from_text(requirement);
    TECHS
        .iter()
        .filter(|t| t.names.iter().any(|n| corpus.has_phrase(n)))
        .collect()
}

fn parse_status(s: &str) -> RequirementStatus {
    match s.trim().to_uppercase().replace([' ', '-'], "_").as_str() {
        "MET" => RequirementStatus::Met,
        "PARTLY" | "PARTLY_MET" | "PARTIAL" | "PARTIALLY_MET" => RequirementStatus::Partly,
        _ => RequirementStatus::NotMet,
    }
}

/// Check one requirement against the candidate's data (see the module docs).
pub fn check_requirement(r: &RequirementOut, corpus: &Corpus) -> RequirementCheck {
    let mut status = parse_status(&r.status);
    let mut note = r.note.trim().to_string();
    let evidence = r.evidence.trim().to_string();
    if status != RequirementStatus::NotMet && !corpus.supports(&evidence) {
        status = RequirementStatus::NotMet;
        note = "Your profile doesn't show this.".into();
    }
    if status == RequirementStatus::Met {
        let techs = named_techs(&r.text);
        if !techs.is_empty() && !techs.iter().any(|t| corpus.knows(t)) {
            status = RequirementStatus::Partly;
            note = format!(
                "Related experience only: your profile doesn't name {}.",
                techs
                    .iter()
                    .map(|t| t.names[0])
                    .collect::<Vec<_>>()
                    .join(" or ")
            );
        }
    }
    RequirementCheck {
        text: crate::util::truncate(r.text.trim(), 200),
        must_have: r.must_have,
        status,
        evidence: if status == RequirementStatus::NotMet {
            String::new()
        } else {
            crate::util::truncate(&evidence, 200)
        },
        note: crate::util::truncate(&note, 200),
    }
}

/// The match from the checked requirements: met 1, partly ½, a must-have
/// counts double. `None` without requirements.
pub fn match_percent(requirements: &[RequirementCheck]) -> Option<u8> {
    let weight = |r: &RequirementCheck| if r.must_have { 2.0 } else { 1.0 };
    let total: f64 = requirements.iter().map(weight).sum();
    if total == 0.0 {
        return None;
    }
    let got: f64 = requirements
        .iter()
        .map(|r| weight(r) * r.status.credit())
        .sum();
    Some(((got / total) * 100.0).round().clamp(0.0, 100.0) as u8)
}

fn clean_list(list: &[String], max: usize) -> Vec<String> {
    let mut seen = HashSet::new();
    list.iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && seen.insert(s.to_lowercase()))
        .take(max)
        .map(|s| crate::util::truncate(&s, 200))
        .collect()
}

/// Apply Claude's reading to a scanned job: checked requirements, the
/// computed match, pulls and gaps, and the verdict.
pub fn grade(job: &mut ScannedJob, fit: &FitOut, corpus: &Corpus) {
    let requirements: Vec<RequirementCheck> = fit
        .requirements
        .iter()
        .filter(|r| !r.text.trim().is_empty())
        .take(20)
        .map(|r| check_requirement(r, corpus))
        .collect();
    let score = match_percent(&requirements);
    job.requirements = requirements;
    job.score = score;
    job.pulls_up = clean_list(&fit.pulls_up, 5);
    job.pulls_down = clean_list(&fit.pulls_down, 5);
    // Gaps are what isn't met: Claude's own list, plus any must-have the
    // checks above found unmet, so a downgrade shows up as a gap too.
    let mut gaps = fit.gaps.clone();
    for r in &job.requirements {
        if r.must_have && r.status != RequirementStatus::Met {
            for t in named_techs(&r.text) {
                if !corpus.knows(t) {
                    gaps.push(display_name(t.names[0]));
                }
            }
        }
    }
    job.gaps = clean_list(&gaps, 8);
    let ruled_out = fit.not_a_fit.trim();
    match score {
        None => {
            job.verdict = ScanVerdict::Unscored;
            job.reason = Some("Its description lists no requirements to compare.".into());
        }
        Some(_) if !ruled_out.is_empty() => {
            job.verdict = ScanVerdict::NotAFit;
            job.reason = Some(crate::util::truncate(ruled_out, 160));
        }
        Some(s) if s < NOT_A_FIT_BELOW => {
            job.verdict = ScanVerdict::NotAFit;
            let why = job
                .pulls_down
                .first()
                .cloned()
                .unwrap_or_else(|| "most requirements aren't in your profile".into());
            job.reason = Some(format!("{s}% match: {why}"));
        }
        Some(_) => {
            job.verdict = ScanVerdict::Fit;
            job.reason = None;
        }
    }
}

fn display_name(name: &str) -> String {
    match name {
        ".net" => ".NET".into(),
        "c#" => "C#".into(),
        "aws" => "AWS".into(),
        "gcp" => "GCP".into(),
        "c++" => "C++".into(),
        "php" => "PHP".into(),
        "sap" => "SAP".into(),
        "ios" => "iOS".into(),
        "sql server" => "SQL Server".into(),
        "oracle db" => "Oracle DB".into(),
        "power bi" => "Power BI".into(),
        "next.js" => "Next.js".into(),
        "node" => "Node.js".into(),
        other => {
            let mut c = other.chars();
            match c.next() {
                Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
                None => String::new(),
            }
        }
    }
}

/// Fits by match (then by the place's rank in the chosen locations), then
/// "Not a fit", then unscored.
pub fn sort_jobs(jobs: &mut [ScannedJob], rank: impl Fn(&ScannedJob) -> usize) {
    jobs.sort_by(|a, b| {
        let group = |j: &ScannedJob| match j.verdict {
            ScanVerdict::Fit => 0,
            ScanVerdict::NotAFit => 1,
            ScanVerdict::Unscored => 2,
        };
        group(a)
            .cmp(&group(b))
            .then(b.score.unwrap_or(0).cmp(&a.score.unwrap_or(0)))
            .then(rank(a).cmp(&rank(b)))
            .then(a.title.cmp(&b.title))
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn corpus() -> Corpus {
        Corpus::from_text(
            "Full stack developer. Built REST APIs with Node.js and Express, React front ends, \
             MongoDB and PostgreSQL. Deployed on AWS with Docker. 3+ years.",
        )
    }

    fn req(text: &str, must: bool, status: &str, evidence: &str) -> RequirementOut {
        RequirementOut {
            text: text.into(),
            must_have: must,
            status: status.into(),
            evidence: evidence.into(),
            note: "because".into(),
        }
    }

    #[test]
    fn a_skill_missing_from_the_profile_is_never_met() {
        let c = corpus();
        // Claude says met, with evidence that is in the profile but about
        // something else: .NET isn't there, so it is only partly met.
        let r = check_requirement(
            &req(
                "5+ years of C# and .NET Core Web API",
                true,
                "MET",
                "Built REST APIs",
            ),
            &c,
        );
        assert_eq!(r.status, RequirementStatus::Partly);
        assert!(r.note.contains(".net"));
        // Evidence the profile doesn't contain: not met at all.
        let r = check_requirement(
            &req(
                "Kubernetes in production",
                true,
                "MET",
                "Ran Kubernetes clusters",
            ),
            &c,
        );
        assert_eq!(r.status, RequirementStatus::NotMet);
        assert!(r.evidence.is_empty());
        // No evidence at all: not met.
        let r = check_requirement(&req("Azure", false, "PARTLY", ""), &c);
        assert_eq!(r.status, RequirementStatus::NotMet);
    }

    #[test]
    fn real_evidence_keeps_its_credit_by_meaning() {
        let c = corpus();
        let r = check_requirement(
            &req(
                "RESTful services in Node.js",
                true,
                "MET",
                "Built REST APIs with Node.js",
            ),
            &c,
        );
        assert_eq!(r.status, RequirementStatus::Met);
        // Any one of the named technologies is enough.
        let r = check_requirement(
            &req(
                "Java, C# or Node.js backend",
                true,
                "MET",
                "Node.js and Express",
            ),
            &c,
        );
        assert_eq!(r.status, RequirementStatus::Met);
        // No technology named: met on evidence alone.
        let r = check_requirement(
            &req(
                "Comfortable owning features end to end",
                false,
                "MET",
                "Full stack developer",
            ),
            &c,
        );
        assert_eq!(r.status, RequirementStatus::Met);
    }

    #[test]
    fn the_match_is_computed_with_must_haves_counted_double() {
        let checks = vec![
            RequirementCheck {
                text: "a".into(),
                must_have: true,
                status: RequirementStatus::Met,
                evidence: "x".into(),
                note: String::new(),
            },
            RequirementCheck {
                text: "b".into(),
                must_have: true,
                status: RequirementStatus::NotMet,
                evidence: String::new(),
                note: String::new(),
            },
            RequirementCheck {
                text: "c".into(),
                must_have: false,
                status: RequirementStatus::Partly,
                evidence: "x".into(),
                note: String::new(),
            },
        ];
        // (2 + 0 + 0.5) / 5 = 50%
        assert_eq!(match_percent(&checks), Some(50));
        assert_eq!(match_percent(&[]), None);
    }

    fn scanned() -> ScannedJob {
        ScannedJob {
            id: "1".into(),
            title: "Senior .NET Developer".into(),
            location: "Bengaluru".into(),
            country: "India".into(),
            posted_at: None,
            workplace: None,
            department: None,
            url: "https://x.example/1".into(),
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

    #[test]
    fn grading_ignores_any_score_the_ai_might_claim_and_lists_downgrades_as_gaps() {
        let c = corpus();
        let mut job = scanned();
        let fit = FitOut {
            job_id: "1".into(),
            requirements: vec![
                req(".NET Core Web API", true, "MET", "Built REST APIs"),
                req("C#", true, "MET", "Node.js"),
                req("SQL databases", false, "MET", "PostgreSQL"),
            ],
            pulls_up: vec!["REST APIs".into(), "rest apis".into()],
            pulls_down: vec!["No .NET".into()],
            gaps: vec![],
            not_a_fit: String::new(),
        };
        grade(&mut job, &fit, &c);
        // .NET → partly (1 of 2), C# → partly (1 of 2), SQL met (1 of 1): 3/5 = 60%.
        assert_eq!(job.score, Some(60));
        assert_eq!(job.verdict, ScanVerdict::Fit);
        assert_eq!(job.pulls_up, vec!["REST APIs"]);
        assert!(job.gaps.contains(&".NET".to_string()));
        assert!(job.gaps.contains(&"C#".to_string()));
        assert!(job
            .requirements
            .iter()
            .all(|r| r.status != RequirementStatus::Met || !r.text.contains("NET")));
    }

    #[test]
    fn low_matches_and_ruled_out_jobs_go_to_not_a_fit_with_a_reason() {
        let c = corpus();
        let mut job = scanned();
        grade(
            &mut job,
            &FitOut {
                requirements: vec![req("Kubernetes", true, "NOT_MET", "")],
                pulls_down: vec!["Needs Kubernetes".into()],
                ..Default::default()
            },
            &c,
        );
        assert_eq!(job.verdict, ScanVerdict::NotAFit);
        assert_eq!(job.reason.as_deref(), Some("0% match: Needs Kubernetes"));

        let mut job = scanned();
        grade(
            &mut job,
            &FitOut {
                requirements: vec![req("Node.js", true, "MET", "Node.js")],
                not_a_fit: "Needs 10+ years; your profile shows 3.".into(),
                ..Default::default()
            },
            &c,
        );
        assert_eq!(job.verdict, ScanVerdict::NotAFit);
        assert_eq!(job.score, Some(100));
    }

    #[test]
    fn jobs_sort_by_verdict_then_match_then_place() {
        let mut a = scanned();
        a.id = "a".into();
        a.verdict = ScanVerdict::Fit;
        a.score = Some(70);
        let mut b = a.clone();
        b.id = "b".into();
        b.score = Some(85);
        let mut c = a.clone();
        c.id = "c".into();
        c.verdict = ScanVerdict::NotAFit;
        c.score = Some(95);
        let mut d = a.clone();
        d.id = "d".into();
        d.location = "Pune".into();
        let mut jobs = vec![c, a, d, b];
        sort_jobs(&mut jobs, |j| usize::from(j.location != "Bengaluru"));
        let ids: Vec<_> = jobs.iter().map(|j| j.id.as_str()).collect();
        assert_eq!(ids, vec!["b", "a", "d", "c"]);
    }
}
