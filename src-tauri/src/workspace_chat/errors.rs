//! Honest failures: what went wrong, in words the user can act on, and a
//! stable kind for the UI. There is no fallback provider: the message names
//! the one that failed.

use crate::ai_runs::AiRunError;
use crate::user_error::UserError;

/// `(message, error_kind)`. The message is a code with the provider's own words as `{{reason}}`.
pub fn describe(e: &AiRunError, provider: &str, model: &str) -> (UserError, &'static str) {
    let who = if model.trim().is_empty() { provider.to_string() } else { format!("{provider} ({model})") };
    let said = |code: &str, reason: &str| UserError::new(code).with("who", who.as_str()).with("reason", reason);
    let msg = match e {
        AiRunError::NoKey { message, .. } => said("chat.providerRefused", message),
        AiRunError::RateLimited { message, plan_limit } => match plan_limit {
            Some(_) => said("chat.usageLimit", message),
            None => said("chat.rateLimited", message),
        },
        AiRunError::Unavailable { message } => said("chat.providerUnavailable", message),
        AiRunError::Cancelled => UserError::new("chat.stopped"),
        AiRunError::TooLong { needed, window } => {
            if *window == 0 {
                UserError::new("chat.tooLongNoWindow").with("needed", *needed).with("who", who.as_str())
            } else {
                UserError::new("chat.tooLongForWindow").with("needed", *needed).with("who", who.as_str()).with("window", *window)
            }
        }
        AiRunError::Preempted => UserError::new("chat.preempted"),
        AiRunError::Other { message } => said("chat.couldNotAnswer", message),
    };
    (msg, e.kind())
}
