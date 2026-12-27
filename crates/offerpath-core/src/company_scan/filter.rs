//! Which listed jobs are worth reading: in one of the chosen locations, and
//! not in a job family far from the candidate's work. Both are plain rules,
//! so a scan spends no AI on jobs that were never in reach.

use once_cell::sync::Lazy;
use regex::Regex;

use crate::careers::ListedJob;
use crate::domain::CandidateTruth;

/// Other names a city goes by. Matching is on any of them.
const CITY_ALIASES: &[&[&str]] = &[
    &["bengaluru", "bangalore", "blr"],
    &["gurugram", "gurgaon"],
    &["mumbai", "bombay"],
    &["chennai", "madras"],
    &["kolkata", "calcutta"],
    &["pune", "poona"],
    &["delhi", "new delhi", "delhi ncr", "ncr"],
    &["thiruvananthapuram", "trivandrum"],
    &["kochi", "cochin"],
    &["mysuru", "mysore"],
    &["vadodara", "baroda"],
];

fn names_for(place: &str) -> Vec<String> {
    let p = place.trim().to_lowercase();
    CITY_ALIASES
        .iter()
        .find(|group| group.contains(&p.as_str()))
        .map(|group| group.iter().map(|s| s.to_string()).collect())
        .unwrap_or_else(|| vec![p])
}

/// The position of the first chosen location the job is in (0 = most
/// wanted), or `None` when it is in none of them. No locations = anywhere.
pub fn location_rank(job: &ListedJob, locations: &[String]) -> Option<usize> {
    if locations.is_empty() {
        return Some(0);
    }
    let mut haystack = vec![words(&job.location), words(&job.country)];
    haystack.extend(job.other_locations.iter().map(|l| words(l)));
    let remote = job
        .workplace
        .as_deref()
        .is_some_and(|w| w.to_lowercase().contains("remote"));
    locations.iter().position(|loc| {
        let names = names_for(loc);
        if names.iter().any(|n| n == "remote") {
            return remote || haystack.iter().any(|h| h.contains(" remote "));
        }
        // Whole words: "India" must not match "Indiana".
        names
            .iter()
            .any(|name| haystack.iter().any(|h| h.contains(&words(name))))
    })
}

/// Lower-case words with single spaces and a space at each end, for
/// whole-word matching with `contains`.
fn words(s: &str) -> String {
    let w: Vec<String> = s
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(String::from)
        .collect();
    format!(" {} ", w.join(" "))
}

/// Default locations: the candidate's preferred places with Bengaluru first
/// when it is among them, then the home country, so other cities there
/// still count, after the preferred ones.
pub fn default_locations(truth: &CandidateTruth, home_country: &str) -> Vec<String> {
    let mut out: Vec<String> = truth
        .profile
        .preferences
        .preferred_locations
        .iter()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty() && !l.eq_ignore_ascii_case("anywhere"))
        .collect();
    if out.is_empty() {
        out.push("Bengaluru".into());
    }
    if let Some(i) = out
        .iter()
        .position(|l| names_for(l).contains(&"bengaluru".to_string()))
    {
        let b = out.remove(i);
        out.insert(0, b);
    }
    if !home_country.trim().is_empty()
        && !out
            .iter()
            .any(|l| l.eq_ignore_ascii_case(home_country.trim()))
    {
        out.push(home_country.trim().to_string());
    }
    out
}

/// Job families that are clearly unrelated to software work, by title.
/// Each is skipped only when the candidate's own roles and skills don't
/// mention it (a QA engineer keeps QA jobs).
static FAMILIES: Lazy<Vec<(&'static str, Regex, &'static [&'static str])>> = Lazy::new(|| {
    let f = |name, re: &str, own: &'static [&'static str]| {
        (
            name,
            Regex::new(&format!("(?i){re}")).expect("family pattern"),
            own,
        )
    };
    vec![
        f(
            "embedded or firmware",
            r"\b(embedded|firmware|fpga|vlsi|asic|rtl|bsp|device driver|microcontroller|autosar)\b",
            &["embedded", "firmware", "fpga", "vlsi", "microcontroller"],
        ),
        f(
            "hardware or electronics",
            r"\b(hardware|electronics?|pcb|analog|rf engineer|electrical|power electronics|signal integrity)\b",
            &["hardware", "electronics", "pcb", "electrical"],
        ),
        f(
            "test automation or QA",
            r"\b(test automation|automation test|qa engineer|quality assurance|sdet|tester|test engineer|validation engineer|verification engineer)\b",
            &[
                "qa",
                "testing",
                "test automation",
                "selenium",
                "sdet",
                "quality assurance",
            ],
        ),
        f(
            "sales or business development",
            r"\b(sales|account manager|account executive|business development|pre-?sales|key account|channel partner)\b",
            &["sales", "business development", "pre-sales", "presales"],
        ),
        f(
            "marketing",
            r"\b(marketing|brand manager|seo specialist|content writer|communications)\b",
            &["marketing", "seo"],
        ),
        f(
            "mechanical, manufacturing or plant",
            r"\b(mechanical|manufacturing|production|plant|maintenance|technician|operator|welding|hvac|cad designer|process engineer|quality engineer|supplier quality|industrial)\b",
            &["mechanical", "manufacturing", "hvac", "cad"],
        ),
        f(
            "controls and automation (PLC, SCADA)",
            r"\b(plc|scada|dcs|controls engineer|instrumentation|process control)\b",
            &["plc", "scada", "dcs", "instrumentation"],
        ),
        f(
            "finance, HR, legal or supply chain",
            r"\b(accountant|accounting|finance|financial analyst|payroll|tax|audit|treasury|hr|human resources|talent acquisition|recruiter|legal|counsel|paralegal|procurement|purchasing|sourcing|supply chain|logistics|buyer|warehouse)\b",
            &[
                "finance",
                "accounting",
                "hr",
                "recruit",
                "procurement",
                "supply chain",
                "logistics",
            ],
        ),
        f(
            "field service or customer support",
            r"\b(field service|service engineer|customer service|call center|technical support|help ?desk)\b",
            &["support", "helpdesk", "help desk", "field service"],
        ),
    ]
});

/// The candidate's own roles, skills and experience titles, lower-cased.
fn own_words(truth: &CandidateTruth) -> String {
    let p = &truth.profile;
    let mut words: Vec<String> = p.preferences.target_roles.clone();
    words.push(p.personal.current_title.clone());
    words.extend(super::all_skills(p));
    words.extend(truth.experiences.iter().map(|e| e.role.clone()));
    words.join(" | ").to_lowercase()
}

/// Why a job is in a family far from the candidate's work, if it is.
pub fn unrelated_family(title: &str, truth: &CandidateTruth) -> Option<String> {
    let own = own_words(truth);
    FAMILIES.iter().find_map(|(name, re, theirs)| {
        if re.is_match(title) && !theirs.iter().any(|w| own.contains(w)) {
            Some(format!(
                "{} role, far from your own work.",
                with_article(name)
            ))
        } else {
            None
        }
    })
}

fn with_article(name: &str) -> String {
    let an = name.starts_with(['a', 'e', 'i', 'o', 'u']);
    format!("{} {name}", if an { "An" } else { "A" })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::{CandidateProfile, CandidateTruth};

    fn truth(roles: &[&str], skills: &[&str]) -> CandidateTruth {
        let mut profile: CandidateProfile = serde_json::from_value(serde_json::json!({
            "id": "p", "userId": "u",
            "createdAt": "2026-01-01T00:00:00Z", "updatedAt": "2026-01-01T00:00:00Z"
        }))
        .unwrap();
        profile.preferences.target_roles = roles.iter().map(|s| s.to_string()).collect();
        profile.skills.backend = skills.iter().map(|s| s.to_string()).collect();
        CandidateTruth {
            profile,
            experiences: vec![],
            projects: vec![],
            master_resume_text: None,
        }
    }

    fn job(location: &str, country: &str) -> ListedJob {
        ListedJob {
            id: "1".into(),
            title: "Software Engineer".into(),
            location: location.into(),
            country: country.into(),
            url: "https://x.example/1".into(),
            ..Default::default()
        }
    }

    #[test]
    fn locations_match_by_any_name_and_rank_in_order() {
        let locs = vec!["Bengaluru".to_string(), "India".to_string()];
        assert_eq!(
            location_rank(&job("Bangalore, Karnataka, India", "India"), &locs),
            Some(0)
        );
        assert_eq!(
            location_rank(&job("Hyderabad, Telangana, India", "India"), &locs),
            Some(1)
        );
        assert_eq!(
            location_rank(&job("Indianapolis, Indiana", "United States"), &locs),
            None
        );
        assert_eq!(location_rank(&job("Prague", "Czechia"), &[]), Some(0));
        let mut remote = job("Anywhere", "");
        remote.workplace = Some("Remote".into());
        assert_eq!(location_rank(&remote, &["Remote".to_string()]), Some(0));
    }

    #[test]
    fn default_locations_put_bengaluru_first_then_the_home_country() {
        let mut t = truth(&[], &[]);
        t.profile.preferences.preferred_locations =
            vec!["Pune".into(), "Bangalore".into(), "Remote".into()];
        assert_eq!(
            default_locations(&t, "India"),
            vec!["Bangalore", "Pune", "Remote", "India"]
        );
        t.profile.preferences.preferred_locations = vec![];
        assert_eq!(default_locations(&t, "India"), vec!["Bengaluru", "India"]);
    }

    #[test]
    fn unrelated_families_are_skipped_unless_they_are_the_candidates_own() {
        let dev = truth(&["Full Stack Developer"], &["Node.js", "React"]);
        assert!(unrelated_family("Embedded Software Engineer - Firmware", &dev).is_some());
        assert!(unrelated_family("Senior Test Automation Engineer", &dev).is_some());
        assert!(unrelated_family("Account Manager, Building Solutions", &dev).is_some());
        assert!(unrelated_family("Senior Software Engineer - .NET", &dev).is_none());
        assert!(unrelated_family("Full Stack Developer (React/Node)", &dev).is_none());
        let qa = truth(&["QA Engineer"], &["Selenium"]);
        assert!(unrelated_family("Senior Test Automation Engineer", &qa).is_none());
    }
}
