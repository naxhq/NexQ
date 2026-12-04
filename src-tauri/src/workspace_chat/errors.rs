//! Honest failures: what went wrong, in words the user can act on, and a
//! stable kind for the UI. There is no fallback provider: the message names
//! the one that failed.

use crate::ai_runs::AiRunError;
use crate::user_error::UserError;

/// `(message, error_kind)`. The message is a code with the provider's own words as `{{reason}}`.
pub fn describe(e: &AiRunError, provider: &str, model: &str) -> (UserError, &'static str) {
    let who = if model.trim().is_empty() { provider.to_string() } else { format!("{provider} ({model})") };
    // The reason is what the provider said (English text as it is) or a sentence of NexQ's own (translated).
    let reason = e.user_error();
    let said = |code: &str| UserError::new(code).with("who", who.as_str()).with_error("reason", &reason);
    let msg = match e {
        AiRunError::NoKey { .. } => said("chat.providerRefused"),
        AiRunError::RateLimited { plan_limit, .. } => match plan_limit {
            Some(_) => said("chat.usageLimit"),
            None => said("chat.rateLimited"),
        },
        AiRunError::Unavailable { .. } => said("chat.providerUnavailable"),
        AiRunError::ScopeChanged => UserError::new("ai.scopeChanged"),
        AiRunError::Cancelled => UserError::new("chat.stopped"),
        AiRunError::TooLong { needed, window } => {
            if *window == 0 {
                UserError::new("chat.tooLongNoWindow").with("needed", *needed).with("who", who.as_str())
            } else {
                UserError::new("chat.tooLongForWindow").with("needed", *needed).with("who", who.as_str()).with("window", *window)
            }
        }
        AiRunError::Preempted => UserError::new("chat.preempted"),
        AiRunError::Coded(_) | AiRunError::Other { .. } => said("chat.couldNotAnswer"),
    };
    (msg, e.kind())
}
