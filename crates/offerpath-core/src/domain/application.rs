use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use super::Entity;
use crate::error::{CoreError, CoreResult};
use crate::util::{new_id, now};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ApplicationStatus {
    Discovered,
    Analyzed,
    Shortlisted,
    ReadyForReview,
    Approved,
    Applying,
    Applied,
    ManualActionRequired,
    WaitingForUser,
    Rejected,
    Interview,
    Offer,
    Withdrawn,
}

impl ApplicationStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            ApplicationStatus::Discovered => "DISCOVERED",
            ApplicationStatus::Analyzed => "ANALYZED",
            ApplicationStatus::Shortlisted => "SHORTLISTED",
            ApplicationStatus::ReadyForReview => "READY_FOR_REVIEW",
            ApplicationStatus::Approved => "APPROVED",
            ApplicationStatus::Applying => "APPLYING",
            ApplicationStatus::Applied => "APPLIED",
            ApplicationStatus::ManualActionRequired => "MANUAL_ACTION_REQUIRED",
            ApplicationStatus::WaitingForUser => "WAITING_FOR_USER",
            ApplicationStatus::Rejected => "REJECTED",
            ApplicationStatus::Interview => "INTERVIEW",
            ApplicationStatus::Offer => "OFFER",
            ApplicationStatus::Withdrawn => "WITHDRAWN",
        }
    }

    /// Allowed transitions. Approval is the only way into `Approved`, and only
    /// `Approved` (or a user-resumed `WaitingForUser`) may enter `Applying`.
    pub fn can_transition_to(self, next: ApplicationStatus) -> bool {
        use ApplicationStatus as S;
        if self == next {
            return true;
        }
        match self {
            S::Discovered => matches!(next, S::Analyzed | S::Rejected),
            S::Analyzed => matches!(next, S::Shortlisted | S::Rejected | S::ReadyForReview),
            S::Shortlisted => matches!(next, S::ReadyForReview | S::Rejected),
            S::ReadyForReview => {
                matches!(next, S::Approved | S::Rejected | S::ManualActionRequired)
            }
            S::Approved => matches!(
                next,
                S::Applying | S::Rejected | S::ManualActionRequired | S::Applied | S::Withdrawn
            ),
            S::Applying => matches!(
                next,
                S::Applied
                    | S::ManualActionRequired
                    | S::WaitingForUser
                    | S::Rejected
                    | S::Withdrawn
            ),
            S::WaitingForUser => matches!(
                next,
                S::Applying | S::ManualActionRequired | S::Rejected | S::Applied | S::Withdrawn
            ),
            S::ManualActionRequired => {
                matches!(next, S::Applied | S::Rejected | S::Withdrawn | S::Applying)
            }
            // ManualActionRequired: the employer wrote that it isn't
            // complete or isn't on file, so it was never really received.
            S::Applied => matches!(
                next,
                S::Interview | S::Rejected | S::Withdrawn | S::Offer | S::ManualActionRequired
            ),
            S::Interview => matches!(next, S::Offer | S::Rejected | S::Withdrawn),
            S::Offer => matches!(next, S::Withdrawn | S::Rejected),
            S::Rejected => matches!(next, S::ReadyForReview),
            S::Withdrawn => false,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum AnswerSource {
    /// From the reusable answer database.
    Known,
    /// Typed by the user during this application.
    User,
    /// Derived from the candidate profile (name, email, etc.).
    Profile,
    /// Left blank on purpose.
    Skipped,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ApplicationAnswer {
    pub question: String,
    pub answer: String,
    pub source: AnswerSource,
}

/// A question the browser workflow could not answer from known data.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PendingQuestion {
    #[serde(default = "new_id")]
    pub id: String,
    pub question: String,
    /// "text" | "textarea" | "select" | "radio" | "checkbox" | "number" | "date" | "file" | "unknown"
    #[serde(default)]
    pub field_type: String,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub required: bool,
    #[serde(default)]
    pub context: String,
}

/// How an interview takes place, as the user records it.
pub const INTERVIEW_MODES: &[&str] = &["PHONE", "VIDEO", "ON_SITE", "OTHER"];

/// An interview the user was called for, recorded by hand (the phone,
/// web or desktop "Got an interview call" action).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Interview {
    #[serde(default = "new_id")]
    pub id: String,
    /// When it takes place, if known.
    #[serde(default)]
    pub scheduled_at: Option<DateTime<Utc>>,
    /// One of [`INTERVIEW_MODES`], or empty when not known.
    #[serde(default)]
    pub mode: String,
    /// "HR screening", "Technical round 2", ...
    #[serde(default)]
    pub round: String,
    /// Who called or who interviews, free text.
    #[serde(default)]
    pub contact: String,
    #[serde(default)]
    pub notes: String,
    pub recorded_at: DateTime<Utc>,
}

/// What the user fills in to record an interview.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct InterviewInput {
    pub scheduled_at: Option<DateTime<Utc>>,
    pub mode: String,
    pub round: String,
    pub contact: String,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StatusChange {
    pub status: ApplicationStatus,
    pub at: DateTime<Utc>,
    #[serde(default)]
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Application {
    pub id: String,
    pub user_id: String,
    pub job_id: String,
    pub status: ApplicationStatus,
    #[serde(default)]
    pub resume_id: Option<String>,
    #[serde(default)]
    pub cover_letter_id: Option<String>,
    #[serde(default)]
    pub application_url: String,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub answers: Vec<ApplicationAnswer>,
    #[serde(default)]
    pub pending_questions: Vec<PendingQuestion>,
    #[serde(default)]
    pub status_history: Vec<StatusChange>,
    #[serde(default)]
    pub potential_issues: Vec<String>,
    #[serde(default)]
    pub approved_at: Option<DateTime<Utc>>,
    #[serde(default)]
    pub applied_at: Option<DateTime<Utc>>,
    /// Plain-language reason when the automatic application could not finish.
    #[serde(default)]
    pub failure_reason: Option<String>,
    /// What Claude saw that proves (or disproves) submission.
    #[serde(default)]
    pub evidence: Option<String>,
    /// The receipt: a screenshot of the page that showed the confirmation,
    /// saved in the data directory (`receipts/<application id>.png`).
    #[serde(default)]
    pub evidence_screenshot: Option<String>,
    #[serde(default)]
    pub claude_session_id: Option<String>,
    #[serde(default)]
    pub run_id: Option<String>,
    #[serde(default)]
    pub manual_completed: bool,
    /// Replies from the employer found in the user's Gmail (inbox or spam).
    #[serde(default)]
    pub replies: Vec<EmailReply>,
    /// When the application email was saved as a Gmail draft for the user
    /// to review and send (jobs they shared).
    #[serde(default)]
    pub email_drafted_at: Option<DateTime<Utc>>,
    /// The email an email application sends, exactly as the user reviewed
    /// and edited it when approving. None: built from the posting and the
    /// cover letter.
    #[serde(default)]
    pub email: Option<ApplicationEmail>,
    /// Interviews the user recorded for this application, oldest first.
    #[serde(default)]
    pub interviews: Vec<Interview>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// An application email: one recipient, a subject and a plain-text body.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ApplicationEmail {
    pub to: String,
    pub subject: String,
    pub body: String,
}

impl ApplicationEmail {
    /// Trimmed, or why it can't be sent: one valid address, a subject of
    /// at most 300 characters and a body of at most 20,000.
    pub fn validated(&self) -> CoreResult<ApplicationEmail> {
        let to = self.to.trim();
        let subject = self.subject.trim();
        let body = self.body.trim();
        if !crate::util::looks_like_email(to) || to.contains([',', ';', ' ']) {
            return Err(CoreError::Validation(
                "The email needs one valid recipient address.".into(),
            ));
        }
        if subject.is_empty() || subject.chars().count() > 300 {
            return Err(CoreError::Validation(
                "The email needs a subject (at most 300 characters).".into(),
            ));
        }
        if body.is_empty() || body.chars().count() > 20_000 {
            return Err(CoreError::Validation(
                "The email needs a message (at most 20,000 characters).".into(),
            ));
        }
        Ok(ApplicationEmail {
            to: to.to_string(),
            subject: subject.to_string(),
            body: body.to_string(),
        })
    }
}

/// One email from an employer about an application, found by the inbox
/// check. Read-only: Offerpath never answers it.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EmailReply {
    #[serde(default = "new_id")]
    pub id: String,
    pub from: String,
    pub subject: String,
    /// As Gmail shows it (e.g. "Sep 28, 2026, 10:14 AM").
    #[serde(default)]
    pub received_at: String,
    /// "INBOX" or "SPAM".
    #[serde(default)]
    pub folder: String,
    /// INTERVIEW, ASSESSMENT, QUESTION, OFFER, REJECTION, ACKNOWLEDGEMENT,
    /// INCOMPLETE (the employer says it isn't finished or on file) or OTHER.
    #[serde(default)]
    pub kind: String,
    /// One or two sentences: what they want and by when.
    #[serde(default)]
    pub summary: String,
    /// An interview invite's exact date and time, when the email states one.
    #[serde(
        default,
        deserialize_with = "lenient_time",
        skip_serializing_if = "Option::is_none"
    )]
    pub interview_at: Option<DateTime<Utc>>,
    /// An interview invite's mode (one of [`INTERVIEW_MODES`]) and round, as stated.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub interview_mode: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub interview_round: String,
    /// When the employer wants the answer or the work, when the email says so.
    #[serde(
        default,
        deserialize_with = "lenient_time",
        skip_serializing_if = "Option::is_none"
    )]
    pub reply_by: Option<DateTime<Utc>>,
    /// The job description, word for word, when the email contains one.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub job_description: String,
    #[serde(default = "now")]
    pub found_at: DateTime<Utc>,
}

/// A date-time the agent wrote: anything that isn't RFC 3339 is left out
/// instead of failing the whole inbox check.
fn lenient_time<'de, D>(deserializer: D) -> Result<Option<DateTime<Utc>>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let raw = serde_json::Value::deserialize(deserializer)?;
    Ok(raw.as_str().and_then(|s| {
        DateTime::parse_from_rfc3339(s.trim())
            .ok()
            .map(|t| t.with_timezone(&Utc))
    }))
}

impl EmailReply {
    /// The same email reported again by a later check.
    pub fn same_email(&self, other: &EmailReply) -> bool {
        let norm = |s: &str| s.trim().to_lowercase();
        norm(&self.from) == norm(&other.from)
            && norm(&self.subject) == norm(&other.subject)
            && norm(&self.received_at) == norm(&other.received_at)
    }
}

impl Application {
    pub fn new(user_id: &str, job_id: &str, url: &str, source: &str) -> Self {
        let ts = now();
        Self {
            id: new_id(),
            user_id: user_id.into(),
            job_id: job_id.into(),
            status: ApplicationStatus::Discovered,
            resume_id: None,
            cover_letter_id: None,
            application_url: url.into(),
            source: source.into(),
            notes: String::new(),
            answers: vec![],
            pending_questions: vec![],
            status_history: vec![StatusChange {
                status: ApplicationStatus::Discovered,
                at: ts,
                reason: "created".into(),
            }],
            potential_issues: vec![],
            approved_at: None,
            applied_at: None,
            failure_reason: None,
            evidence: None,
            evidence_screenshot: None,
            claude_session_id: None,
            run_id: None,
            manual_completed: false,
            replies: vec![],
            email_drafted_at: None,
            email: None,
            interviews: vec![],
            created_at: ts,
            updated_at: ts,
        }
    }

    pub fn transition(
        &mut self,
        next: ApplicationStatus,
        reason: impl Into<String>,
    ) -> CoreResult<()> {
        if !self.status.can_transition_to(next) {
            return Err(CoreError::InvalidTransition(format!(
                "application {} cannot go from {} to {}",
                self.id,
                self.status.as_str(),
                next.as_str()
            )));
        }
        if self.status != next {
            let ts = now();
            self.status = next;
            self.status_history.push(StatusChange {
                status: next,
                at: ts,
                reason: reason.into(),
            });
            if next == ApplicationStatus::Approved {
                self.approved_at = Some(ts);
            }
            if next == ApplicationStatus::Applied {
                self.applied_at = Some(ts);
            }
            self.updated_at = ts;
        }
        Ok(())
    }

    pub fn is_approved(&self) -> bool {
        self.approved_at.is_some()
            && matches!(
                self.status,
                ApplicationStatus::Approved
                    | ApplicationStatus::Applying
                    | ApplicationStatus::WaitingForUser
                    | ApplicationStatus::Applied
                    | ApplicationStatus::ManualActionRequired
            )
    }
}

impl Entity for Application {
    const COLLECTION: &'static str = "applications";
    fn id(&self) -> &str {
        &self.id
    }
    fn updated_at(&self) -> DateTime<Utc> {
        self.updated_at
    }
}

/// Outcome reported by the browser application workflow.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ApplyOutcome {
    Submitted,
    HumanInputRequired,
    ManualActionRequired,
    /// The posting is gone (taken down, expired, "no longer accepting"):
    /// nothing was sent and there is nothing anyone can do about it.
    PostingClosed,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ApplyResult {
    pub outcome: ApplyOutcome,
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub evidence: String,
    #[serde(default)]
    pub application_url: String,
    #[serde(default)]
    pub answers_used: Vec<ApplicationAnswer>,
    #[serde(default)]
    pub unknown_questions: Vec<PendingQuestion>,
    #[serde(default)]
    pub steps_completed: Vec<String>,
    /// Only for a one-click job site that sends the resume saved on the
    /// candidate's profile: whether that profile has the master resume back
    /// after the tailored one was put there for this application. `None`
    /// when the profile resume wasn't touched.
    #[serde(default)]
    pub profile_resume_restored: Option<bool>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn approval_is_required_before_applying() {
        let mut app = Application::new("u", "j", "https://example.com", "LinkedIn");
        app.transition(ApplicationStatus::Analyzed, "").unwrap();
        app.transition(ApplicationStatus::ReadyForReview, "")
            .unwrap();
        assert!(app.transition(ApplicationStatus::Applying, "").is_err());
        assert!(!app.is_approved());
        app.transition(ApplicationStatus::Approved, "user").unwrap();
        assert!(app.is_approved());
        app.transition(ApplicationStatus::Applying, "").unwrap();
        app.transition(ApplicationStatus::WaitingForUser, "question")
            .unwrap();
        app.transition(ApplicationStatus::Applying, "answered")
            .unwrap();
        app.transition(ApplicationStatus::Applied, "submitted")
            .unwrap();
        assert!(app.applied_at.is_some());
        assert_eq!(app.status_history.len(), 8);
    }

    #[test]
    fn rejected_can_be_reopened_only_to_review() {
        let mut app = Application::new("u", "j", "u", "s");
        app.transition(ApplicationStatus::Rejected, "no").unwrap();
        assert!(app.transition(ApplicationStatus::Applied, "").is_err());
        app.transition(ApplicationStatus::ReadyForReview, "reopen")
            .unwrap();
    }

    #[test]
    fn manual_action_can_be_marked_applied() {
        let mut app = Application::new("u", "j", "u", "s");
        app.transition(ApplicationStatus::Analyzed, "").unwrap();
        app.transition(ApplicationStatus::ReadyForReview, "")
            .unwrap();
        app.transition(ApplicationStatus::Approved, "").unwrap();
        app.transition(ApplicationStatus::Applying, "").unwrap();
        app.transition(ApplicationStatus::ManualActionRequired, "captcha")
            .unwrap();
        app.transition(ApplicationStatus::Applied, "user marked")
            .unwrap();
    }
}
