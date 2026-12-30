//! The WebSocket envelope and request/response payload shapes spoken with
//! the relay. This is the Rust half of `docs/mobile-protocol.md`; the Dart
//! half lives in `apps/mobile/lib/models/envelope.dart`. Keep them in sync
//! by hand, the same way `packages/types` mirrors the Rust domain model.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::UserFacingError;
use crate::util::new_id;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Envelope {
    pub v: u32,
    pub id: Value,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub payload: Value,
}

/// The hub's limit is 8 MB (`maxPayload` in the API's `hub.service.ts`).
pub const MAX_MESSAGE_BYTES: usize = 7_500_000;

impl Envelope {
    pub fn response_ok(id: Value, data: Value) -> Self {
        Self {
            v: 1,
            id,
            kind: "response".into(),
            payload: serde_json::json!({ "ok": true, "data": data }),
        }
    }

    pub fn response_err(id: Value, error: &UserFacingError) -> Self {
        Self {
            v: 1,
            id,
            kind: "response".into(),
            payload: serde_json::json!({ "ok": false, "error": { "code": error.code, "message": error.message } }),
        }
    }

    /// The message as sent. A reply over `max` bytes becomes an error reply:
    /// the hub closes the whole connection on a message over its limit.
    pub fn to_text(&self, max: usize) -> serde_json::Result<String> {
        let text = serde_json::to_string(self)?;
        if text.len() <= max {
            return Ok(text);
        }
        tracing::warn!(bytes = text.len(), "a reply was too large to send");
        serde_json::to_string(&Self::response_err(
            self.id.clone(),
            &UserFacingError {
                code: "TOO_LARGE".into(),
                message: "That is too much to send at once. Open it on your computer.".into(),
                details: None,
                recoverable: true,
            },
        ))
    }

    pub fn push(kind: &str, payload: Value) -> Self {
        Self {
            v: 1,
            id: Value::String(new_id()),
            kind: kind.into(),
            payload,
        }
    }
}

/// Request payload shapes, parsed out of `Envelope::payload` by request
/// `type`. Every variant carries only what that request needs.
#[derive(Debug, Clone, Deserialize)]
pub struct WithId {
    pub id: String,
}

/// `approve_application`: for an email application, the email exactly as
/// the user reviewed and edited it.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApprovePayload {
    pub id: String,
    #[serde(default)]
    pub email: Option<crate::domain::ApplicationEmail>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RejectPayload {
    pub id: String,
    #[serde(default)]
    pub reason: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AnswerPayload {
    pub question: String,
    pub answer: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnswerQuestionsPayload {
    pub id: String,
    pub answers: Vec<AnswerPayload>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkManualCompletePayload {
    pub id: String,
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetStatusPayload {
    pub id: String,
    pub status: String,
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordInterviewPayload {
    pub id: String,
    #[serde(flatten)]
    pub interview: crate::domain::InterviewInput,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RequestFilePayload {
    pub path: String,
    #[serde(default)]
    #[allow(dead_code)]
    pub kind: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn envelope_round_trips_and_echoes_the_request_id() {
        let raw = r#"{"v":1,"id":"req-1","type":"list_applications","payload":{}}"#;
        let env: Envelope = serde_json::from_str(raw).unwrap();
        assert_eq!(env.kind, "list_applications");
        let resp = Envelope::response_ok(env.id.clone(), serde_json::json!([1, 2]));
        let s = serde_json::to_string(&resp).unwrap();
        assert!(s.contains("\"id\":\"req-1\""));
        assert!(s.contains("\"ok\":true"));
    }

    #[test]
    fn a_reply_over_the_limit_is_sent_as_an_error_with_its_id() {
        let reply = Envelope::response_ok(Value::String("r1".into()), "x".repeat(500).into());
        assert!(reply.to_text(1_000).unwrap().contains("xxx"));
        let sent = reply.to_text(300).unwrap();
        assert!(sent.len() <= 300);
        assert!(sent.contains("\"id\":\"r1\""));
        assert!(sent.contains("TOO_LARGE"));
    }

    #[test]
    fn error_response_uses_the_same_shape_as_tauri_errors() {
        let error = UserFacingError {
            code: "AGENT_BUSY".into(),
            message: "busy".into(),
            details: None,
            recoverable: true,
        };
        let resp = Envelope::response_err(Value::String("x".into()), &error);
        let s = serde_json::to_string(&resp).unwrap();
        assert!(s.contains("\"code\":\"AGENT_BUSY\""));
        assert!(s.contains("\"ok\":false"));
    }
}
