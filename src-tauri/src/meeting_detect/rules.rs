//! Which call app is in a meeting, from what the OS reports: the processes
//! holding an active microphone session and the titles of their windows.
//! Pure functions, so the rules are testable without Zoom installed.
//!
//! The call apps are a data table ([`RULES`]): one row per app with its
//! executables, how to read a call's title from its own windows, and how to
//! recognize it in a browser tab. A new app is a new row and its tests.

use std::collections::BTreeMap;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

/// What NexQ does when an app starts a call.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AppPolicy {
    /// Show the prompt.
    #[default]
    Ask,
    /// Start a meeting without asking.
    Auto,
    /// Leave the call alone.
    Off,
}

impl AppPolicy {
    fn parse(value: &str) -> Option<Self> {
        match value {
            "ask" => Some(Self::Ask),
            "auto" => Some(Self::Auto),
            "off" => Some(Self::Off),
            _ => None,
        }
    }
}

/// Meeting apps are asked about by default; chat apps (calls are a side
/// feature, and a voice message holds the microphone too) are left alone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AppKind {
    Meeting,
    Chat,
}

impl AppKind {
    pub fn default_policy(self) -> AppPolicy {
        match self {
            AppKind::Meeting => AppPolicy::Ask,
            AppKind::Chat => AppPolicy::Off,
        }
    }
}

/// User settings for meeting detection (mirrors `MeetingDetectionConfig` in types.ts).
///
/// Read from what the frontend saved, including the v3.1.0 shape with one
/// boolean per app (`zoom: true`): true means Ask, false means Don't ask.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(from = "RawConfig")]
pub struct MeetingDetectionConfig {
    pub enabled: bool,
    /// App id -> what to do. An app without an entry follows its kind's default.
    pub app_policies: BTreeMap<String, AppPolicy>,
    /// End a meeting started from a detected call when the call ends.
    pub end_when_call_ends: bool,
    /// Seconds before an unanswered prompt goes away (0 = stays until the call ends).
    pub auto_dismiss_secs: u32,
    /// AI scenario a meeting started from the prompt uses (`AIScenario`).
    pub default_scenario: String,
    /// Seconds between checks (at least [`MIN_CHECK_SECS`]).
    pub check_interval_secs: u32,
}

/// The saved settings as they may be on disk: every key optional, the old
/// per-app booleans still accepted.
#[derive(Deserialize, Default)]
#[serde(default)]
struct RawConfig {
    enabled: Option<bool>,
    app_policies: BTreeMap<String, serde_json::Value>,
    end_when_call_ends: Option<bool>,
    auto_dismiss_secs: Option<u32>,
    default_scenario: Option<String>,
    check_interval_secs: Option<u32>,
    // v3.1.0: one switch per app.
    zoom: Option<bool>,
    teams: Option<bool>,
    google_meet: Option<bool>,
    webex: Option<bool>,
    slack: Option<bool>,
    discord: Option<bool>,
}

impl From<RawConfig> for MeetingDetectionConfig {
    fn from(raw: RawConfig) -> Self {
        let defaults = Self::default();
        let mut app_policies: BTreeMap<String, AppPolicy> = raw
            .app_policies
            .iter()
            .filter_map(|(id, v)| Some((id.clone(), AppPolicy::parse(v.as_str()?)?)))
            .collect();
        let legacy = [
            ("zoom", raw.zoom),
            ("teams", raw.teams),
            ("google_meet", raw.google_meet),
            ("webex", raw.webex),
            ("slack", raw.slack),
            ("discord", raw.discord),
        ];
        for (id, on) in legacy {
            if let Some(on) = on {
                app_policies.entry(id.to_string()).or_insert(if on { AppPolicy::Ask } else { AppPolicy::Off });
            }
        }
        Self {
            enabled: raw.enabled.unwrap_or(defaults.enabled),
            app_policies,
            end_when_call_ends: raw.end_when_call_ends.unwrap_or(defaults.end_when_call_ends),
            auto_dismiss_secs: raw.auto_dismiss_secs.unwrap_or(defaults.auto_dismiss_secs),
            default_scenario: raw.default_scenario.unwrap_or(defaults.default_scenario),
            check_interval_secs: raw.check_interval_secs.unwrap_or(defaults.check_interval_secs),
        }
    }
}

pub const MIN_CHECK_SECS: u32 = 1;
pub const MAX_CHECK_SECS: u32 = 60;

impl MeetingDetectionConfig {
    /// Time between checks, kept within 1–60 s.
    pub fn check_interval(&self) -> Duration {
        Duration::from_secs(u64::from(self.check_interval_secs.clamp(MIN_CHECK_SECS, MAX_CHECK_SECS)))
    }

    /// What to do when `app` starts a call.
    pub fn policy_of(&self, app: &AppRule) -> AppPolicy {
        self.app_policies.get(app.id).copied().unwrap_or_else(|| app.kind.default_policy())
    }

    /// [`Self::policy_of`] by the app's id (the id of a [`DetectedMeeting`]).
    pub fn policy_for_id(&self, id: &str) -> AppPolicy {
        match RULES.iter().find(|r| r.id == id) {
            Some(rule) => self.policy_of(rule),
            None => self.app_policies.get(id).copied().unwrap_or(AppPolicy::Off),
        }
    }
}

impl Default for MeetingDetectionConfig {
    /// Off until the frontend pushes the saved settings at startup.
    fn default() -> Self {
        Self {
            enabled: false,
            app_policies: BTreeMap::new(),
            end_when_call_ends: true,
            auto_dismiss_secs: 60,
            default_scenario: "team_meeting".to_string(),
            check_interval_secs: 3,
        }
    }
}

/// One call app: how to tell it is in a call.
#[derive(Debug)]
pub struct AppRule {
    pub id: &'static str,
    pub name: &'static str,
    pub kind: AppKind,
    /// Lowercase Windows executable names: a microphone session of one of them is a call.
    pub exes: &'static [&'static str],
    /// The same on Linux and macOS: the lowercase file name of the app's executable
    /// (on macOS the app's main executable, which its helper processes are mapped to).
    pub unix_exes: &'static [&'static str],
    /// The call's title from the title of one of the app's own windows.
    pub native_title: fn(&str) -> Option<String>,
    /// Whether an active browser tab (browser name already stripped) is this
    /// app's call: `Some(title)` when it is, the title being `None` when the
    /// tab shows none. Chat apps never report a title, which is a person's name.
    pub web: fn(&str) -> Option<Option<String>>,
}

/// A call app, as a row of [`RULES`].
pub type CallApp = &'static AppRule;

/// Every call app NexQ recognizes, in the order the settings list them. The
/// order also decides which wins when a browser window matches two.
pub const RULES: &[AppRule] = &[
    AppRule {
        id: "zoom",
        name: "Zoom",
        kind: AppKind::Meeting,
        exes: &["zoom.exe"],
        unix_exes: &["zoom", "zoom.us"],
        native_title: zoom_title,
        web: web_zoom,
    },
    AppRule {
        id: "teams",
        name: "Microsoft Teams",
        kind: AppKind::Meeting,
        exes: &["ms-teams.exe", "teams.exe", "msteams.exe"],
        unix_exes: &["teams-for-linux", "teams", "msteams", "microsoft teams", "microsoft teams (work or school)", "microsoft teams classic"],
        native_title: teams_title,
        web: web_teams,
    },
    AppRule {
        id: "google_meet",
        name: "Google Meet",
        kind: AppKind::Meeting,
        exes: &[],
        unix_exes: &[],
        native_title: no_title,
        web: google_meet_title,
    },
    AppRule {
        id: "webex",
        name: "Webex",
        kind: AppKind::Meeting,
        exes: &["ciscocollabhost.exe", "webex.exe", "webexmta.exe", "atmgr.exe"],
        unix_exes: &["webex", "ciscocollabhost", "cisco webex meetings", "webex meetings"],
        native_title: webex_title,
        web: web_webex,
    },
    AppRule {
        id: "goto",
        name: "GoTo",
        kind: AppKind::Meeting,
        exes: &["goto.exe", "gotomeeting.exe", "g2mcomm.exe", "g2mui.exe", "g2mlauncher.exe"],
        unix_exes: &["goto", "gotomeeting", "goto meeting"],
        native_title: no_title,
        web: web_goto,
    },
    AppRule {
        id: "ringcentral",
        name: "RingCentral",
        kind: AppKind::Meeting,
        exes: &["ringcentral.exe", "ringcentralmeetings.exe"],
        unix_exes: &["ringcentral", "ringcentral meetings", "ringcentral video"],
        native_title: no_title,
        web: web_ringcentral,
    },
    AppRule {
        id: "whereby",
        name: "Whereby",
        kind: AppKind::Meeting,
        exes: &[],
        unix_exes: &[],
        native_title: no_title,
        web: web_whereby,
    },
    AppRule {
        id: "jitsi",
        name: "Jitsi",
        kind: AppKind::Meeting,
        exes: &["jitsi meet.exe"],
        unix_exes: &["jitsi meet", "jitsi-meet"],
        native_title: no_title,
        web: web_jitsi,
    },
    AppRule {
        id: "gather",
        name: "Gather",
        kind: AppKind::Chat,
        exes: &["gather.exe"],
        unix_exes: &["gather"],
        native_title: no_title,
        web: web_gather,
    },
    AppRule {
        id: "element",
        name: "Element",
        kind: AppKind::Chat,
        exes: &["element.exe"],
        unix_exes: &["element", "element-desktop"],
        native_title: no_title,
        web: web_element,
    },
    AppRule {
        id: "slack",
        name: "Slack",
        kind: AppKind::Chat,
        exes: &["slack.exe"],
        unix_exes: &["slack"],
        native_title: no_title,
        web: web_slack_huddle,
    },
    AppRule {
        id: "discord",
        name: "Discord",
        kind: AppKind::Chat,
        exes: &["discord.exe"],
        unix_exes: &["discord", "discordptb", "discordcanary", "discord ptb", "discord canary", "vesktop", "legcord"],
        native_title: no_title,
        web: web_discord,
    },
    AppRule {
        id: "whatsapp",
        name: "WhatsApp",
        kind: AppKind::Chat,
        exes: &["whatsapp.exe", "whatsapp.root.exe"],
        unix_exes: &["whatsapp", "whatsapp-for-linux", "zapzap"],
        native_title: no_title,
        web: web_whatsapp,
    },
];

/// A visible top-level window: its process's executable (lowercase file
/// name), title and window class.
#[derive(Debug, Clone)]
pub struct WindowInfo {
    pub exe: String,
    pub title: String,
    pub class: String,
}

/// A meeting in progress in a call app (sent to the frontend as `DetectedMeeting`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DetectedMeeting {
    /// `AppRule::id`.
    pub app: String,
    pub app_name: String,
    /// The meeting's title when the app shows one in a window title.
    pub title: Option<String>,
    /// The executable that holds the call (`zoom.exe`, or the browser the tab is in), so
    /// per-app capture follows that browser and not the first one that is running.
    #[serde(default)]
    pub exe: Option<String>,
}

impl DetectedMeeting {
    pub fn new(app: CallApp, title: Option<String>) -> Self {
        Self { app: app.id.to_string(), app_name: app.name.to_string(), title, exe: None }
    }

    pub fn in_exe(mut self, exe: &str) -> Self {
        self.exe = Some(exe.to_string());
        self
    }
}

/// Browsers, by the executable names `exes` and `unix_exes` use.
const BROWSERS: &[&str] = &[
    // Windows
    "chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "opera.exe", "vivaldi.exe", "arc.exe",
    // Linux
    "chrome", "chromium", "chromium-browser", "google-chrome", "google-chrome-stable", "msedge", "microsoft-edge",
    "firefox", "firefox-bin", "firefox-esr", "librewolf", "brave", "brave-browser", "opera", "vivaldi-bin", "zen",
    "zen-bin", "floorp",
    // macOS
    "google chrome", "google chrome beta", "google chrome canary", "microsoft edge", "safari", "arc", "brave browser",
    "vivaldi", "orion",
];

fn native_app(exe: &str) -> Option<CallApp> {
    RULES.iter().find(|r| r.exes.contains(&exe) || r.unix_exes.contains(&exe))
}

/// Whether an executable is a call app or a browser: the windows whose titles matter.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn may_hold_call(exe: &str) -> bool {
    native_app(exe).is_some() || BROWSERS.contains(&exe)
}

/// Whether any capturing process could be a call (window titles are only
/// read then, keeping the usual idle pass to the mic-session check).
pub fn may_be_call(capturing: &[String]) -> bool {
    capturing.iter().any(|e| native_app(e).is_some() || BROWSERS.contains(&e.as_str()))
}

/// Every call in progress, if call apps are using the microphone, the one
/// shown first. `capturing` holds the lowercase executable names of
/// processes with an active microphone session (NexQ itself excluded). What
/// to do about a call is its app's policy, decided by the caller.
pub fn detect_all(capturing: &[String], windows: &[WindowInfo], cfg: &MeetingDetectionConfig) -> Vec<DetectedMeeting> {
    let mut found: Vec<DetectedMeeting> = Vec::new();
    if !cfg.enabled {
        return found;
    }
    fn windows_of<'a>(windows: &'a [WindowInfo], exe: &'a str) -> impl Iterator<Item = &'a WindowInfo> + 'a {
        windows.iter().filter(move |w| w.exe == exe)
    }
    fn add(found: &mut Vec<DetectedMeeting>, call: DetectedMeeting) {
        match found.iter_mut().find(|f| f.app == call.app) {
            Some(known) => {
                if known.title.is_none() {
                    known.title = call.title;
                }
            }
            None => found.push(call),
        }
    }

    // Desktop apps first: their mic session is the meeting itself.
    for exe in capturing {
        if let Some(app) = native_app(exe) {
            let title = windows_of(windows, exe).find_map(|w| (app.native_title)(&w.title));
            add(&mut found, DetectedMeeting::new(app, title).in_exe(exe));
        }
    }

    // Browsers use the mic for many things: only a meeting tab counts. The
    // window title is the active tab's.
    for exe in capturing.iter().filter(|e| BROWSERS.contains(&e.as_str())) {
        for w in windows_of(windows, exe) {
            let page = strip_browser_suffix(&w.title);
            for app in RULES {
                if let Some(title) = (app.web)(&page) {
                    add(&mut found, DetectedMeeting::new(app, title).in_exe(exe));
                    break;
                }
            }
        }
    }
    found
}

/// The call [`detect_all`] lists first.
pub fn detect(capturing: &[String], windows: &[WindowInfo], cfg: &MeetingDetectionConfig) -> Option<DetectedMeeting> {
    detect_all(capturing, windows, cfg).into_iter().next()
}

fn clean(title: &str) -> String {
    title.replace(['\u{200b}', '\u{200e}', '\u{200f}'], "").trim().to_string()
}

fn non_empty(s: &str) -> Option<String> {
    let s = s.trim().trim_matches(|c: char| c == '-' || c == '–' || c == '|' || c == ':').trim();
    (!s.is_empty()).then(|| s.to_string())
}

/// "Weekly sync - Google Chrome", "X and 2 more pages - Personal - Microsoft Edge",
/// "X — Mozilla Firefox" → the page title.
fn strip_browser_suffix(title: &str) -> String {
    let mut t = clean(title);
    const NAMES: &[&str] = &[
        "Google Chrome", "Microsoft Edge", "Mozilla Firefox", "Brave", "Opera", "Vivaldi", "Arc", "Chromium",
        "Firefox", "LibreWolf", "Zen Browser", "Floorp", "Safari",
    ];
    for name in NAMES {
        for sep in [" - ", " — ", " – "] {
            if let Some(stripped) = t.strip_suffix(&format!("{sep}{name}")) {
                t = stripped.to_string();
                // Edge adds the profile name before its own: "… - Personal - Microsoft Edge".
                if *name == "Microsoft Edge" {
                    if let Some(i) = t.rfind(" - ") {
                        t.truncate(i);
                    }
                }
            }
        }
    }
    if let Some(i) = t.find(" and ").filter(|&i| t[i..].contains(" more page")) {
        t.truncate(i);
    }
    t.trim().to_string()
}

/// Google Meet tab: "Meet - abc-defg-hij" (no title) or "Meet – Weekly sync".
/// `Some(None)`: a Meet call without a title; `None`: not a Meet tab.
fn google_meet_title(page: &str) -> Option<Option<String>> {
    let rest = page
        .strip_prefix("Meet - ")
        .or_else(|| page.strip_prefix("Meet – "))
        .or_else(|| page.strip_prefix("Meet — "));
    let rest = match rest {
        Some(r) => r,
        None if page.contains("Google Meet") => return Some(non_empty(&page.replace("Google Meet", ""))),
        None => return None,
    };
    let is_code = {
        let parts: Vec<&str> = rest.split('-').collect();
        parts.len() == 3
            && [3, 4, 3].iter().zip(&parts).all(|(n, p)| p.len() == *n && p.chars().all(|c| c.is_ascii_lowercase()))
    };
    Some(if is_code { None } else { non_empty(rest) })
}

/// Zoom shows "Zoom Meeting" (sometimes with the meeting ID); a topic, when a
/// client version puts one in the title, is whatever remains.
fn zoom_title(title: &str) -> Option<String> {
    let t = clean(title);
    if !(t.contains("Zoom Meeting") || t.contains("Zoom Webinar")) {
        return None;
    }
    let mut t = t;
    if let Some(i) = t.find("Meeting ID") {
        t.truncate(i);
    }
    non_empty(&t.replace("Zoom Meeting", "").replace("Zoom Webinar", "").replace("Zoom", ""))
}

/// "Weekly sync | Microsoft Teams" → "Weekly sync"; the main window's pages
/// ("Chat | Ann | Microsoft Teams", "Calendar | Microsoft Teams") are not meetings.
fn teams_title(title: &str) -> Option<String> {
    const PAGES: &[&str] = &[
        "Chat", "Activity", "Calendar", "Teams", "Calls", "Files", "Apps", "Communities", "OneDrive", "Copilot",
        "Search", "Microsoft Teams", "Teams and channels", "Assignments", "Settings",
    ];
    let t = clean(title);
    let first = t.split(" | ").next().unwrap_or("").trim();
    if !t.contains("Microsoft Teams") || PAGES.contains(&first) {
        return None;
    }
    non_empty(first)
}

fn webex_title(title: &str) -> Option<String> {
    let t = clean(title);
    let rest = t.replace("Cisco Webex Meetings", "").replace("Webex Meetings", "").replace("Webex", "");
    non_empty(&rest)
}

// ---- Per-app rules: the `native_title` and `web` columns of [`RULES`] ----

/// Apps whose own windows show no call title.
fn no_title(_: &str) -> Option<String> {
    None
}

/// `title` without the app's names ("Standup | Whereby" → "Standup").
fn without(title: &str, names: &[&str]) -> Option<String> {
    let mut t = title.to_string();
    for name in names {
        t = t.replace(name, "");
    }
    non_empty(&t)
}

/// "(3) WhatsApp" → "WhatsApp": a count of unread messages in front of the page title.
fn strip_unread(title: &str) -> &str {
    let Some(rest) = title.strip_prefix('(') else { return title };
    match rest.split_once(')') {
        Some((count, tail)) if !count.is_empty() && count.chars().all(|c| c.is_ascii_digit() || c == '+') => tail.trim_start(),
        _ => title,
    }
}

/// Whether a page title is the app's: "Element", "Element | Room", "Room | Element",
/// "Discord | #general | Server". A word inside a longer title is not.
fn branded(page: &str, brand: &str) -> bool {
    let t = strip_unread(page);
    t == brand
        || t.starts_with(&format!("{brand} | "))
        || t.starts_with(&format!("{brand} - "))
        || t.ends_with(&format!(" | {brand}"))
        || t.ends_with(&format!(" - {brand}"))
        || t.contains(&format!(" | {brand} | "))
}

fn web_zoom(page: &str) -> Option<Option<String>> {
    (page.contains("Zoom Meeting") || page.contains("Zoom Webinar")).then(|| zoom_title(page))
}

/// Teams in a browser (teams.microsoft.com, teams.live.com): both title their tab "… | Microsoft Teams".
fn web_teams(page: &str) -> Option<Option<String>> {
    page.contains("Microsoft Teams").then(|| teams_title(page))
}

fn web_webex(page: &str) -> Option<Option<String>> {
    page.contains("Webex").then(|| webex_title(page))
}

fn web_goto(page: &str) -> Option<Option<String>> {
    const NAMES: &[&str] = &["GoTo Meeting", "GoToMeeting", "GoTo Webinar", "GoToWebinar"];
    NAMES.iter().any(|n| page.contains(n)).then(|| without(page, NAMES))
}

fn web_ringcentral(page: &str) -> Option<Option<String>> {
    page.contains("RingCentral")
        .then(|| without(page, &["RingCentral Video", "RingCentral Meetings", "RingCentral"]))
}

fn web_whereby(page: &str) -> Option<Option<String>> {
    page.contains("Whereby").then(|| without(page, &["Whereby"]))
}

/// Jitsi in a browser, self-hosted too: its tab titles carry "Jitsi" ("Room | Jitsi Meet")
/// unless the host renamed the app, which no window title can reveal.
fn web_jitsi(page: &str) -> Option<Option<String>> {
    page.to_lowercase().contains("jitsi").then(|| {
        let room = page.split(" | ").next().unwrap_or("").trim();
        if room.to_lowercase().contains("jitsi") { None } else { non_empty(room) }
    })
}

fn web_gather(page: &str) -> Option<Option<String>> {
    (branded(page, "Gather") || page.contains("Gather Town")).then_some(None)
}

fn web_element(page: &str) -> Option<Option<String>> {
    branded(page, "Element").then_some(None)
}

/// A Slack huddle in a browser: its page or pop-out says "huddle".
fn web_slack_huddle(page: &str) -> Option<Option<String>> {
    let lower = page.to_lowercase();
    let huddle = lower.contains("huddle") && lower.contains("slack");
    let popout = ["huddle with", "huddle in", "huddle:"].iter().any(|p| lower.starts_with(p));
    (huddle || popout).then_some(None)
}

fn web_discord(page: &str) -> Option<Option<String>> {
    branded(page, "Discord").then_some(None)
}

fn web_whatsapp(page: &str) -> Option<Option<String>> {
    branded(page, "WhatsApp").then_some(None)
}

/// What to do after a detection tick.
#[derive(Debug, Clone, PartialEq)]
pub enum TrackerEvent {
    /// A meeting started (held for `CONFIRM_FOR`) and NexQ isn't recording: offer to start.
    Prompt(DetectedMeeting),
    /// The call ended (no mic session for `END_GRACE`).
    Ended,
    /// NexQ started a meeting: the offer is moot.
    Hide,
}

/// The mic session must last this long before prompting (no flash on short checks).
pub const CONFIRM_FOR: Duration = Duration::from_secs(3);
/// A call counts as ended after its mic session has been gone this long
/// (rejoins and device switches drop it briefly).
pub const END_GRACE: Duration = Duration::from_secs(10);

/// Turns detection samples into prompt / end events: one prompt per call.
#[derive(Debug, Default)]
pub struct Tracker {
    pending: Option<(String, Instant)>,
    active: Option<DetectedMeeting>,
    gone_since: Option<Instant>,
    prompt_open: bool,
    /// The next call is offered even though NexQ is still busy ending a meeting.
    reoffer: bool,
}

impl Tracker {
    pub fn current(&self) -> Option<&DetectedMeeting> {
        self.active.as_ref()
    }

    /// The prompt was dismissed or acted on.
    pub fn prompt_closed(&mut self) {
        self.prompt_open = false;
    }

    /// Forget the call being followed, so the one on the line now is offered
    /// afresh (its app's policy applies) once NexQ is free: a different call
    /// took over from the one a meeting was linked to.
    pub fn reoffer(&mut self) {
        self.active = None;
        self.pending = None;
        self.gone_since = None;
        self.prompt_open = false;
        self.reoffer = true;
    }

    pub fn tick(&mut self, now: Instant, seen: Option<DetectedMeeting>, meeting_active: bool) -> Vec<TrackerEvent> {
        let mut events = Vec::new();
        if meeting_active && self.prompt_open {
            self.prompt_open = false;
            events.push(TrackerEvent::Hide);
        }
        match (seen, &mut self.active) {
            (Some(seen), Some(active)) if seen.app == active.app => {
                self.gone_since = None;
                // A title can show up after the meeting window opens.
                if active.title.is_none() && seen.title.is_some() {
                    active.title = seen.title;
                }
            }
            (seen, Some(_)) => {
                let gone = *self.gone_since.get_or_insert(now);
                if now.duration_since(gone) >= END_GRACE {
                    self.active = None;
                    self.gone_since = None;
                    self.pending = None;
                    if self.prompt_open {
                        self.prompt_open = false;
                    }
                    events.push(TrackerEvent::Ended);
                    if let Some(seen) = seen {
                        self.pending = Some((seen.app, now));
                    }
                }
            }
            (Some(seen), None) => match &self.pending {
                Some((app, since)) if *app == seen.app => {
                    if now.duration_since(*since) >= CONFIRM_FOR {
                        // A call that must be offered waits for NexQ to be free.
                        if !(meeting_active && self.reoffer) {
                            self.pending = None;
                            self.active = Some(seen.clone());
                            if !meeting_active {
                                self.reoffer = false;
                                self.prompt_open = true;
                                events.push(TrackerEvent::Prompt(seen));
                            }
                        }
                    }
                }
                _ => self.pending = Some((seen.app, now)),
            },
            (None, None) => {
                self.pending = None;
                self.reoffer = false;
            }
        }
        events
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cfg() -> MeetingDetectionConfig {
        MeetingDetectionConfig { enabled: true, ..Default::default() }
    }

    fn win(exe: &str, title: &str) -> WindowInfo {
        WindowInfo { exe: exe.into(), title: title.into(), class: String::new() }
    }

    fn caps(exes: &[&str]) -> Vec<String> {
        exes.iter().map(|s| s.to_string()).collect()
    }

    fn rule(id: &str) -> CallApp {
        RULES.iter().find(|r| r.id == id).unwrap()
    }

    /// (app id, title) of what a browser tab or a desktop app's process reports.
    fn seen_in_browser(exe: &str, title: &str) -> Option<(String, Option<String>)> {
        detect(&caps(&[exe]), &[win(exe, title)], &cfg()).map(|d| (d.app, d.title))
    }

    fn seen_native(exe: &str, windows: &[WindowInfo]) -> Option<(String, Option<String>)> {
        detect(&caps(&[exe]), windows, &cfg()).map(|d| (d.app, d.title))
    }

    fn found(id: &str, title: Option<&str>) -> Option<(String, Option<String>)> {
        Some((id.to_string(), title.map(String::from)))
    }

    #[test]
    fn the_executable_that_holds_the_call_is_carried_with_it() {
        let edge = detect(&caps(&["chrome.exe", "msedge.exe"]), &[win("chrome.exe", "Inbox - Google Chrome"), win("msedge.exe", "Meet - abc-defg-hij - Personal - Microsoft Edge")], &cfg()).unwrap();
        assert_eq!((edge.app.as_str(), edge.exe.as_deref()), ("google_meet", Some("msedge.exe")));
        let zoom = detect(&caps(&["zoom.exe"]), &[], &cfg()).unwrap();
        assert_eq!(zoom.exe.as_deref(), Some("zoom.exe"));
    }

    #[test]
    fn linux_and_macos_names_are_recognized_too() {
        // Linux: the executable's file name; Firefox's stream is named after its tab.
        assert_eq!(seen_native("zoom", &[]), found("zoom", None));
        assert_eq!(seen_native("teams-for-linux", &[]), found("teams", None));
        assert_eq!(seen_native("discord", &[]), found("discord", None));
        assert_eq!(seen_in_browser("firefox", "Meet - abc-defg-hij"), found("google_meet", None));
        assert_eq!(seen_in_browser("chrome", "Weekly sync | Microsoft Teams - Google Chrome"), found("teams", Some("Weekly sync")));
        assert_eq!(seen_in_browser("chromium", "Meet – Q4 planning - Chromium"), found("google_meet", Some("Q4 planning")));
        // macOS: the app bundle's name; window titles carry no browser name.
        assert_eq!(seen_native("zoom.us", &[win("zoom.us", "Zoom Meeting")]), found("zoom", None));
        assert_eq!(seen_native("msteams", &[]), found("teams", None));
        assert_eq!(seen_in_browser("google chrome", "Meet - abc-defg-hij"), found("google_meet", None));
        assert_eq!(seen_in_browser("safari", "Standup | Whereby"), found("whereby", Some("Standup")));
        assert!(may_be_call(&caps(&["safari"])) && may_be_call(&caps(&["zoom.us"])));
        assert!(!may_be_call(&caps(&["pw-cat", "obs"])));
    }

    #[test]
    fn zoom_on_the_mic_is_a_meeting_with_its_title_when_shown() {
        let d = detect(&caps(&["zoom.exe"]), &[win("zoom.exe", "Zoom Workplace"), win("zoom.exe", "Zoom Meeting")], &cfg()).unwrap();
        assert_eq!((d.app.as_str(), d.app_name.as_str(), d.title.as_deref()), ("zoom", "Zoom", None));
        let d = detect(&caps(&["zoom.exe"]), &[win("zoom.exe", "Zoom Meeting - Design review")], &cfg()).unwrap();
        assert_eq!(d.title.as_deref(), Some("Design review"));
        assert_eq!(zoom_title("Zoom Meeting ID: 812 345 6789"), None);
    }

    #[test]
    fn teams_meeting_window_gives_the_title_and_pages_do_not() {
        let windows = [win("ms-teams.exe", "Chat | Ann Lee | Microsoft Teams"), win("ms-teams.exe", "Weekly sync | Microsoft Teams")];
        let d = detect(&caps(&["ms-teams.exe"]), &windows, &cfg()).unwrap();
        assert_eq!((d.app.as_str(), d.title.as_deref()), ("teams", Some("Weekly sync")));
        assert_eq!(teams_title("Calendar | Microsoft Teams"), None);
    }

    #[test]
    fn browsers_count_only_with_a_meeting_tab() {
        let meet = detect(&caps(&["chrome.exe"]), &[win("chrome.exe", "Meet – Q4 planning - Google Chrome")], &cfg()).unwrap();
        assert_eq!((meet.app.as_str(), meet.title.as_deref()), ("google_meet", Some("Q4 planning")));
        let code = detect(&caps(&["msedge.exe"]), &[win("msedge.exe", "Meet - abc-defg-hij and 2 more pages - Personal - Microsoft\u{200b} Edge")], &cfg()).unwrap();
        assert_eq!((code.app.as_str(), code.title), ("google_meet", None));
        assert_eq!(detect(&caps(&["chrome.exe"]), &[win("chrome.exe", "Quora - Google Chrome")], &cfg()), None);
    }

    // One test per call site: a window title or process name a real call has.

    #[test]
    fn zoom_in_a_browser() {
        assert_eq!(seen_in_browser("chrome.exe", "Zoom Meeting - Google Chrome"), found("zoom", None));
        assert_eq!(seen_in_browser("firefox.exe", "Zoom Webinar — Mozilla Firefox"), found("zoom", None));
    }

    #[test]
    fn teams_in_a_browser_on_work_and_personal_sites() {
        // teams.microsoft.com
        assert_eq!(
            seen_in_browser("msedge.exe", "Weekly sync | Microsoft Teams and 2 more pages - Work - Microsoft Edge"),
            found("teams", Some("Weekly sync"))
        );
        // teams.live.com
        assert_eq!(seen_in_browser("chrome.exe", "Microsoft Teams - Google Chrome"), found("teams", None));
    }

    #[test]
    fn webex_in_a_browser_and_on_the_desktop() {
        assert_eq!(seen_in_browser("firefox.exe", "Cisco Webex Meetings — Mozilla Firefox"), found("webex", None));
        assert_eq!(seen_in_browser("chrome.exe", "Webex - Design review - Google Chrome"), found("webex", Some("Design review")));
        assert_eq!(seen_native("webexmta.exe", &[]), found("webex", None));
    }

    #[test]
    fn goto_on_the_desktop_and_in_a_browser() {
        assert_eq!(seen_native("g2mcomm.exe", &[]), found("goto", None));
        assert_eq!(seen_native("goto.exe", &[]), found("goto", None));
        assert_eq!(seen_in_browser("chrome.exe", "GoTo Meeting - Google Chrome"), found("goto", None));
        assert_eq!(seen_in_browser("chrome.exe", "Sprint review - GoToMeeting - Google Chrome"), found("goto", Some("Sprint review")));
    }

    #[test]
    fn ringcentral_on_the_desktop_and_in_a_browser() {
        assert_eq!(seen_native("ringcentral.exe", &[]), found("ringcentral", None));
        assert_eq!(seen_in_browser("msedge.exe", "RingCentral Video - Microsoft Edge"), found("ringcentral", None));
        assert_eq!(seen_in_browser("chrome.exe", "Pipeline review | RingCentral Meetings - Google Chrome"), found("ringcentral", Some("Pipeline review")));
    }

    #[test]
    fn whereby_in_a_browser() {
        assert_eq!(seen_in_browser("chrome.exe", "Whereby - Google Chrome"), found("whereby", None));
        assert_eq!(seen_in_browser("chrome.exe", "Standup | Whereby - Google Chrome"), found("whereby", Some("Standup")));
    }

    #[test]
    fn jitsi_on_meet_jit_si_self_hosted_and_on_the_desktop() {
        assert_eq!(seen_in_browser("chrome.exe", "Daily standup | Jitsi Meet - Google Chrome"), found("jitsi", Some("Daily standup")));
        // A self-hosted server that kept "Jitsi" in its title, or shows it lowercase.
        assert_eq!(seen_in_browser("firefox.exe", "Planning | Acme Jitsi — Mozilla Firefox"), found("jitsi", Some("Planning")));
        assert_eq!(seen_in_browser("chrome.exe", "Jitsi Meet - Google Chrome"), found("jitsi", None));
        assert_eq!(seen_native("jitsi meet.exe", &[]), found("jitsi", None));
    }

    #[test]
    fn gather_in_a_browser_and_on_the_desktop_but_not_the_word() {
        assert_eq!(seen_in_browser("chrome.exe", "Gather - Google Chrome"), found("gather", None));
        assert_eq!(seen_in_browser("chrome.exe", "Office | Gather - Google Chrome"), found("gather", None));
        assert_eq!(seen_native("gather.exe", &[]), found("gather", None));
        assert_eq!(seen_in_browser("chrome.exe", "How to gather requirements - Google Chrome"), None);
    }

    #[test]
    fn element_in_a_browser_and_on_the_desktop() {
        assert_eq!(seen_in_browser("chrome.exe", "Element | Design room - Google Chrome"), found("element", None));
        assert_eq!(seen_in_browser("chrome.exe", "Element - Google Chrome"), found("element", None));
        assert_eq!(seen_native("element.exe", &[]), found("element", None));
        assert_eq!(seen_in_browser("chrome.exe", "Elements of style - Google Chrome"), None);
    }

    #[test]
    fn discord_in_a_browser_and_on_the_desktop() {
        assert_eq!(seen_in_browser("chrome.exe", "Discord | #general | Friends - Google Chrome"), found("discord", None));
        assert_eq!(seen_in_browser("msedge.exe", "(2) Discord | Voice - Work - Microsoft Edge"), found("discord", None));
        assert_eq!(seen_native("discord.exe", &[]), found("discord", None));
    }

    #[test]
    fn slack_huddles_on_the_desktop_and_in_a_browser() {
        assert_eq!(seen_native("slack.exe", &[win("slack.exe", "general - Acme - Slack")]), found("slack", None));
        assert_eq!(seen_in_browser("chrome.exe", "Huddle in #design - Acme Slack - Google Chrome"), found("slack", None));
        assert_eq!(seen_in_browser("chrome.exe", "Huddle with Ann Lee - Google Chrome"), found("slack", None));
        // A Slack tab without a huddle is nothing.
        assert_eq!(seen_in_browser("chrome.exe", "general - Acme - Slack - Google Chrome"), None);
    }

    #[test]
    fn whatsapp_web_and_the_desktop_app() {
        assert_eq!(seen_in_browser("chrome.exe", "WhatsApp - Google Chrome"), found("whatsapp", None));
        assert_eq!(seen_in_browser("chrome.exe", "(3) WhatsApp - Google Chrome"), found("whatsapp", None));
        assert_eq!(seen_native("whatsapp.exe", &[win("whatsapp.exe", "WhatsApp")]), found("whatsapp", None));
        assert_eq!(seen_native("whatsapp.root.exe", &[]), found("whatsapp", None));
    }

    #[test]
    fn chat_apps_never_report_a_title() {
        // The tab of a chat names a person or a private room.
        assert_eq!(seen_in_browser("chrome.exe", "Discord | #salary-talk | Friends - Google Chrome"), found("discord", None));
    }

    #[test]
    fn the_rules_have_unique_ids_and_executables() {
        let mut ids: Vec<&str> = RULES.iter().map(|r| r.id).collect();
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids.len(), RULES.len());
        let mut exes: Vec<&str> = RULES.iter().flat_map(|r| r.exes.iter().copied()).collect();
        let total = exes.len();
        exes.sort_unstable();
        exes.dedup();
        assert_eq!(exes.len(), total);
        // The app list the settings page shows (src/lib/meetingApps.ts).
        assert_eq!(
            RULES.iter().map(|r| r.id).collect::<Vec<_>>(),
            ["zoom", "teams", "google_meet", "webex", "goto", "ringcentral", "whereby", "jitsi", "gather", "element", "slack", "discord", "whatsapp"]
        );
    }

    #[test]
    fn check_interval_defaults_to_3s_and_stays_in_range() {
        assert_eq!(MeetingDetectionConfig::default().check_interval(), Duration::from_secs(3));
        let at = |s| MeetingDetectionConfig { check_interval_secs: s, ..Default::default() }.check_interval();
        assert_eq!(at(0), Duration::from_secs(1));
        assert_eq!(at(1), Duration::from_secs(1));
        assert_eq!(at(600), Duration::from_secs(60));
        // Older saved settings without the field get the default.
        let old: MeetingDetectionConfig = serde_json::from_str(r#"{"enabled":true}"#).unwrap();
        assert_eq!(old.check_interval(), Duration::from_secs(3));
    }

    #[test]
    fn detection_off_and_unknown_processes_are_ignored() {
        assert_eq!(detect(&caps(&["zoom.exe"]), &[], &MeetingDetectionConfig::default()), None);
        assert_eq!(detect(&caps(&["obs64.exe"]), &[], &cfg()), None);
    }

    // ---- Per-app policy ----

    /// What v3.1.0 saved: one boolean per app, none of the new keys.
    const V3_1_0_CONFIG: &str = r#"{"enabled":true,"zoom":true,"teams":false,"google_meet":true,"webex":true,
        "slack":true,"discord":false,"auto_dismiss_secs":30,"default_scenario":"interview","check_interval_secs":5}"#;

    #[test]
    fn a_v3_1_0_config_keeps_its_choices_as_ask_and_dont_ask() {
        let c: MeetingDetectionConfig = serde_json::from_str(V3_1_0_CONFIG).unwrap();
        assert!(c.enabled);
        assert_eq!(c.policy_for_id("zoom"), AppPolicy::Ask);
        assert_eq!(c.policy_for_id("teams"), AppPolicy::Off); // was switched off
        assert_eq!(c.policy_for_id("slack"), AppPolicy::Ask); // was switched on
        assert_eq!(c.policy_for_id("discord"), AppPolicy::Off);
        // Settings that did not change.
        assert_eq!((c.auto_dismiss_secs, c.default_scenario.as_str(), c.check_interval_secs), (30, "interview", 5));
        // New in this version: auto-end on, new apps by their kind.
        assert!(c.end_when_call_ends);
        assert_eq!(c.policy_for_id("goto"), AppPolicy::Ask);
        assert_eq!(c.policy_for_id("whatsapp"), AppPolicy::Off);
        // Saved again, only the new shape is written.
        let json = serde_json::to_value(&c).unwrap();
        assert!(json.get("zoom").is_none());
        assert_eq!(json["app_policies"]["slack"], "ask");
    }

    #[test]
    fn defaults_are_ask_for_meeting_apps_and_dont_ask_for_chat_apps() {
        let c = MeetingDetectionConfig::default();
        for id in ["zoom", "teams", "google_meet", "webex", "goto", "ringcentral", "whereby", "jitsi"] {
            assert_eq!(c.policy_for_id(id), AppPolicy::Ask, "{id}");
        }
        for id in ["slack", "discord", "whatsapp", "element", "gather"] {
            assert_eq!(c.policy_for_id(id), AppPolicy::Off, "{id}");
        }
        assert_eq!(c.policy_for_id("some_future_app"), AppPolicy::Off);
    }

    #[test]
    fn the_new_shape_wins_over_an_old_boolean_and_bad_values_are_ignored() {
        let c: MeetingDetectionConfig = serde_json::from_str(
            r#"{"enabled":true,"zoom":false,"app_policies":{"zoom":"auto","teams":"nonsense","slack":7,"webex":"off"},"end_when_call_ends":false}"#,
        )
        .unwrap();
        assert_eq!(c.policy_for_id("zoom"), AppPolicy::Auto);
        assert_eq!(c.policy_for_id("teams"), AppPolicy::Ask); // unreadable: the default
        assert_eq!(c.policy_for_id("slack"), AppPolicy::Off);
        assert_eq!(c.policy_for_id("webex"), AppPolicy::Off);
        assert!(!c.end_when_call_ends);
    }

    #[test]
    fn a_config_with_no_keys_is_the_default() {
        let c: MeetingDetectionConfig = serde_json::from_str("{}").unwrap();
        assert_eq!(c, MeetingDetectionConfig::default());
        let round: MeetingDetectionConfig = serde_json::from_value(serde_json::to_value(&c).unwrap()).unwrap();
        assert_eq!(round, c);
        assert_eq!(c.policy_of(rule("zoom")), AppPolicy::Ask);
    }

    fn zoom() -> Option<DetectedMeeting> {
        Some(DetectedMeeting::new(rule("zoom"), None))
    }

    #[test]
    fn prompts_once_after_the_call_holds_then_ends_after_grace() {
        let t0 = Instant::now();
        let s = |n: u64| t0 + Duration::from_secs(n);
        let mut tr = Tracker::default();
        assert!(tr.tick(s(0), zoom(), false).is_empty());
        assert!(tr.tick(s(2), zoom(), false).is_empty());
        assert_eq!(tr.tick(s(3), zoom(), false), vec![TrackerEvent::Prompt(zoom().unwrap())]);
        assert!(tr.tick(s(5), zoom(), false).is_empty()); // once per call
        assert!(tr.tick(s(6), None, false).is_empty()); // brief drop
        assert!(tr.tick(s(8), zoom(), false).is_empty());
        assert!(tr.tick(s(9), None, false).is_empty());
        assert_eq!(tr.tick(s(19), None, false), vec![TrackerEvent::Ended]);
        assert!(tr.current().is_none());
    }

    #[test]
    fn no_prompt_while_nexq_records_and_a_new_meeting_hides_it() {
        let t0 = Instant::now();
        let s = |n: u64| t0 + Duration::from_secs(n);
        let mut tr = Tracker::default();
        tr.tick(s(0), zoom(), true);
        assert!(tr.tick(s(4), zoom(), true).is_empty());

        let mut tr = Tracker::default();
        tr.tick(s(0), zoom(), false);
        assert!(matches!(tr.tick(s(4), zoom(), false)[..], [TrackerEvent::Prompt(_)]));
        assert_eq!(tr.tick(s(5), zoom(), true), vec![TrackerEvent::Hide]);
    }

    #[test]
    fn a_reoffered_call_is_prompted_as_soon_as_nexq_is_free() {
        let t0 = Instant::now();
        let s = |n: u64| t0 + Duration::from_secs(n);
        let mut tr = Tracker::default();
        tr.tick(s(0), zoom(), false);
        tr.tick(s(3), zoom(), false); // prompted, then the user started
        tr.reoffer();
        // The call holds for a while, but the old meeting is still being ended.
        assert!(tr.tick(s(10), zoom(), true).is_empty());
        assert!(tr.tick(s(14), zoom(), true).is_empty());
        assert!(tr.tick(s(15), zoom(), true).is_empty());
        // NexQ is free: offered at once, it has held long enough.
        assert_eq!(tr.tick(s(16), zoom(), false), vec![TrackerEvent::Prompt(zoom().unwrap())]);
    }

    #[test]
    fn a_title_that_appears_later_is_kept() {
        let t0 = Instant::now();
        let mut tr = Tracker::default();
        tr.tick(t0, zoom(), false);
        tr.tick(t0 + CONFIRM_FOR, zoom(), false);
        let titled = Some(DetectedMeeting::new(rule("zoom"), Some("Standup".into())));
        tr.tick(t0 + CONFIRM_FOR + Duration::from_secs(1), titled, false);
        assert_eq!(tr.current().unwrap().title.as_deref(), Some("Standup"));
    }
}
