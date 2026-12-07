use super::catalog::{self, Msg};
use tauri::{
    menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, PredefinedMenuItem},
    AppHandle, Wry,
};

/// One row of a tray menu.
pub(crate) enum Entry {
    /// A clickable item: menu id (handled in lib.rs `on_menu_event`) and label (a catalog message).
    Item(&'static str, Msg),
    /// "Hide from Screen Share" (stealth mode), checked while it is on.
    ScreenShare,
    Separator,
}

use Entry::{Item, ScreenShare, Separator};

/// Idle: opening the dashboard comes first, since NexQ has no taskbar
/// button under stealth mode and the tray is the way back to it.
pub(crate) const IDLE_MENU: &[Entry] = &[
    Item("open_dashboard", Msg::OpenDashboard),
    Item("start_meeting", Msg::StartMeeting),
    Separator,
    Item("copy_ai_answer", Msg::CopyAiAnswer),
    Item("copy_action_items", Msg::CopyActionItems),
    Item("copy_summary", Msg::CopySummary),
    Item("copy_transcript", Msg::CopyTranscript),
    Separator,
    ScreenShare,
    Item("bring_windows", Msg::BringWindows),
    Item("settings", Msg::Settings),
    Item("quit", Msg::Quit),
];

/// During a meeting: back to the meeting or to the dashboard first.
pub(crate) const MEETING_MENU: &[Entry] = &[
    Item("show_overlay", Msg::ShowOverlay),
    Item("open_dashboard", Msg::OpenDashboard),
    Separator,
    Item("stop_meeting", Msg::StopMeeting),
    Separator,
    Item("toggle_mic", Msg::MuteMicrophone),
    Item("toggle_system", Msg::MuteSystemAudio),
    Separator,
    ScreenShare,
    Item("toggle_stealth", Msg::HideOverlay),
    Item("bring_windows", Msg::BringWindows),
    Separator,
    Item("copy_ai_answer", Msg::CopyAiAnswer),
    Item("copy_action_items", Msg::CopyActionItems),
    Item("copy_summary", Msg::CopySummary),
    Item("copy_transcript", Msg::CopyTranscript),
    Separator,
    Item("settings", Msg::Settings),
    Item("quit", Msg::Quit),
];

/// Whether a row belongs in the menu here: "Hide from Screen Share" only where it works.
fn shown(entry: &Entry, stealth_supported: bool) -> bool {
    !matches!(entry, ScreenShare) || stealth_supported
}

fn build(app: &AppHandle, layout: &[Entry]) -> Result<Menu<Wry>, tauri::Error> {
    let stealth_supported = crate::commands::stealth_commands::stealth_supported();
    let mut items: Vec<Box<dyn IsMenuItem<Wry>>> = Vec::with_capacity(layout.len());
    for entry in layout.iter().filter(|e| shown(e, stealth_supported)) {
        items.push(match entry {
            Item(id, label) => Box::new(MenuItem::with_id(app, *id, catalog::text(*label), true, None::<&str>)?),
            ScreenShare => Box::new(CheckMenuItem::with_id(
                app,
                "toggle_screen_share_stealth",
                catalog::text(Msg::HideFromScreenShare),
                true,
                crate::commands::stealth_commands::stealth_enabled(),
                None::<&str>,
            )?),
            Separator => Box::new(PredefinedMenuItem::separator(app)?),
        });
    }
    let refs: Vec<&dyn IsMenuItem<Wry>> = items.iter().map(|i| i.as_ref()).collect();
    Menu::with_items(app, &refs)
}

/// Build the idle-state tray menu.
pub fn build_idle_menu(app: &AppHandle) -> Result<Menu<Wry>, tauri::Error> {
    build(app, IDLE_MENU)
}

/// Build the meeting-active tray menu.
pub fn build_meeting_menu(app: &AppHandle) -> Result<Menu<Wry>, tauri::Error> {
    build(app, MEETING_MENU)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids(layout: &[Entry]) -> Vec<&'static str> {
        layout
            .iter()
            .filter_map(|e| match e {
                Entry::Item(id, _) => Some(*id),
                Entry::ScreenShare => Some("toggle_screen_share_stealth"),
                Entry::Separator => None,
            })
            .collect()
    }

    #[test]
    fn the_dashboard_is_first_in_both_menus() {
        assert_eq!(ids(IDLE_MENU)[0], "open_dashboard");
        assert_eq!(&ids(MEETING_MENU)[..2], ["show_overlay", "open_dashboard"]);
    }

    #[test]
    fn hide_from_screen_share_is_left_out_where_it_does_not_work() {
        for layout in [IDLE_MENU, MEETING_MENU] {
            assert!(layout.iter().any(|e| matches!(e, Entry::ScreenShare) && shown(e, true)));
            assert!(!layout.iter().any(|e| matches!(e, Entry::ScreenShare) && shown(e, false)));
            // Every other row stays either way.
            let others = |supported| layout.iter().filter(|e| !matches!(e, Entry::ScreenShare) && shown(e, supported)).count();
            assert_eq!(others(true), others(false));
            assert_eq!(others(false), layout.len() - 1);
        }
    }

    #[test]
    fn both_menus_keep_settings_and_quit_last() {
        for layout in [IDLE_MENU, MEETING_MENU] {
            assert_eq!(ids(layout)[ids(layout).len() - 2..], ["settings", "quit"]);
        }
    }
}
