//! A browser task that finds Chrome's extension not connected checks
//! the connection, runs once more, and stops with a clear error if it is
//! still unreachable. Tasks that don't use the browser are unaffected.

use offerpath_core::agent::steps::StepCtx;
use offerpath_core::claude::ClaudeRequest;
use offerpath_core::error::CoreError;
use offerpath_core::AppContext;
use serde_json::json;
use tokio_util::sync::CancellationToken;

#[tokio::test]
async fn an_unreachable_chrome_is_reported_as_such() {
    let dir = tempfile::tempdir().unwrap();
    let ctx = AppContext::init_mock(dir.path().join("data"))
        .await
        .unwrap();
    let step = StepCtx::new(ctx.clone(), "chrome-test", CancellationToken::new());

    let mut req = ClaudeRequest::new("chrome_check", String::new(), dir.path().into());
    req.chrome = true;
    req.mock_context = json!({ "mockChromeDisconnected": true });
    let err = step.run_claude(req.clone()).await.unwrap_err();
    assert!(
        matches!(err, CoreError::ChromeNotConnected { .. }),
        "{err:?}"
    );
    // It says what to open, and where to set it up.
    let message = err.user_message();
    assert!(message.contains("Offerpath extension"), "{message}");
    assert!(message.contains("Settings"), "{message}");

    req.chrome = false;
    assert!(step.run_claude(req).await.is_ok());
}
