//! Spawns `claude -p` and streams its output.

use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Arc;

use async_trait::async_trait;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio_util::sync::CancellationToken;

use super::discover::ClaudeCli;
use super::protocol::{ClaudeEvent, ClaudeRequest, ClaudeResponse, EventSink, StreamParser};
use crate::error::{CoreError, CoreResult};
use crate::secrets::redact_secrets;

#[async_trait]
pub trait ClaudeRunner: Send + Sync {
    async fn run(
        &self,
        request: ClaudeRequest,
        sink: EventSink,
        cancel: CancellationToken,
    ) -> CoreResult<ClaudeResponse>;
    fn is_mock(&self) -> bool {
        false
    }
}

pub struct CliClaudeRunner {
    cli: ClaudeCli,
}

impl CliClaudeRunner {
    pub fn new(cli: ClaudeCli) -> Self {
        Self { cli }
    }

    pub fn cli(&self) -> &ClaudeCli {
        &self.cli
    }

    /// `picker`: the desktop exe that serves `choose_file`, when this run
    /// gets it (see `ClaudeRequest::file_picker`).
    fn build_args(req: &ClaudeRequest, picker: Option<&std::path::Path>) -> Vec<String> {
        let mut args: Vec<String> = vec![
            "-p".into(),
            "--output-format".into(),
            "stream-json".into(),
            "--verbose".into(),
            "--permission-mode".into(),
            "dontAsk".into(),
            "--strict-mcp-config".into(),
            "--max-turns".into(),
            req.max_turns.to_string(),
        ];
        if req.chrome {
            args.push("--chrome".into());
        } else {
            args.push("--no-chrome".into());
        }
        if req.disable_builtin_tools {
            args.push("--tools".into());
            // Claude in Chrome's file_upload needs the session to be able
            // to read the file, which it can't with Read switched off. Read
            // stays limited to the run folder and `add_dirs` (see `run`).
            args.push(if req.add_dirs.is_empty() {
                String::new()
            } else {
                "Read".into()
            });
        }
        let mut allowed = req.allowed_tools.clone();
        if picker.is_some() && !req.file_picker.is_empty() {
            allowed.push(crate::file_picker::TOOL.into());
        }
        if !allowed.is_empty() {
            args.push("--allowedTools".into());
            args.push(allowed.join(","));
        }
        if let Some(model) = req.model.as_deref().filter(|m| !m.trim().is_empty()) {
            args.push("--model".into());
            args.push(model.trim().to_string());
        }
        if req.max_budget_usd > 0.0 {
            args.push("--max-budget-usd".into());
            args.push(format!("{:.2}", req.max_budget_usd));
        }
        if let Some(schema) = &req.json_schema {
            args.push("--json-schema".into());
            args.push(schema.to_string());
        }
        if let Some(file) = &req.system_prompt_file {
            args.push("--append-system-prompt-file".into());
            args.push(file.to_string_lossy().to_string());
        }
        for dir in &req.add_dirs {
            args.push("--add-dir".into());
            args.push(dir.to_string_lossy().to_string());
        }
        if let Some(sid) = &req.resume_session {
            args.push("--resume".into());
            args.push(sid.clone());
        }
        args
    }
}

#[async_trait]
impl ClaudeRunner for CliClaudeRunner {
    async fn run(
        &self,
        req: ClaudeRequest,
        sink: EventSink,
        cancel: CancellationToken,
    ) -> CoreResult<ClaudeResponse> {
        std::fs::create_dir_all(&req.cwd)?;
        let picker = crate::file_picker::helper().filter(|_| !req.file_picker.is_empty());
        let mut args = Self::build_args(&req, picker.map(|p| p.as_path()));
        let stem = file_stem(&req.label);
        if let Some(exe) = picker {
            // Upload buttons without a file input open Chrome's "Open"
            // window; this server lets the run choose the file there.
            let mcp_path = req.cwd.join(format!("{stem}-mcp.json"));
            std::fs::write(
                &mcp_path,
                serde_json::to_vec_pretty(&crate::file_picker::mcp_config(exe, &req.file_picker))?,
            )?;
            args.push("--mcp-config".into());
            args.push(mcp_path.to_string_lossy().to_string());
        }
        if !req.add_dirs.is_empty() {
            // Claude in Chrome uploads only files the session may *read*
            // under its permission rules; `--add-dir` alone doesn't grant
            // that in dontAsk mode. A settings file (not --allowedTools)
            // because the paths contain spaces.
            let settings_path = req.cwd.join(format!("{stem}-settings.json"));
            std::fs::write(
                &settings_path,
                serde_json::to_vec_pretty(&upload_settings(&req.add_dirs))?,
            )?;
            args.push("--settings".into());
            args.push(settings_path.to_string_lossy().to_string());
        }
        let log_path: PathBuf = req.cwd.join(format!(
            "{}-{}.ndjson",
            stem,
            chrono::Utc::now().format("%Y%m%dT%H%M%S")
        ));
        let prompt_path = req.cwd.join(format!("{stem}-prompt.md"));
        std::fs::write(&prompt_path, &req.prompt)?;

        tracing::info!(label = %req.label, chrome = req.chrome, max_turns = req.max_turns, "starting claude");
        tracing::debug!(args = ?args.iter().map(|a| crate::util::truncate(a, 120)).collect::<Vec<_>>(), "claude arguments");

        let mut cmd = self.cli.command();
        cmd.args(&args)
            .current_dir(&req.cwd)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut child = cmd.spawn().map_err(|e| CoreError::ClaudeCliUnavailable {
            details: format!("failed to start claude: {e}"),
        })?;

        // Feed the prompt and close stdin.
        if let Some(mut stdin) = child.stdin.take() {
            let prompt = req.prompt.clone();
            tokio::spawn(async move {
                let _ = stdin.write_all(prompt.as_bytes()).await;
                let _ = stdin.shutdown().await;
            });
        }
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| CoreError::other("no stdout from claude"))?;
        let stderr = child.stderr.take();

        let stderr_sink = sink.clone();
        let stderr_task = tokio::spawn(async move {
            let mut collected = String::new();
            if let Some(stderr) = stderr {
                let mut lines = BufReader::new(stderr).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let line = redact_secrets(&line);
                    if collected.len() < 8000 {
                        collected.push_str(&line);
                        collected.push('\n');
                    }
                    if !line.trim().is_empty() {
                        stderr_sink(ClaudeEvent::Stderr { text: line });
                    }
                }
            }
            collected
        });

        let mut parser = StreamParser::new();
        let mut log_file = tokio::fs::File::create(&log_path).await.ok();
        let mut lines = BufReader::new(stdout).lines();
        let started = tokio::time::Instant::now();
        let hard_deadline = started + req.max_duration;
        let mut last_output = started;
        let mut timed_out: Option<String> = None;
        let mut cancelled = false;

        loop {
            let idle_deadline = last_output + req.timeout;
            tokio::select! {
                _ = cancel.cancelled() => { cancelled = true; break; }
                _ = tokio::time::sleep_until(idle_deadline.min(hard_deadline)) => {
                    timed_out = Some(if idle_deadline <= hard_deadline {
                        format!("Claude made no progress for {} minutes", req.timeout.as_secs().div_ceil(60))
                    } else {
                        format!("Claude was still running after {} minutes", req.max_duration.as_secs() / 60)
                    });
                    break;
                }
                line = lines.next_line() => {
                    match line {
                        Ok(Some(line)) => {
                            last_output = tokio::time::Instant::now();
                            if let Some(f) = log_file.as_mut() {
                                let _ = f.write_all(redact_secrets(&line).as_bytes()).await;
                                let _ = f.write_all(b"\n").await;
                            }
                            for ev in parser.parse_line(&line) {
                                sink(ev);
                            }
                        }
                        Ok(None) => break,
                        Err(e) => {
                            tracing::warn!(error = %e, "error reading claude output");
                            break;
                        }
                    }
                }
            }
        }

        if cancelled || timed_out.is_some() {
            let _ = child.kill().await;
            let _ = child.wait().await;
            stderr_task.abort();
            if cancelled {
                tracing::info!(label = %req.label, "claude run cancelled");
                return Err(CoreError::Cancelled);
            }
            tracing::warn!(label = %req.label, "claude run timed out");
            return Err(CoreError::ClaudeRunFailed {
                message: timed_out.unwrap_or_default(),
                details: format!("log: {}", log_path.display()),
            });
        }

        let status = child.wait().await.map_err(|e| CoreError::ClaudeRunFailed {
            message: "process error".into(),
            details: e.to_string(),
        })?;
        let stderr_text = stderr_task.await.unwrap_or_default();
        let mut response = parser.into_response();
        response.raw_log_path = Some(log_path.to_string_lossy().to_string());

        if response.subtype == "no_result" {
            let details = format!(
                "exit status: {status}\nstderr:\n{stderr_text}\nlog: {}",
                log_path.display()
            );
            let lower = stderr_text.to_lowercase();
            if lower.contains("not logged in")
                || lower.contains("please run /login")
                || lower.contains("authentication")
            {
                return Err(CoreError::ClaudeNotAuthenticated { details });
            }
            return Err(CoreError::ClaudeRunFailed {
                message: "Claude produced no result".into(),
                details,
            });
        }
        if response.is_error {
            let message = if response.text.is_empty() {
                format!("Claude ended with {}", response.subtype)
            } else {
                crate::util::truncate(&response.text, 300)
            };
            if response.subtype.contains("max_turns") {
                tracing::warn!(label = %req.label, "claude hit the turn limit");
            } else if response.subtype.contains("budget") {
                tracing::warn!(label = %req.label, "claude hit the budget limit");
            }
            return Err(CoreError::ClaudeRunFailed {
                message,
                details: format!(
                    "subtype: {}\nstderr:\n{}\nlog: {}",
                    response.subtype,
                    stderr_text,
                    log_path.display()
                ),
            });
        }
        tracing::info!(label = %req.label, cost_usd = response.cost_usd, turns = response.num_turns, "claude finished");
        Ok(response)
    }
}

/// Shared handle type used throughout the agent.
pub type SharedRunner = Arc<dyn ClaudeRunner>;

/// A permission rule letting the session read everything under `dir`, in
/// Claude Code's form for absolute paths: POSIX separators, the Windows
/// drive as `/c`, and a leading `//` (e.g. `Read(//c/Users/Ada Lovelace/x/**)`).
pub fn read_rule(dir: &std::path::Path) -> String {
    let mut s = dir.to_string_lossy().replace('\\', "/");
    for prefix in ["//?/", "//./"] {
        if let Some(rest) = s.strip_prefix(prefix) {
            s = rest.to_string();
        }
    }
    let bytes = s.as_bytes();
    if bytes.len() >= 2 && bytes[1] == b':' && bytes[0].is_ascii_alphabetic() {
        s = format!("/{}{}", (bytes[0] as char).to_ascii_lowercase(), &s[2..]);
    }
    let s = s.trim_end_matches('/');
    format!("Read(/{s}/**)")
}

/// Settings granting read access to exactly these folders (see `run`).
pub fn upload_settings(dirs: &[PathBuf]) -> serde_json::Value {
    serde_json::json!({
        "permissions": {
            "allow": dirs.iter().map(|d| read_rule(d)).collect::<Vec<_>>(),
            "additionalDirectories": dirs.iter().map(|d| d.to_string_lossy().to_string()).collect::<Vec<_>>(),
        }
    })
}

/// Labels like `discover:linkedin` are fine in logs but not in file names: on
/// Windows a `:` makes NTFS write an alternate data stream on a file named
/// `discover` instead, hiding the transcript.
fn file_stem(label: &str) -> String {
    let stem: String = label
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    if stem.is_empty() {
        "claude".into()
    } else {
        stem
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn transcript_file_names_have_no_colons() {
        assert_eq!(file_stem("discover:linkedin"), "discover-linkedin");
        assert_eq!(file_stem("parse_profile"), "parse_profile");
        assert_eq!(file_stem("extract:acme/co"), "extract-acme-co");
        assert_eq!(file_stem(""), "claude");
    }

    #[test]
    fn args_are_locked_down() {
        let mut req = ClaudeRequest::new("analyze", "hi".into(), PathBuf::from("."));
        req.json_schema = Some(serde_json::json!({"type":"object"}));
        req.chrome = true;
        req.allowed_tools = vec!["mcp__claude-in-chrome__navigate".into()];
        req.max_budget_usd = 2.0;
        req.timeout = Duration::from_secs(1);
        let args = CliClaudeRunner::build_args(&req, None);
        assert!(args.contains(&"--permission-mode".to_string()));
        assert!(args.contains(&"dontAsk".to_string()));
        assert!(args.contains(&"--chrome".to_string()));
        assert!(args.contains(&"--json-schema".to_string()));
        assert!(args.contains(&"--max-budget-usd".to_string()));
        assert!(args.contains(&"mcp__claude-in-chrome__navigate".to_string()));
        assert!(!args.iter().any(|a| a.contains("dangerously")));
        assert!(!args.iter().any(|a| a == "bypassPermissions"));
    }

    #[test]
    fn read_rules_use_claude_codes_absolute_path_form() {
        assert_eq!(
            read_rule(std::path::Path::new(
                r"C:\Users\Ada Lovelace\AppData\Roaming\Offerpath\resumes\generated\acme\v1"
            )),
            "Read(//c/Users/Ada Lovelace/AppData/Roaming/Offerpath/resumes/generated/acme/v1/**)"
        );
        assert_eq!(
            read_rule(std::path::Path::new("/home/ada/resumes/")),
            "Read(//home/ada/resumes/**)"
        );
        let settings = upload_settings(&[PathBuf::from("/home/ada/resumes")]);
        assert_eq!(
            settings["permissions"]["allow"][0],
            "Read(//home/ada/resumes/**)"
        );
    }

    #[test]
    fn upload_folders_are_granted_with_add_dir() {
        let mut req = ClaudeRequest::new("apply", "hi".into(), PathBuf::from("."));
        req.add_dirs = vec![PathBuf::from("resumes/generated/acme/v1")];
        let args = CliClaudeRunner::build_args(&req, None);
        let i = args
            .iter()
            .position(|a| a == "--add-dir")
            .expect("--add-dir passed");
        assert!(args[i + 1].ends_with("v1"));
        let t = args.iter().position(|a| a == "--tools").unwrap();
        assert_eq!(args[t + 1], "Read", "uploads need Read available");
        let plain = CliClaudeRunner::build_args(
            &ClaudeRequest::new("analyze", "hi".into(), PathBuf::from(".")),
            None,
        );
        let t = plain.iter().position(|a| a == "--tools").unwrap();
        assert_eq!(plain[t + 1], "", "other runs keep every built-in tool off");
    }

    #[test]
    fn the_file_picker_tool_is_allowed_only_when_the_helper_runs() {
        let mut req = ClaudeRequest::new("apply", "hi".into(), PathBuf::from("."));
        req.allowed_tools = vec!["mcp__claude-in-chrome__file_upload".into()];
        req.file_picker = vec![PathBuf::from("resume.pdf")];
        let allowed = |args: &[String]| {
            let i = args.iter().position(|a| a == "--allowedTools").unwrap();
            args[i + 1].clone()
        };
        let exe = std::path::Path::new("offerpath-desktop.exe");
        let with = CliClaudeRunner::build_args(&req, Some(exe));
        assert!(allowed(&with).ends_with(",mcp__offerpath__choose_file"));
        let without = CliClaudeRunner::build_args(&req, None);
        assert!(!allowed(&without).contains("choose_file"));
        req.file_picker.clear();
        assert!(!allowed(&CliClaudeRunner::build_args(&req, Some(exe))).contains("choose_file"));
    }
}
