//! The referral pack: the chosen jobs with links, a short note for the
//! friend, the gaps mapped to Learn plugins, and which jobs share a resume.
//! All plain rules: nothing here is written by AI, so nothing can be invented.

use std::collections::BTreeMap;

use crate::domain::*;
use crate::targeting::TargetingSettings;

/// A Learn plugin and the words a gap may use for what it teaches.
pub struct PluginRef {
    pub id: &'static str,
    pub title: &'static str,
    /// In Learn now (`plugins/<id>`); false = planned.
    pub available: bool,
    pub topics: &'static [&'static str],
}

/// Learn's plugins (`plugins/*/plugin.json`) plus the planned ones a gap may
/// point to. A test keeps the available ones in step with `plugins/`.
pub const PLUGINS: &[PluginRef] = &[
    PluginRef {
        id: "javascript",
        title: "JavaScript",
        available: true,
        topics: &["javascript", "js", "es6", "ecmascript"],
    },
    PluginRef {
        id: "typescript",
        title: "TypeScript",
        available: true,
        topics: &["typescript", "ts"],
    },
    PluginRef {
        id: "node",
        title: "Node.js",
        available: true,
        topics: &["node", "node.js", "nodejs"],
    },
    PluginRef {
        id: "rest",
        title: "REST APIs with Express",
        available: true,
        topics: &["rest", "rest api", "restful", "express", "api design"],
    },
    PluginRef {
        id: "react",
        title: "React",
        available: true,
        topics: &["react", "react.js", "reactjs", "hooks", "jsx"],
    },
    PluginRef {
        id: "mongodb",
        title: "MongoDB",
        available: true,
        topics: &["mongodb", "mongo", "nosql", "mongoose"],
    },
    PluginRef {
        id: "sql",
        title: "SQL (PostgreSQL)",
        available: true,
        topics: &[
            "sql",
            "postgresql",
            "postgres",
            "rdbms",
            "sql server",
            "t-sql",
        ],
    },
    PluginRef {
        id: "orm",
        title: "ORMs: Prisma, Drizzle, TypeORM, Sequelize, Mongoose",
        available: true,
        topics: &["orm", "prisma", "typeorm", "sequelize", "drizzle"],
    },
    PluginRef {
        id: "graphql",
        title: "GraphQL",
        available: true,
        topics: &["graphql", "apollo"],
    },
    PluginRef {
        id: "testing",
        title: "Testing with Vitest",
        available: true,
        topics: &[
            "testing",
            "unit testing",
            "unit tests",
            "tdd",
            "jest",
            "vitest",
            "integration testing",
        ],
    },
    PluginRef {
        id: "dotnet",
        title: ".NET and C#",
        available: true,
        topics: &[
            ".net",
            "dotnet",
            "asp.net",
            "asp.net core",
            "c#",
            "csharp",
            ".net core",
            "web api",
            "entity framework",
            "ef core",
            "linq",
        ],
    },
    PluginRef {
        id: "python",
        title: "Python",
        available: true,
        topics: &["python", "python3", "pytest", "asyncio"],
    },
    PluginRef {
        id: "aws",
        title: "AWS",
        available: true,
        topics: &[
            "aws",
            "amazon web services",
            "s3",
            "sqs",
            "sns",
            "dynamodb",
            "lambda",
            "serverless",
            "cloudwatch",
        ],
    },
    PluginRef {
        id: "docker",
        title: "Docker and CI/CD",
        available: true,
        topics: &[
            "docker",
            "dockerfile",
            "docker compose",
            "containers",
            "ci/cd",
            "cicd",
            "github actions",
            "devops",
        ],
    },
    PluginRef {
        id: "git",
        title: "Git",
        available: true,
        topics: &["git", "github", "gitlab", "version control"],
    },
    PluginRef {
        id: "nextjs",
        title: "Next.js",
        available: true,
        topics: &[
            "next.js",
            "nextjs",
            "app router",
            "server components",
            "ssr",
        ],
    },
    PluginRef {
        id: "html",
        title: "HTML",
        available: true,
        topics: &["html", "html5", "semantic html", "accessibility", "wcag"],
    },
    PluginRef {
        id: "css",
        title: "CSS",
        available: true,
        topics: &["css", "css3", "flexbox", "css grid", "responsive design"],
    },
    PluginRef {
        id: "c",
        title: "C",
        available: true,
        topics: &["c", "c language", "c programming", "embedded c"],
    },
    PluginRef {
        id: "cpp",
        title: "C++",
        available: true,
        topics: &["c++", "cpp", "c/c++", "stl"],
    },
    PluginRef {
        id: "dart",
        title: "Dart",
        available: true,
        topics: &["dart", "flutter"],
    },
    PluginRef {
        id: "microservices",
        title: "Microservices and messaging",
        available: true,
        topics: &[
            "microservices",
            "microservice",
            "kafka",
            "rabbitmq",
            "message broker",
            "event-driven",
            "event driven",
        ],
    },
    PluginRef {
        id: "nestjs",
        title: "NestJS",
        available: true,
        topics: &["nestjs", "nest.js", "nest"],
    },
    PluginRef {
        id: "mysql",
        title: "MySQL",
        available: true,
        topics: &["mysql", "innodb"],
    },
    PluginRef {
        id: "redis",
        title: "Redis and BullMQ",
        available: true,
        topics: &[
            "redis",
            "valkey",
            "bullmq",
            "job queues",
            "job queue",
            "background jobs",
            "distributed locks",
        ],
    },
    // Not the CSS plugin: "Tailwind CSS" is a longer match than "css".
    PluginRef {
        id: "tailwind",
        title: "Tailwind CSS",
        available: true,
        topics: &[
            "tailwind",
            "tailwind css",
            "tailwindcss",
            "tailwind v4",
            "bootstrap",
        ],
    },
    PluginRef {
        id: "kubernetes",
        title: "Kubernetes for interviews",
        available: true,
        topics: &[
            "kubernetes",
            "k8s",
            "kubectl",
            "helm",
            "kustomize",
            "container orchestration",
        ],
    },
    PluginRef {
        id: "azure",
        title: "Azure",
        available: true,
        topics: &[
            "azure",
            "microsoft azure",
            "azure functions",
            "azure service bus",
            "cosmos db",
            "entra id",
            "application insights",
            "bicep",
        ],
    },
    PluginRef {
        id: "angular",
        title: "Angular for React developers",
        available: true,
        topics: &["angular", "angularjs", "rxjs"],
    },
    PluginRef {
        id: "vue",
        title: "Vue for React developers",
        available: true,
        topics: &["vue", "vue.js", "vuejs", "pinia", "vuex", "nuxt", "nuxt.js"],
    },
    PluginRef {
        id: "auth",
        title: "Authentication and web security",
        available: true,
        topics: &[
            "authentication",
            "authorization",
            "oauth",
            "oauth2",
            "openid connect",
            "oidc",
            "jwt",
            "sso",
            "single sign-on",
            "saml",
            "rbac",
            "owasp",
            "web security",
            "application security",
        ],
    },
    PluginRef {
        id: "ai",
        title: "LLM and RAG integration",
        available: true,
        topics: &[
            "llm",
            "llms",
            "large language models",
            "generative ai",
            "genai",
            "rag",
            "retrieval augmented generation",
            "retrieval-augmented generation",
            "embeddings",
            "vector search",
            "vector database",
            "vector databases",
            "semantic search",
            "prompt engineering",
            "ai agents",
        ],
    },
    PluginRef {
        id: "go",
        title: "Go for Node developers",
        available: true,
        topics: &["go", "golang", "goroutines"],
    },
    PluginRef {
        id: "elasticsearch",
        title: "Elasticsearch and search",
        available: true,
        topics: &[
            "elasticsearch",
            "elastic search",
            "elastic stack",
            "elk",
            "opensearch",
            "lucene",
        ],
    },
    PluginRef {
        id: "dsa",
        title: "DSA for interviews",
        available: true,
        topics: &[
            "data structures",
            "algorithms",
            "dsa",
            "problem solving",
            "leetcode",
        ],
    },
    PluginRef {
        id: "system-design",
        title: "System design",
        available: true,
        topics: &[
            "system design",
            "distributed systems",
            "scalability",
            "architecture",
            "caching",
            "message queues",
        ],
    },
    PluginRef {
        id: "java",
        title: "Java and Spring Boot",
        available: true,
        topics: &[
            "java",
            "spring",
            "spring boot",
            "spring mvc",
            "hibernate",
            "jpa",
            "junit",
        ],
    },
    PluginRef {
        id: "linux",
        title: "Linux and the shell for backend developers",
        available: true,
        topics: &[
            "linux",
            "bash",
            "shell scripting",
            "unix",
            "debian",
            "ubuntu",
            "systemd",
            "nginx",
        ],
    },
    PluginRef {
        id: "grpc",
        title: "gRPC, WebSockets and real-time APIs",
        available: true,
        topics: &[
            "grpc",
            "websocket",
            "websockets",
            "web sockets",
            "socket.io",
            "server-sent events",
            "protocol buffers",
            "protobuf",
            "webhooks",
            "webrtc",
        ],
    },
    PluginRef {
        id: "pyweb",
        title: "FastAPI and Django",
        available: true,
        topics: &[
            "fastapi",
            "django",
            "flask",
            "django rest framework",
            "drf",
            "pydantic",
            "sqlalchemy",
            "celery",
        ],
    },
    // No bare "cloud": it is longer than "aws", so "AWS cloud" would land here.
    PluginRef {
        id: "gcp",
        title: "Google Cloud",
        available: false,
        topics: &["gcp", "google cloud"],
    },
    PluginRef {
        id: "iac",
        title: "Terraform and Jenkins",
        available: false,
        topics: &["terraform", "jenkins", "ansible"],
    },
];

fn words(s: &str) -> String {
    let w: Vec<String> = s
        .to_lowercase()
        .split(|c: char| !(c.is_alphanumeric() || matches!(c, '#' | '+' | '.' | '/' | '-')))
        .map(|w| w.trim_matches('.').to_string())
        .map(|w| if w == "net" { ".net".into() } else { w })
        .filter(|w| !w.is_empty())
        .collect();
    format!(" {} ", w.join(" "))
}

/// The plugin that teaches a gap, if any.
pub fn plugin_for(gap: &str) -> Option<&'static PluginRef> {
    let g = words(gap);
    // The longest topic that appears wins (".net core" over "core"-ish matches).
    PLUGINS
        .iter()
        .flat_map(|p| p.topics.iter().map(move |t| (p, *t)))
        .filter(|(_, t)| g.contains(&words(t)))
        .max_by_key(|(_, t)| t.len())
        .map(|(p, _)| p)
}

/// The chosen jobs' gaps, most asked-for first, each with its plugin.
pub fn gap_links(chosen: &[&ScannedJob]) -> Vec<GapLink> {
    let mut count: BTreeMap<String, (String, u32)> = BTreeMap::new();
    for job in chosen {
        let mut seen = std::collections::HashSet::new();
        for gap in &job.gaps {
            let key = gap.trim().to_lowercase();
            if key.is_empty() || !seen.insert(key.clone()) {
                continue;
            }
            count
                .entry(key)
                .or_insert_with(|| (gap.trim().to_string(), 0))
                .1 += 1;
        }
    }
    let mut list: Vec<(String, u32)> = count.into_values().collect();
    list.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    list.into_iter()
        .take(12)
        .map(|(gap, jobs)| {
            let plugin = plugin_for(&gap);
            let text = match plugin {
                Some(p) if p.available => format!("Brush up: {gap} → open the {} plugin", p.title),
                Some(p) => format!(
                    "Brush up: {gap} → open the {} plugin when available",
                    p.title
                ),
                None => format!("Brush up: {gap} (no Learn plugin for it yet)"),
            };
            GapLink {
                gap,
                plugin_id: plugin.map(|p| p.id.to_string()),
                plugin_title: plugin.map(|p| p.title.to_string()),
                available: plugin.is_some_and(|p| p.available),
                jobs,
                text,
            }
        })
        .collect()
}

/// The note for the friend: the roles with their ids and links, in plain
/// words. The user reads and edits it before sending; it claims nothing
/// about their skills.
pub fn referral_note(
    company: &str,
    friend_name: Option<&str>,
    candidate_name: &str,
    chosen: &[&ScannedJob],
) -> String {
    let hello = match friend_name.map(str::trim).filter(|n| !n.is_empty()) {
        Some(name) => format!("Hi {name},"),
        None => "Hi,".to_string(),
    };
    let roles = chosen
        .iter()
        .map(|j| {
            let place = if j.location.is_empty() {
                String::new()
            } else {
                format!(", {}", j.location)
            };
            format!("- {} (Job ID {}{place})\n  {}", j.title, j.id, j.url)
        })
        .collect::<Vec<_>>()
        .join("\n");
    let ask = if chosen.len() == 1 {
        "this role"
    } else {
        "these roles"
    };
    let sign = candidate_name.trim();
    format!(
        "{hello}\n\nI hope you're doing well. I'm looking at openings at {company} and {ask} look like a good match for my background:\n\n{roles}\n\nWould you be comfortable referring me? I've attached my resume. Happy to share anything else you need.\n\nThank you!{}",
        if sign.is_empty() {
            String::new()
        } else {
            format!("\n{sign}")
        }
    )
}

/// Which chosen jobs share one resume. `per_job`: one each. Otherwise one
/// for every job the candidate may work in without a visa, and one per
/// other country, because a resume for a job abroad says the candidate
/// needs sponsorship there and that line is wrong anywhere else.
pub fn resume_groups(
    chosen: &[&ScannedJob],
    per_job: bool,
    targeting: &TargetingSettings,
) -> Vec<(Option<String>, Vec<String>)> {
    if per_job {
        return chosen
            .iter()
            .map(|j| (abroad_country(j, targeting), vec![j.id.clone()]))
            .collect();
    }
    let mut groups: Vec<(Option<String>, Vec<String>)> = Vec::new();
    for j in chosen {
        let key = abroad_country(j, targeting);
        match groups.iter_mut().find(|(k, _)| *k == key) {
            Some((_, ids)) => ids.push(j.id.clone()),
            None => groups.push((key, vec![j.id.clone()])),
        }
    }
    groups
}

/// The job's country when the candidate can't work there without a visa.
pub fn abroad_country(job: &ScannedJob, targeting: &TargetingSettings) -> Option<String> {
    let country = crate::targeting::canonical_country(&job.country);
    (!country.is_empty() && !targeting.may_work_in(&country)).then_some(country)
}

/// What a job abroad means for the candidate, shown on its card.
pub fn abroad_note(job: &ScannedJob, targeting: &TargetingSettings) -> Option<String> {
    let country = abroad_country(job, targeting)?;
    let remote = job
        .workplace
        .as_deref()
        .is_some_and(|w| w.to_lowercase().contains("remote"));
    Some(if remote {
        format!(
            "Remote for a team in {country}: check it accepts people living in {}.",
            targeting.home_country
        )
    } else {
        format!("In {country}: you would need visa sponsorship to work there.")
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn job(id: &str, gaps: &[&str], country: &str) -> ScannedJob {
        ScannedJob {
            id: id.into(),
            title: format!("Engineer {id}"),
            location: "Bengaluru, India".into(),
            country: country.into(),
            posted_at: None,
            workplace: None,
            department: None,
            url: format!("https://careers.example/job/{id}"),
            description: String::new(),
            verdict: ScanVerdict::Fit,
            score: Some(70),
            requirements: vec![],
            pulls_up: vec![],
            pulls_down: vec![],
            gaps: gaps.iter().map(|g| g.to_string()).collect(),
            reason: None,
            abroad: None,
        }
    }

    #[test]
    fn gaps_map_to_plugins_and_say_when_one_is_not_there_yet() {
        let a = job("1", &[".NET Web API", "Kubernetes"], "India");
        let b = job("2", &[".NET Web API", "SQL Server"], "India");
        let c = job("3", &["Domain knowledge of building automation"], "India");
        let links = gap_links(&[&a, &b, &c]);
        assert_eq!(links[0].gap, ".NET Web API");
        assert_eq!(links[0].jobs, 2);
        assert_eq!(links[0].plugin_id.as_deref(), Some("dotnet"));
        assert!(links[0].available);
        assert_eq!(
            links[0].text,
            "Brush up: .NET Web API → open the .NET and C# plugin"
        );
        let sql = links.iter().find(|l| l.gap == "SQL Server").unwrap();
        assert_eq!(sql.plugin_id.as_deref(), Some("sql"));
        assert!(sql.available);
        let k8s = links.iter().find(|l| l.gap == "Kubernetes").unwrap();
        assert_eq!(k8s.plugin_id.as_deref(), Some("kubernetes"));
        for (gap, id) in [
            ("Microsoft Azure", "azure"),
            ("Azure Cosmos DB", "azure"),
            ("AWS cloud", "aws"),
            ("Experience with OpenSearch", "elasticsearch"),
            ("ELK stack", "elasticsearch"),
            ("JWT and OAuth 2.0", "auth"),
            ("FastAPI", "pyweb"),
            ("Django REST Framework", "pyweb"),
            ("Go", "go"),
            ("Golang", "go"),
        ] {
            let link = &gap_links(&[&job("5", &[gap], "India")])[0];
            assert_eq!(
                (link.plugin_id.as_deref(), link.available),
                (Some(id), true)
            );
        }
        let later = gap_links(&[&job("4", &["Terraform"], "India")]);
        assert_eq!(later[0].plugin_id.as_deref(), Some("iac"));
        assert!(!later[0].available);
        assert_eq!(
            later[0].text,
            "Brush up: Terraform → open the Terraform and Jenkins plugin when available"
        );
        let domain = links.iter().find(|l| l.gap.starts_with("Domain")).unwrap();
        assert!(domain.plugin_id.is_none());
    }

    /// Plugins in `plugins/` that teach no job skill, so gaps never point at them.
    const NOT_SKILL_PLUGINS: &[&str] = &["missions"];

    #[test]
    fn available_plugins_match_the_plugins_folder() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../plugins");
        let mut on_disk: Vec<String> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.path().join("plugin.json").exists())
            .map(|e| e.file_name().to_string_lossy().to_string())
            // Daily missions practise the user's own apps, not a skill a job asks for.
            .filter(|id| !NOT_SKILL_PLUGINS.contains(&id.as_str()))
            .collect();
        on_disk.sort();
        let mut listed: Vec<String> = PLUGINS
            .iter()
            .filter(|p| p.available)
            .map(|p| p.id.to_string())
            .collect();
        listed.sort();
        assert_eq!(listed, on_disk, "update company_scan::pack::PLUGINS");
    }

    #[test]
    fn the_note_lists_ids_and_links_and_claims_nothing() {
        let a = job("101", &[], "India");
        let b = job("202", &[], "India");
        let note = referral_note("Honeywell", Some("Asha"), "Biswajit", &[&a, &b]);
        assert!(note.starts_with("Hi Asha,"));
        assert!(note.contains("Engineer 101 (Job ID 101, Bengaluru, India)"));
        assert!(note.contains("https://careers.example/job/202"));
        assert!(note.contains("these roles"));
        assert!(note.ends_with("Thank you!\nBiswajit"));
        assert!(!note.to_lowercase().contains("years of experience"));
    }

    #[test]
    fn a_shared_resume_is_split_by_country_for_jobs_abroad() {
        let targeting = TargetingSettings::default();
        let a = job("1", &[], "India");
        let b = job("2", &[], "IN");
        let c = job("3", &[], "Germany");
        let groups = resume_groups(&[&a, &b, &c], false, &targeting);
        assert_eq!(groups.len(), 2);
        assert_eq!(groups[0].1, vec!["1", "2"]);
        assert_eq!(groups[1].0.as_deref(), Some("Germany"));
        assert_eq!(resume_groups(&[&a, &b, &c], true, &targeting).len(), 3);
        assert_eq!(
            abroad_note(&c, &targeting).as_deref(),
            Some("In Germany: you would need visa sponsorship to work there.")
        );
        assert!(abroad_note(&a, &targeting).is_none());
    }
}
