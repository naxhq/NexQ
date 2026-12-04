//! Settings → General → Calendar and the "Next" line on the home screen.
//! The calendar links are secrets: they are kept in the credential store under
//! reserved names and only a masked form is ever returned.

use crate::user_error::UserError;
use tauri::{command, AppHandle, Emitter};

use crate::calendar::{self, CalendarStatus, NextEvent};

/// The calendars added, when each was last read and whether the last read failed.
#[command]
pub fn get_calendar_status() -> CalendarStatus {
    calendar::service().status()
}

/// Adds a calendar from the link the user pasted. The link is read first: a
/// wrong one is refused with a sentence and nothing is saved.
#[command]
pub async fn add_calendar_feed(url: String, app: AppHandle) -> Result<CalendarStatus, UserError> {
    let status = calendar::service().add(&url).await?;
    let _ = app.emit(calendar::UPDATED_EVENT, ());
    Ok(status)
}

/// Forgets a calendar and its link.
#[command]
pub fn remove_calendar_feed(slot: usize, app: AppHandle) -> Result<CalendarStatus, UserError> {
    let status = calendar::service().remove(slot)?;
    let _ = app.emit(calendar::UPDATED_EVENT, ());
    Ok(status)
}

/// Reads every calendar now ("Update now").
#[command]
pub async fn refresh_calendar(app: AppHandle) -> CalendarStatus {
    calendar::service().refresh().await;
    let _ = app.emit(calendar::UPDATED_EVENT, ());
    calendar::service().status()
}

/// The event running now or the first one in the next 24 hours.
#[command]
pub fn get_next_calendar_event() -> Option<NextEvent> {
    calendar::service().next_event(chrono::Utc::now())
}

/// Opens an event's join link in the default browser. Only the link of an event
/// read from the user's calendar is opened, whatever the page asks for.
#[command]
pub fn open_calendar_join(event_id: String, app: AppHandle) -> Result<(), UserError> {
    use tauri_plugin_shell::ShellExt;
    let url = calendar::service().join_url(&event_id).ok_or_else(|| UserError::from("That event is no longer in your calendar"))?;
    #[allow(deprecated)]
    app.shell().open(url, None).map_err(|e| UserError::because("calendar.openFailed", e))
}
