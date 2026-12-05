//! "Them" from one app instead of everything the PC plays.
//!
//! Three sources: all system audio (the default, and the only one before this
//! existed), the call app NexQ detects ("Call app (auto)"), or an app the user
//! picks by executable name. Per-app capture is Windows' process loopback
//! (build 20348+, Windows 11); `process_loopback.rs` is the backend. This file
//! is everything that needs no hardware: what a source means for the processes
//! running right now, the clock that fills the silence a quiet app doesn't
//! send, the format conversion, and when to tell the user an app went quiet.
//! Pure functions and small state machines, so each rule has a test.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering};

use super::resampler::StreamResampler;
use super::AudioSource;
use crate::user_error::UserError;

/// First Windows build whose process loopback captures a process tree.
pub const MIN_PROCESS_LOOPBACK_BUILD: u32 = 20348;

/// Which audio "Them" listens to. Saved by the frontend (`themAudioSource`);
/// a config without it, or with something unknown, is `All`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum ThemAudioSource {
    /// Everything the chosen output plays.
    #[default]
    All,
    /// The call app the meeting detector sees (or a known call app that is playing).
    CallAppAuto,
    /// One app, by executable file name (never a process id: it changes with
    /// every start). `name` is only what the picker showed.
    App {
        exe: String,
        #[serde(default)]
        name: Option<String>,
    },
}

impl ThemAudioSource {
    /// `App` with its executable normalized (lowercase file name).
    pub fn app(exe: &str, name: Option<String>) -> Self {
        ThemAudioSource::App { exe: normalize_exe(exe), name }
    }

    pub fn is_per_app(&self) -> bool {
        !matches!(self, ThemAudioSource::All)
    }

    pub fn mode(&self) -> &'static str {
        match self {
            ThemAudioSource::All => "all",
            ThemAudioSource::CallAppAuto => "call_app_auto",
            ThemAudioSource::App { .. } => "app",
        }
    }
}

/// A saved source that doesn't parse (a newer or hand-edited config) is
/// `All`, not an error that blocks starting a meeting.
pub fn parse_source(json: &str) -> ThemAudioSource {
    serde_json::from_str(json).unwrap_or_default()
}

pub fn normalize_exe(exe: &str) -> String {
    exe.rsplit(['\\', '/']).next().unwrap_or(exe).trim().to_lowercase()
}

/// Whether this PC can capture one app, and if not, why (shown next to the
/// disabled options).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PerAppSupport {
    pub supported: bool,
    /// The English text of why not.
    pub reason: Option<String>,
    /// The code of `reason` in `backend.json`, so the window shows it in its own language.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason_code: Option<String>,
}

impl PerAppSupport {
    fn unsupported(code: &str) -> Self {
        let reason = UserError::new(code);
        Self { supported: false, reason: Some(reason.message), reason_code: Some(reason.code) }
    }
}

pub fn support_for_build(build: Option<u32>) -> PerAppSupport {
    match build {
        Some(b) if b >= MIN_PROCESS_LOOPBACK_BUILD => PerAppSupport { supported: true, reason: None, reason_code: None },
        _ => PerAppSupport::unsupported("audio.perAppNeedsWindows11"),
    }
}

/// Support on this machine.
pub fn support() -> PerAppSupport {
    #[cfg(target_os = "windows")]
    {
        support_for_build(super::process_loopback::windows_build())
    }
    #[cfg(target_os = "macos")]
    {
        PerAppSupport::unsupported("audio.perAppNotOnMac")
    }
    #[cfg(target_os = "linux")]
    {
        PerAppSupport::unsupported("audio.perAppNotOnLinux")
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        PerAppSupport::unsupported("audio.perAppNeedsWindows11")
    }
}

// ── What is running ─────────────────────────────────────────────────────────

/// One running process.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProcInfo {
    pub pid: u32,
    pub ppid: u32,
    /// Lowercase executable file name ("zoom.exe").
    pub exe: String,
}

/// Desktop call apps: executable, name shown. Straight from the meeting detector's
/// rules, so an app the detector recognizes is also one that can be captured.
fn call_apps() -> impl Iterator<Item = (&'static str, &'static str)> {
    crate::meeting_detect::rules::RULES.iter().flat_map(|rule| rule.exes.iter().map(move |exe| (*exe, rule.name)))
}

const BROWSER_APPS: &[(&str, &str)] = &[
    ("chrome.exe", "Google Chrome"),
    ("msedge.exe", "Microsoft Edge"),
    ("firefox.exe", "Firefox"),
    ("brave.exe", "Brave"),
    ("opera.exe", "Opera"),
    ("vivaldi.exe", "Vivaldi"),
    ("arc.exe", "Arc"),
];

pub fn is_browser(exe: &str) -> bool {
    BROWSER_APPS.iter().any(|(e, _)| *e == exe)
}

pub fn is_known_call_app(exe: &str) -> bool {
    call_apps().any(|(e, _)| e == exe)
}

/// The name to show for an executable: a known app's own name, else the file
/// name without ".exe", first letter capitalized.
pub fn display_name(exe: &str) -> String {
    let exe = normalize_exe(exe);
    if let Some((_, name)) = call_apps().chain(BROWSER_APPS.iter().copied()).find(|(e, _)| *e == exe) {
        return name.to_string();
    }
    let stem = exe.strip_suffix(".exe").unwrap_or(&exe);
    let mut chars = stem.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
        None => String::new(),
    }
}

/// Executables a detected call can be running in: the desktop app first, then
/// the browsers (a web call). `app_id` is `CallApp::id` of the detected meeting.
fn call_candidates(app_id: &str) -> Vec<&'static str> {
    // A web-only call (Google Meet, Whereby) has no desktop app: no executables.
    let native: &[&str] = crate::meeting_detect::rules::RULES.iter().find(|r| r.id == app_id).map(|r| r.exes).unwrap_or(&[]);
    native.iter().copied().chain(BROWSER_APPS.iter().map(|(e, _)| *e)).collect()
}

/// The call the meeting detector sees.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CallHint {
    pub app_id: String,
    pub app_name: String,
    /// The executable the detector saw the call in (the browser of a web call).
    pub exe: Option<String>,
}

/// The executables to try for a detected call, best first: the desktop app, then the browser
/// the detector matched, then the browsers whose process tree plays audio, then the rest in
/// the fixed order. The audio look happens only when more than one browser is running.
fn ordered_candidates(call: &CallHint, procs: &[ProcInfo], active_pids: &dyn Fn() -> Vec<u32>, own_pid: u32) -> Vec<&'static str> {
    let all = call_candidates(&call.app_id);
    let (browsers, mut ordered): (Vec<&'static str>, Vec<&'static str>) = all.into_iter().partition(|e| is_browser(e));
    let matched = call.exe.as_deref().map(normalize_exe);
    let running = |exe: &str| pick_root(exe, procs, &|| Vec::new(), own_pid).is_some();
    let mut rest: Vec<&'static str> = browsers;
    if let Some(m) = &matched {
        if let Some(i) = rest.iter().position(|e| *e == m.as_str()) {
            ordered.push(rest.remove(i));
        }
    }
    let running_browsers: Vec<&'static str> = rest.iter().copied().filter(|e| running(e)).collect();
    if running_browsers.len() > 1 {
        let active = active_pids();
        let own = own_tree(procs, own_pid);
        let plays = |exe: &str| {
            procs.iter().any(|p| p.exe == exe && !own.contains(&p.pid) && active.contains(&p.pid))
        };
        let (playing, quiet): (Vec<&'static str>, Vec<&'static str>) = rest.into_iter().partition(|e| plays(e));
        ordered.extend(playing);
        ordered.extend(quiet);
    } else {
        ordered.extend(rest);
    }
    ordered
}

/// Every process below `root` (not `root` itself).
fn descendants(procs: &[ProcInfo], root: u32) -> HashSet<u32> {
    let mut found = HashSet::new();
    let mut frontier = vec![root];
    while let Some(parent) = frontier.pop() {
        for p in procs.iter().filter(|p| p.ppid == parent && p.pid != parent) {
            if found.insert(p.pid) {
                frontier.push(p.pid);
            }
        }
    }
    found
}

/// NexQ's own processes (it and its WebView2 children): never offered, never captured.
pub fn own_tree(procs: &[ProcInfo], own_pid: u32) -> HashSet<u32> {
    let mut tree = descendants(procs, own_pid);
    tree.insert(own_pid);
    tree
}

/// The process to capture for `exe`: the root of its process tree (a browser
/// has one root and many children; capturing the root with its tree takes
/// every tab). With several roots (two browser profiles), the one whose tree
/// is playing audio, else the lowest pid.
pub fn pick_root(exe: &str, procs: &[ProcInfo], active_pids: &dyn Fn() -> Vec<u32>, own_pid: u32) -> Option<u32> {
    let own = own_tree(procs, own_pid);
    let same: Vec<&ProcInfo> = procs.iter().filter(|p| p.exe == exe && !own.contains(&p.pid)).collect();
    let same_pids: HashSet<u32> = same.iter().map(|p| p.pid).collect();
    let mut roots: Vec<u32> = same.iter().filter(|p| !same_pids.contains(&p.ppid)).map(|p| p.pid).collect();
    if roots.is_empty() {
        roots = same.iter().map(|p| p.pid).collect(); // a cycle through reused pids: any will do
    }
    roots.sort_unstable();
    if roots.len() > 1 {
        let active = active_pids();
        for root in &roots {
            let tree = descendants(procs, *root);
            if active.iter().any(|pid| pid == root || tree.contains(pid)) {
                return Some(*root);
            }
        }
    }
    roots.first().copied()
}

/// What a source means right now.
#[derive(Debug, Clone, PartialEq)]
pub enum Resolution {
    /// Capture everything. `note` says why when a per-app mode fell back
    /// (no call to follow); the label shows it, it is never silent.
    All { note: Option<UserError> },
    /// Capture this process and its tree.
    Attach { pid: u32, exe: String, name: String },
    /// The chosen app isn't running: nothing is captured (silence by the
    /// clock), and the user is told.
    Waiting { exe: String, name: String },
}

/// Resolve `source` against the processes running now.
/// `active_pids`: processes playing audio (looked at only when needed).
pub fn resolve(
    source: &ThemAudioSource,
    procs: &[ProcInfo],
    active_pids: &dyn Fn() -> Vec<u32>,
    call: Option<&CallHint>,
    own_pid: u32,
) -> Resolution {
    match source {
        ThemAudioSource::All => Resolution::All { note: None },
        ThemAudioSource::App { exe, name } => {
            let exe = normalize_exe(exe);
            let shown = name.clone().filter(|n| !n.trim().is_empty()).unwrap_or_else(|| display_name(&exe));
            match pick_root(&exe, procs, active_pids, own_pid) {
                Some(pid) => Resolution::Attach { pid, exe, name: shown },
                None => Resolution::Waiting { exe, name: shown },
            }
        }
        ThemAudioSource::CallAppAuto => {
            if let Some(call) = call {
                for exe in ordered_candidates(call, procs, active_pids, own_pid) {
                    if let Some(pid) = pick_root(exe, procs, active_pids, own_pid) {
                        // The call's own name for a web call ("Google Meet"), not the browser's.
                        return Resolution::Attach { pid, exe: exe.to_string(), name: call.app_name.clone() };
                    }
                }
                return Resolution::All {
                    note: Some(UserError::new("audio.themNoteAppNotRunning").with("app", call.app_name.as_str())),
                };
            }
            // No detected call (detection off, or none yet): a desktop call app
            // that is playing audio is the call.
            let active = active_pids();
            for (exe, name) in call_apps() {
                if let Some(pid) = pick_root(exe, procs, active_pids, own_pid) {
                    // Its audio can come from a helper process of the app.
                    let tree = descendants(procs, pid);
                    if active.iter().any(|a| *a == pid || tree.contains(a)) {
                        return Resolution::Attach { pid, exe: exe.to_string(), name: name.to_string() };
                    }
                }
            }
            Resolution::All { note: Some(UserError::new("audio.themNoteNoCall")) }
        }
    }
}

/// What the capture thread does about a fresh resolution.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Plan {
    /// Already capturing that process.
    Keep,
    /// Capture this process (a first attach, or the app restarted under a new pid).
    Attach(u32),
    /// Capture nothing from an app (it isn't running).
    Detach,
    /// Hand "Them" to the full loopback.
    UseAll,
}

pub fn plan(current: Option<u32>, resolution: &Resolution) -> Plan {
    match resolution {
        Resolution::All { .. } => Plan::UseAll,
        Resolution::Waiting { .. } => Plan::Detach,
        Resolution::Attach { pid, .. } if current == Some(*pid) => Plan::Keep,
        Resolution::Attach { pid, .. } => Plan::Attach(*pid),
    }
}

// ── The apps the pickers list ───────────────────────────────────────────────

/// A row of the app picker (sent to the frontend as `AudioApp`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct AudioApp {
    pub exe: String,
    pub name: String,
    /// A known call app (Zoom, Teams, Webex, Slack, Discord).
    pub call_app: bool,
    /// Playing audio right now.
    pub playing: bool,
    /// A PNG data URI of the executable's icon, when it could be read.
    pub icon: Option<String>,
}

/// One process's audio session: whether it is making sound right now.
/// Windows keeps an idle session for every app that has opened an audio stream
/// and is still running (a browser tab in a call, a paused player).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SessionPid {
    pub pid: u32,
    pub active: bool,
}

/// Every app worth offering, one row per executable, NexQ left out: running call apps, running
/// browsers (a web call such as Google Meet has no app of its own, so its browser is the app),
/// and any other app with an audio session, playing or idle. Call apps first, then the ones
/// playing, then by name.
pub fn list_apps(procs: &[ProcInfo], sessions: &[SessionPid], own_pid: u32) -> Vec<AudioApp> {
    let own = own_tree(procs, own_pid);
    let mut apps: Vec<AudioApp> = Vec::new();
    let mut add = |exe: &str, playing: bool| {
        if exe.is_empty() || exe == "nexq.exe" {
            return;
        }
        match apps.iter_mut().find(|a| a.exe == exe) {
            Some(existing) => existing.playing |= playing,
            None => apps.push(AudioApp {
                exe: exe.to_string(),
                name: display_name(exe),
                call_app: is_known_call_app(exe),
                playing,
                icon: None,
            }),
        }
    };
    for p in procs.iter().filter(|p| !own.contains(&p.pid)) {
        let playing = sessions.iter().any(|s| s.pid == p.pid && s.active);
        let has_session = sessions.iter().any(|s| s.pid == p.pid);
        if is_known_call_app(&p.exe) || is_browser(&p.exe) || has_session {
            add(&p.exe, playing);
        }
    }
    apps.sort_by(|a, b| {
        b.call_app
            .cmp(&a.call_app)
            .then(b.playing.cmp(&a.playing))
            .then(a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    apps
}

/// The live level of one app (event `app_levels`, an array of these).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AppPeak {
    pub exe: String,
    pub level: f32,
}

/// The loudest level per executable, from one reading of every audio session's meter
/// (`pid`, peak 0 to 1). An app has several sessions and processes; the meter shows the
/// loudest, and NexQ itself is left out.
pub fn app_peaks(readings: &[(u32, f32)], procs: &[ProcInfo], own_pid: u32) -> Vec<AppPeak> {
    let own = own_tree(procs, own_pid);
    let mut out: Vec<AppPeak> = Vec::new();
    for (pid, level) in readings {
        if own.contains(pid) {
            continue;
        }
        let Some(exe) = procs.iter().find(|p| p.pid == *pid).map(|p| p.exe.as_str()) else { continue };
        let level = if level.is_finite() { level.clamp(0.0, 1.0) } else { 0.0 };
        match out.iter_mut().find(|a| a.exe == exe) {
            Some(existing) => existing.level = existing.level.max(level),
            None => out.push(AppPeak { exe: exe.to_string(), level }),
        }
    }
    out
}

// ── Which capture feeds "Them" ──────────────────────────────────────────────

/// In a per-app mode two captures run: the full loopback (always the echo
/// canceller's reference) and the app's. This says whose audio is "Them".
/// While no call is found in auto mode the full loopback is "Them" too, so a
/// call that starts is heard from its first word.
pub struct ThemRoute {
    full_is_them: AtomicBool,
}

impl ThemRoute {
    pub fn new(full_is_them: bool) -> Self {
        Self { full_is_them: AtomicBool::new(full_is_them) }
    }

    /// How the full loopback's chunks are tagged.
    pub fn full_source(&self) -> AudioSource {
        if self.full_is_them.load(Ordering::Relaxed) {
            AudioSource::System
        } else {
            AudioSource::SystemReference
        }
    }

    pub fn full_is_them(&self) -> bool {
        self.full_is_them.load(Ordering::Relaxed)
    }

    pub fn set_full_is_them(&self, value: bool) {
        self.full_is_them.store(value, Ordering::Relaxed);
    }
}

// ── Silence by the clock ────────────────────────────────────────────────────

/// An app that plays nothing sends no packets. "Them" must still run on the
/// clock (the transcript, VAD and recording expect audio to keep coming), so
/// after `GRACE_MS` without a packet this hands out the silence that belongs
/// to the gap. Real packets reset it, so it never adds time to audio that is
/// flowing (the device clock and the wall clock drift apart slowly).
pub struct SilenceClock {
    anchor_ms: u64,
    filled: u64,
}

/// Packets arrive every ~10 ms while audio plays; this much quiet is a gap.
pub const GRACE_MS: u64 = 60;
const SAMPLES_PER_MS: u64 = 16;
/// Longest silence handed out in one call (the loop calls every ~20 ms).
const MAX_FILL_MS: u64 = 500;

impl SilenceClock {
    pub fn new(now_ms: u64) -> Self {
        Self { anchor_ms: now_ms, filled: 0 }
    }

    /// A real packet arrived: the gap starts over.
    pub fn data(&mut self, now_ms: u64) {
        self.anchor_ms = now_ms;
        self.filled = 0;
    }

    /// Silence samples (16 kHz) due at `now_ms`.
    pub fn due(&mut self, now_ms: u64) -> usize {
        let gap = now_ms.saturating_sub(self.anchor_ms);
        if gap < GRACE_MS {
            return 0;
        }
        let wanted = gap * SAMPLES_PER_MS;
        let owed = wanted.saturating_sub(self.filled).min(MAX_FILL_MS * SAMPLES_PER_MS);
        self.filled += owed;
        owed as usize
    }
}

// ── Format conversion ───────────────────────────────────────────────────────

/// The format asked of the process loopback (autoconvert makes Windows deliver it).
pub const CAPTURE_RATE: u32 = 48_000;
pub const CAPTURE_CHANNELS: u16 = 2;
pub const BYTES_PER_FRAME: usize = 8; // 2 channels of f32

/// f32 stereo 48 kHz bytes -> the pipeline's 16 kHz mono i16, keeping its
/// place across packets (one per capture).
pub struct PcmConverter {
    resampler: StreamResampler,
}

impl Default for PcmConverter {
    fn default() -> Self {
        Self::new()
    }
}

impl PcmConverter {
    pub fn new() -> Self {
        Self { resampler: StreamResampler::new(CAPTURE_RATE, super::system_capture::TARGET_SAMPLE_RATE, CAPTURE_CHANNELS) }
    }

    /// `bytes`: little-endian f32, interleaved L R. A trailing partial frame is dropped.
    pub fn process(&mut self, bytes: &[u8]) -> Vec<i16> {
        let usable = bytes.len() - bytes.len() % BYTES_PER_FRAME;
        let interleaved: Vec<i16> = bytes[..usable]
            .as_chunks::<4>().0.iter()
            .map(|b| {
                let v = f32::from_le_bytes([b[0], b[1], b[2], b[3]]);
                // NaN and infinities from a misbehaving driver become silence.
                let v = if v.is_finite() { v } else { 0.0 };
                (v.clamp(-1.0, 1.0) * 32767.0).round() as i16
            })
            .collect();
        self.resampler.process(&interleaved)
    }
}

pub fn peak(samples: &[i16]) -> i16 {
    samples.iter().map(|s| s.saturating_abs()).max().unwrap_or(0)
}

// ── Timing traces (debug log only) ──────────────────────────────────────────

/// A gap between two packets longer than this is logged when it happens.
pub const PACKET_GAP_LOG_MS: u64 = 40;

/// What the capture saw over a stretch of packets.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct PacketReport {
    pub packets: u32,
    pub frames: u64,
    /// Packets flagged silent (the data is zeros).
    pub silent: u32,
    /// Packets flagged as following lost data.
    pub discontinuities: u32,
    /// Longest wait between two packets.
    pub max_gap_ms: u64,
    /// How late the worst packet was against the device clock, compared with the
    /// stream's best (0 when the device gives no timestamps). A capture or delivery stall
    /// shows up here; a player that started late does not.
    pub lateness_spread_ms: u64,
}

/// Packet arrival against the device clock. Pure: the caller supplies the times
/// (µs on any monotonic clock; the packet's device position in 100 ns units),
/// so a stall can be told from a quiet app without touching the hardware.
#[derive(Debug, Default)]
pub struct PacketTiming {
    /// (local µs, device 100 ns) of the first packet with a device timestamp.
    origin: Option<(u64, u64)>,
    last_at_us: Option<u64>,
    report: PacketReport,
    /// The least late any packet has been since the start: what "on time" is for this stream.
    late_floor_us: Option<i64>,
    /// The latest packet of the current report.
    late_max_us: Option<i64>,
}

impl PacketTiming {
    pub fn new() -> Self {
        Self::default()
    }

    /// One packet read at `now_us`. Returns the wait since the previous packet when it
    /// is longer than [`PACKET_GAP_LOG_MS`].
    pub fn packet(&mut self, now_us: u64, frames: u32, device_100ns: u64, silent: bool, discontinuity: bool) -> Option<u64> {
        let gap_ms = self.last_at_us.map(|last| now_us.saturating_sub(last) / 1000);
        self.last_at_us = Some(now_us);
        self.report.packets += 1;
        self.report.frames += frames as u64;
        self.report.silent += silent as u32;
        self.report.discontinuities += discontinuity as u32;
        if device_100ns != 0 {
            let (origin_us, origin_dev) = *self.origin.get_or_insert((now_us, device_100ns));
            let late = (now_us as i64 - origin_us as i64) - (device_100ns.saturating_sub(origin_dev) / 10) as i64;
            self.late_floor_us = Some(self.late_floor_us.map_or(late, |m| m.min(late)));
            self.late_max_us = Some(self.late_max_us.map_or(late, |m| m.max(late)));
        }
        let gap_ms = gap_ms?;
        self.report.max_gap_ms = self.report.max_gap_ms.max(gap_ms);
        (gap_ms > PACKET_GAP_LOG_MS).then_some(gap_ms)
    }

    /// The report since the last call; the next one starts empty. The device-clock
    /// origin is kept, so lateness stays comparable across reports.
    pub fn take_report(&mut self) -> PacketReport {
        let spread_us = match (self.late_floor_us, self.late_max_us) {
            (Some(floor), Some(max)) => (max - floor).max(0) as u64,
            _ => 0,
        };
        self.late_max_us = None;
        PacketReport { lateness_spread_ms: spread_us / 1000, ..std::mem::take(&mut self.report) }
    }
}

/// Finds where a span of sound starts in a stream of chunks: the first loud
/// chunk after a quiet stretch. Logged at the capture and at the speech engine's
/// feed, with each side's wall clock, so a late start can be placed.
#[derive(Debug)]
pub struct OnsetTrace {
    quiet_samples: usize,
}

/// A chunk is sound when its peak is above this (about -30 dBFS).
const ONSET_PEAK: i16 = 1000;
/// Quiet for this long (16 kHz samples) before a loud chunk makes it a new span.
const ONSET_QUIET_SAMPLES: usize = 16_000 / 2;

impl OnsetTrace {
    pub fn new() -> Self {
        // The first sound of a stream counts as a start.
        Self { quiet_samples: ONSET_QUIET_SAMPLES }
    }

    /// True when `pcm` is the first loud chunk after half a second of quiet.
    pub fn is_onset(&mut self, pcm: &[i16]) -> bool {
        if peak(pcm) > ONSET_PEAK {
            let onset = self.quiet_samples >= ONSET_QUIET_SAMPLES;
            self.quiet_samples = 0;
            onset
        } else {
            self.quiet_samples = self.quiet_samples.saturating_add(pcm.len());
            false
        }
    }
}

impl Default for OnsetTrace {
    fn default() -> Self {
        Self::new()
    }
}

// ── When to tell the user ───────────────────────────────────────────────────

/// Quiet this long (since attaching, or since the last sound) and the app is "silent".
pub const NO_AUDIO_AFTER_MS: u64 = 15_000;
/// Not running this long and the app is "closed" (a restart takes a moment).
pub const CLOSED_AFTER_MS: u64 = 3_000;
/// Samples at or below this are silence (dither, not sound).
pub const SOUND_THRESHOLD: i16 = 8;

/// How the chosen app is doing.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Flow {
    /// Sound came recently.
    Audio,
    /// Running, but nothing audible for a while.
    Silent,
    /// Not running.
    Closed,
}

pub struct ActivityTracker {
    /// When the current stretch began (attached, or the tracker started).
    since_ms: u64,
    last_sound_ms: Option<u64>,
    gone_since_ms: Option<u64>,
    flow: Flow,
}

impl ActivityTracker {
    pub fn new(now_ms: u64) -> Self {
        // Quiet from the start isn't a problem yet: it is `Audio` until proven silent.
        Self { since_ms: now_ms, last_sound_ms: None, gone_since_ms: None, flow: Flow::Audio }
    }

    /// Start over (a new attach, or a mode change).
    pub fn reset(&mut self, now_ms: u64) {
        *self = Self::new(now_ms);
    }

    pub fn sound(&mut self, now_ms: u64) {
        self.last_sound_ms = Some(now_ms);
    }

    /// The current flow, when it changed since the last call (`None` otherwise).
    pub fn update(&mut self, now_ms: u64, running: bool) -> Option<Flow> {
        let flow = if running {
            if self.gone_since_ms.take().is_some() {
                // Back: judge the silence from now.
                self.since_ms = now_ms;
                self.last_sound_ms = None;
            }
            let last = self.last_sound_ms.unwrap_or(self.since_ms);
            if now_ms.saturating_sub(last) >= NO_AUDIO_AFTER_MS { Flow::Silent } else { Flow::Audio }
        } else {
            let gone = *self.gone_since_ms.get_or_insert(now_ms);
            if now_ms.saturating_sub(gone) >= CLOSED_AFTER_MS { Flow::Closed } else { self.flow }
        };
        (flow != self.flow).then(|| {
            self.flow = flow;
            flow
        })
    }
}

// ── What the frontend is told ───────────────────────────────────────────────

/// Payload of the `them_source_status` event (mirrors `ThemSourceStatus` in types.ts).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ThemSourceStatus {
    /// The source in force (`ThemAudioSource::mode`).
    pub mode: String,
    /// "all": everything is captured. "capturing": the app is. "no_audio": the app
    /// runs but is silent. "closed": the app isn't running.
    pub state: String,
    pub app_name: Option<String>,
    pub exe: Option<String>,
    /// Why a per-app mode captures everything ("No call detected"), in English.
    pub note: Option<String>,
    /// The code of `note` in `backend.json` and its values, so the window shows it in its own language.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note_code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note_params: Option<serde_json::Map<String, serde_json::Value>>,
    /// The source was chosen for this meeting only (the quick switcher).
    pub meeting_only: bool,
}

impl ThemSourceStatus {
    pub fn all(mode: &str, note: Option<UserError>) -> Self {
        Self {
            mode: mode.into(),
            state: "all".into(),
            app_name: None,
            exe: None,
            note_code: note.as_ref().map(|n| n.code.clone()).filter(|code| !code.is_empty()),
            note_params: note.as_ref().map(|n| n.params.clone()).filter(|params| !params.is_empty()),
            note: note.map(|n| n.message),
            meeting_only: false,
        }
    }

    pub fn app(mode: &str, state: &str, name: &str, exe: &str) -> Self {
        Self {
            mode: mode.into(),
            state: state.into(),
            app_name: Some(name.into()),
            exe: Some(exe.into()),
            note: None,
            note_code: None,
            note_params: None,
            meeting_only: false,
        }
    }
}

/// What the app remembers about "Them"'s source between commands: the one
/// saved in settings, a choice made for the running meeting only, and the
/// latest status (the overlay asks for it when it opens).
#[derive(Debug, Default)]
pub struct ThemSourceState {
    pub saved: ThemAudioSource,
    pub meeting: Option<ThemAudioSource>,
    pub status: Option<ThemSourceStatus>,
}

impl ThemSourceState {
    /// The source in force: this meeting's choice, else the saved one.
    pub fn effective(&self) -> ThemAudioSource {
        self.meeting.clone().unwrap_or_else(|| self.saved.clone())
    }
}

pub type StatusReporter = std::sync::Arc<dyn Fn(ThemSourceStatus) + Send + Sync>;

// ── Tests ───────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_app_the_detector_recognizes_can_be_captured() {
        use crate::meeting_detect::rules::RULES;
        for rule in RULES {
            let candidates = call_candidates(rule.id);
            for exe in rule.exes {
                assert!(candidates.contains(exe), "{} ({exe}) is not a capture candidate for its own call", rule.id);
                assert!(is_known_call_app(exe), "{exe} is not offered as a call app");
                assert_eq!(display_name(exe), rule.name);
            }
            // a web call (Google Meet) or any call can also run in a browser
            for (browser, _) in BROWSER_APPS {
                assert!(candidates.contains(browser), "{} can't be captured in {browser}", rule.id);
            }
        }
        assert!(call_candidates("google_meet").iter().all(|e| is_browser(e)));
        assert!(call_candidates("no_such_app").iter().all(|e| is_browser(e)));
    }

    fn p(pid: u32, ppid: u32, exe: &str) -> ProcInfo {
        ProcInfo { pid, ppid, exe: exe.to_string() }
    }

    fn none() -> Vec<u32> {
        Vec::new()
    }

    /// Sessions that are making sound now.
    fn active(pids: &[u32]) -> Vec<SessionPid> {
        pids.iter().map(|&pid| SessionPid { pid, active: true }).collect()
    }

    /// Sessions that are open but quiet.
    fn idle(pids: &[u32]) -> Vec<SessionPid> {
        pids.iter().map(|&pid| SessionPid { pid, active: false }).collect()
    }

    const OWN: u32 = 9000;

    /// Explorer launched Chrome (100) with renderer children, Zoom (200) with
    /// a helper, and NexQ (9000) with its WebView2 (9001, also msedge-named).
    fn tree() -> Vec<ProcInfo> {
        vec![
            p(4, 0, "system"),
            p(50, 4, "explorer.exe"),
            p(100, 50, "chrome.exe"),
            p(101, 100, "chrome.exe"),
            p(102, 100, "chrome.exe"),
            p(200, 50, "zoom.exe"),
            p(201, 200, "cpthost.exe"),
            p(OWN, 50, "nexq.exe"),
            p(9001, OWN, "msedgewebview2.exe"),
        ]
    }

    fn auto() -> ThemAudioSource {
        ThemAudioSource::CallAppAuto
    }

    fn call(id: &str, name: &str) -> CallHint {
        CallHint { app_id: id.into(), app_name: name.into(), exe: None }
    }

    #[test]
    fn all_system_audio_is_the_default_and_a_config_without_it_loads() {
        assert_eq!(ThemAudioSource::default(), ThemAudioSource::All);
        assert_eq!(parse_source("{}"), ThemAudioSource::All);
        assert_eq!(parse_source(""), ThemAudioSource::All);
        assert_eq!(parse_source("{\"mode\":\"from_the_future\"}"), ThemAudioSource::All);
        assert_eq!(parse_source("{\"mode\":\"call_app_auto\"}"), ThemAudioSource::CallAppAuto);
        assert_eq!(
            parse_source("{\"mode\":\"app\",\"exe\":\"Zoom.exe\"}"),
            ThemAudioSource::App { exe: "Zoom.exe".into(), name: None }
        );
        assert_eq!(resolve(&ThemAudioSource::All, &tree(), &none, None, OWN), Resolution::All { note: None });
    }

    #[test]
    fn auto_follows_the_detected_call_apps_process() {
        let r = resolve(&auto(), &tree(), &none, Some(&call("zoom", "Zoom")), OWN);
        assert_eq!(r, Resolution::Attach { pid: 200, exe: "zoom.exe".into(), name: "Zoom".into() });
    }

    #[test]
    fn auto_without_a_call_captures_everything_and_says_so() {
        match resolve(&auto(), &tree(), &none, None, OWN) {
            Resolution::All { note } => assert!(note.unwrap().message.contains("No call detected")),
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn auto_without_a_detected_call_still_finds_a_desktop_call_app_that_plays() {
        let playing = || vec![201];
        let r = resolve(&auto(), &tree(), &playing, None, OWN);
        assert_eq!(r, Resolution::Attach { pid: 200, exe: "zoom.exe".into(), name: "Zoom".into() });
    }

    #[test]
    fn a_detected_call_whose_app_isnt_running_captures_everything_with_a_note() {
        match resolve(&auto(), &tree(), &none, Some(&call("webex", "Webex")), OWN) {
            // Webex has no process here and no browser matches... chrome does: a web call.
            Resolution::Attach { exe, name, .. } => {
                assert_eq!(exe, "chrome.exe");
                assert_eq!(name, "Webex");
            }
            other => panic!("{other:?}"),
        }
        let no_browser: Vec<ProcInfo> = tree().into_iter().filter(|p| p.exe != "chrome.exe").collect();
        match resolve(&auto(), &no_browser, &none, Some(&call("webex", "Webex")), OWN) {
            Resolution::All { note } => {
                let note = note.unwrap();
                assert_eq!(note.code, "audio.themNoteAppNotRunning");
                assert!(note.message.contains("Webex"));
            }
            other => panic!("{other:?}"),
        }
    }

    fn with_edge() -> Vec<ProcInfo> {
        let mut procs = tree();
        procs.push(ProcInfo { pid: 300, ppid: 50, exe: "msedge.exe".into() });
        procs.push(ProcInfo { pid: 301, ppid: 300, exe: "msedge.exe".into() });
        procs
    }

    #[test]
    fn a_meet_call_with_an_idle_chrome_and_a_playing_edge_attaches_to_edge() {
        let playing = || vec![301];
        let r = resolve(&auto(), &with_edge(), &playing, Some(&call("google_meet", "Google Meet")), OWN);
        assert_eq!(r, Resolution::Attach { pid: 300, exe: "msedge.exe".into(), name: "Google Meet".into() });
    }

    #[test]
    fn the_browser_the_detector_saw_the_call_in_wins_over_the_order_and_the_audio() {
        let hint = CallHint { app_id: "google_meet".into(), app_name: "Google Meet".into(), exe: Some("msedge.exe".into()) };
        let r = resolve(&auto(), &with_edge(), &none, Some(&hint), OWN);
        assert_eq!(r, Resolution::Attach { pid: 300, exe: "msedge.exe".into(), name: "Google Meet".into() });
        // Nothing known and nothing playing: the fixed order stays.
        let r = resolve(&auto(), &with_edge(), &none, Some(&call("google_meet", "Google Meet")), OWN);
        assert_eq!(r, Resolution::Attach { pid: 100, exe: "chrome.exe".into(), name: "Google Meet".into() });
    }

    #[test]
    fn a_web_call_targets_the_browsers_root_process_with_its_tree() {
        // Google Meet in Chrome: the root (100), not a renderer (101).
        let r = resolve(&auto(), &tree(), &none, Some(&call("google_meet", "Google Meet")), OWN);
        assert_eq!(r, Resolution::Attach { pid: 100, exe: "chrome.exe".into(), name: "Google Meet".into() });
        assert_eq!(pick_root("chrome.exe", &tree(), &none, OWN), Some(100));
    }

    #[test]
    fn with_two_browser_instances_the_one_playing_audio_is_the_root() {
        let mut procs = tree();
        procs.push(p(300, 50, "chrome.exe"));
        procs.push(p(301, 300, "chrome.exe"));
        assert_eq!(pick_root("chrome.exe", &procs, &none, OWN), Some(100), "no audio: the lowest pid");
        let playing = || vec![301];
        assert_eq!(pick_root("chrome.exe", &procs, &playing, OWN), Some(300), "a renderer of 300 plays");
    }

    #[test]
    fn a_chosen_app_is_found_by_exe_name_and_reattached_when_it_restarts() {
        let source = ThemAudioSource::app("C:\\Program Files\\Zoom\\bin\\Zoom.exe", Some("Zoom".into()));
        assert_eq!(source, ThemAudioSource::App { exe: "zoom.exe".into(), name: Some("Zoom".into()) });

        let first = resolve(&source, &tree(), &none, None, OWN);
        assert_eq!(first, Resolution::Attach { pid: 200, exe: "zoom.exe".into(), name: "Zoom".into() });
        assert_eq!(plan(None, &first), Plan::Attach(200));
        assert_eq!(plan(Some(200), &first), Plan::Keep);

        // Zoom closes: nothing to attach, and nothing falls back to all audio.
        let closed: Vec<ProcInfo> = tree().into_iter().filter(|p| p.exe != "zoom.exe" && p.exe != "cpthost.exe").collect();
        let gone = resolve(&source, &closed, &none, None, OWN);
        assert_eq!(gone, Resolution::Waiting { exe: "zoom.exe".into(), name: "Zoom".into() });
        assert_eq!(plan(Some(200), &gone), Plan::Detach);

        // Zoom starts again under another pid.
        let mut restarted = closed.clone();
        restarted.push(p(777, 50, "zoom.exe"));
        let back = resolve(&source, &restarted, &none, None, OWN);
        assert_eq!(plan(None, &back), Plan::Attach(777));
        assert_eq!(plan(Some(200), &back), Plan::Attach(777));
    }

    #[test]
    fn nexq_is_never_a_target_nor_listed() {
        let source = ThemAudioSource::app("nexq.exe", None);
        assert!(matches!(resolve(&source, &tree(), &none, None, OWN), Resolution::Waiting { .. }));
        // Its WebView2 child is NexQ too, even named like a browser helper.
        let mut procs = tree();
        procs.push(p(9002, 9001, "msedge.exe"));
        assert_eq!(pick_root("msedge.exe", &procs, &none, OWN), None);

        let apps = list_apps(&procs, &active(&[9001, 9002, 200]), OWN);
        assert!(apps.iter().all(|a| a.exe != "nexq.exe" && a.exe != "msedgewebview2.exe" && a.exe != "msedge.exe"));
        // Zoom, and the user's own Chrome (a running browser is always offered)
        let names: Vec<&str> = apps.iter().map(|a| a.exe.as_str()).collect();
        assert_eq!(names, vec!["zoom.exe", "chrome.exe"], "{apps:?}");
    }

    #[test]
    fn the_picker_lists_running_call_apps_then_apps_that_play() {
        let mut procs = tree();
        procs.push(p(400, 50, "spotify.exe"));
        procs.push(p(401, 50, "teams.exe"));
        procs.push(p(402, 50, "notepad.exe"));
        let apps = list_apps(&procs, &active(&[100, 400]), OWN);
        let names: Vec<(&str, bool, bool)> = apps.iter().map(|a| (a.name.as_str(), a.call_app, a.playing)).collect();
        assert_eq!(
            names,
            vec![
                ("Microsoft Teams", true, false),
                ("Zoom", true, false),
                ("Google Chrome", false, true),
                ("Spotify", false, true),
            ]
        );
    }

    #[test]
    fn a_browser_in_a_silent_call_is_still_offered() {
        // Google Meet in Chrome while nobody speaks: its audio session is idle, not playing.
        let procs = tree();
        let apps = list_apps(&procs, &idle(&[101]), OWN);
        let chrome = apps.iter().find(|a| a.exe == "chrome.exe").expect("chrome is offered");
        assert!(!chrome.playing && !chrome.call_app);
        assert_eq!(chrome.name, "Google Chrome");
        // and with no session at all: the browser is running, so it is offered
        let apps = list_apps(&procs, &[], OWN);
        assert!(apps.iter().any(|a| a.exe == "chrome.exe"), "{apps:?}");
    }

    #[test]
    fn every_known_browser_is_offered_while_it_runs() {
        for (exe, name) in BROWSER_APPS {
            let procs = vec![p(50, 4, "explorer.exe"), p(300, 50, exe), p(301, 300, exe), p(OWN, 50, "nexq.exe")];
            let apps = list_apps(&procs, &[], OWN);
            assert_eq!(apps.len(), 1, "{exe}: {apps:?}");
            assert_eq!(apps[0].exe, *exe);
            assert_eq!(apps[0].name, *name);
            assert!(is_browser(exe));
        }
        for exe in ["chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "opera.exe", "arc.exe"] {
            assert!(is_browser(exe), "{exe}");
        }
    }

    #[test]
    fn an_app_with_an_idle_audio_session_is_offered_and_one_without_is_not() {
        let mut procs = tree();
        procs.push(p(400, 50, "spotify.exe"));
        procs.push(p(402, 50, "notepad.exe"));
        let apps = list_apps(&procs, &idle(&[400]), OWN);
        let exes: Vec<&str> = apps.iter().map(|a| a.exe.as_str()).collect();
        assert!(exes.contains(&"spotify.exe"), "{exes:?}");
        assert!(!exes.contains(&"notepad.exe"), "{exes:?}");
        assert!(!apps.iter().find(|a| a.exe == "spotify.exe").unwrap().playing);
        // a session of a process that is gone is not an app
        let apps = list_apps(&procs, &idle(&[777]), OWN);
        assert!(apps.iter().all(|a| a.exe != "spotify.exe"));
    }

    #[test]
    fn a_process_tree_is_one_row_and_playing_if_any_process_plays() {
        let apps = list_apps(&tree(), &[SessionPid { pid: 101, active: false }, SessionPid { pid: 102, active: true }], OWN);
        let chromes: Vec<&AudioApp> = apps.iter().filter(|a| a.exe == "chrome.exe").collect();
        assert_eq!(chromes.len(), 1);
        assert!(chromes[0].playing);
    }

    #[test]
    fn the_meter_of_an_app_is_its_loudest_process_and_never_nexq() {
        let procs = tree();
        let peaks = app_peaks(&[(101, 0.2), (102, 0.6), (200, 0.1), (9001, 0.9), (OWN, 0.8), (555, 0.7)], &procs, OWN);
        assert_eq!(
            peaks,
            vec![AppPeak { exe: "chrome.exe".into(), level: 0.6 }, AppPeak { exe: "zoom.exe".into(), level: 0.1 }]
        );
        // a bad reading is silence, an over-range one is full scale
        let peaks = app_peaks(&[(101, f32::NAN), (200, 7.0)], &procs, OWN);
        assert_eq!(peaks[0].level, 0.0);
        assert_eq!(peaks[1].level, 1.0);
    }

    #[test]
    fn no_sessions_is_an_empty_list_that_is_still_emitted() {
        // The monitor emits `app_levels` on every tick, this empty list included, so the meters in
        // Settings fall to 0 when the last audio session ends instead of freezing on the last reading.
        let procs = tree();
        assert!(app_peaks(&[], &procs, OWN).is_empty());
        // sessions of NexQ itself and of processes not in the list count as none
        assert!(app_peaks(&[(OWN, 0.8), (9001, 0.9)], &procs, OWN).is_empty());
        // and serialize as an empty array, which the frontend turns into silence for every app
        assert_eq!(serde_json::to_string(&app_peaks(&[], &procs, OWN)).unwrap(), "[]");
    }

    #[test]
    fn display_names_come_from_known_apps_else_the_file_name() {
        assert_eq!(display_name("zoom.exe"), "Zoom");
        assert_eq!(display_name("C:\\x\\MSEDGE.EXE"), "Microsoft Edge");
        assert_eq!(display_name("obs64.exe"), "Obs64");
        assert_eq!(display_name("vlc"), "Vlc");
    }

    #[test]
    fn per_app_needs_windows_11() {
        assert!(!support_for_build(None).supported);
        assert!(!support_for_build(Some(19045)).supported);
        assert!(!support_for_build(Some(20347)).supported);
        assert!(support_for_build(Some(20348)).supported);
        assert!(support_for_build(Some(26100)).supported);
        assert_eq!(support_for_build(Some(19045)).reason.as_deref(), Some("Needs Windows 11."));
        assert_eq!(support_for_build(Some(19045)).reason_code.as_deref(), Some("audio.perAppNeedsWindows11"));
        assert_eq!(support_for_build(Some(22631)).reason, None);
    }

    #[test]
    fn the_full_loopback_is_them_only_when_the_route_says_so() {
        let route = ThemRoute::new(true);
        assert_eq!(route.full_source(), AudioSource::System);
        route.set_full_is_them(false);
        assert_eq!(route.full_source(), AudioSource::SystemReference);
        assert!(!route.full_is_them());
    }

    #[test]
    fn silence_is_filled_by_the_clock_only_while_no_packets_arrive() {
        let mut clock = SilenceClock::new(1_000);
        assert_eq!(clock.due(1_020), 0, "inside the grace period");
        assert_eq!(clock.due(1_059), 0);
        assert_eq!(clock.due(1_100), 100 * 16, "the whole gap so far");
        assert_eq!(clock.due(1_100), 0, "nothing twice");
        assert_eq!(clock.due(1_120), 20 * 16);
        // Real audio arrives: the gap starts over, nothing is added to flowing audio.
        clock.data(1_130);
        assert_eq!(clock.due(1_140), 0);
        assert_eq!(clock.due(1_189), 0);
        // Total over a long quiet: the clock's worth, in bounded pieces.
        let mut total = 0;
        for t in (1_200..=11_130).step_by(20) {
            let n = clock.due(t);
            assert!(n <= 500 * 16);
            total += n;
        }
        assert_eq!(total, (11_120 - 1_130) * 16, "the whole gap, 16 samples per ms");
    }

    #[test]
    fn a_stalled_loop_gets_its_silence_in_bounded_pieces() {
        let mut clock = SilenceClock::new(0);
        assert_eq!(clock.due(5_000), 500 * 16, "at most half a second per call");
        assert_eq!(clock.due(5_000), 500 * 16);
    }

    #[test]
    fn packet_timing_reports_a_stall_and_tells_it_from_a_quiet_app() {
        let mut t = PacketTiming::new();
        // Steady 10 ms packets, device clock in step with ours.
        for i in 0..50u64 {
            assert_eq!(t.packet(i * 10_000, 480, 1_000_000 + i * 100_000, false, false), None);
        }
        let steady = t.take_report();
        assert_eq!((steady.packets, steady.frames, steady.max_gap_ms, steady.lateness_spread_ms), (50, 50 * 480, 10, 0));
        // The next packet comes 120 ms late: it carries the device time it should have had.
        assert_eq!(t.packet(50 * 10_000 + 110_000, 480, 1_000_000 + 50 * 100_000, false, true), Some(120));
        let stalled = t.take_report();
        assert_eq!((stalled.discontinuities, stalled.max_gap_ms), (1, 120));
        assert_eq!(stalled.lateness_spread_ms, 110, "late against the device clock: a capture stall");
        // A player that starts late sends nothing for a while, then packets on time again: no lateness.
        let mut t = PacketTiming::new();
        t.packet(0, 480, 5_000_000, true, false);
        t.packet(2_000_000, 480, 5_000_000 + 20_000_000, false, false);
        assert_eq!(t.take_report().lateness_spread_ms, 0, "the device clock moved with ours");
    }

    #[test]
    fn packet_timing_without_device_timestamps_still_counts() {
        let mut t = PacketTiming::new();
        t.packet(0, 480, 0, true, false);
        assert_eq!(t.packet(30_000, 480, 0, false, false), None, "30 ms is not a stall");
        let r = t.take_report();
        assert_eq!((r.packets, r.silent, r.max_gap_ms, r.lateness_spread_ms), (2, 1, 30, 0));
    }

    #[test]
    fn an_onset_is_the_first_loud_chunk_after_half_a_second_of_quiet() {
        let mut trace = OnsetTrace::new();
        let loud = vec![5_000i16; 160];
        let quiet = vec![10i16; 160];
        assert!(trace.is_onset(&loud), "the first sound of a stream");
        assert!(!trace.is_onset(&loud), "still the same span");
        for _ in 0..4 {
            assert!(!trace.is_onset(&quiet));
        }
        assert!(!trace.is_onset(&loud), "40 ms of quiet is a breath, not a pause");
        for _ in 0..50 {
            trace.is_onset(&quiet);
        }
        assert!(trace.is_onset(&loud), "after 500 ms of quiet");
    }

    #[test]
    fn a_stereo_f32_packet_becomes_16k_mono() {
        let mut converter = PcmConverter::new();
        // One second of 440 Hz at half scale on both channels.
        let mut bytes = Vec::new();
        for i in 0..48_000 {
            let v = 0.5 * (2.0 * std::f32::consts::PI * 440.0 * i as f32 / 48_000.0).sin();
            bytes.extend_from_slice(&v.to_le_bytes());
            bytes.extend_from_slice(&v.to_le_bytes());
        }
        let out = converter.process(&bytes);
        assert!((15_990..=16_010).contains(&out.len()), "len {}", out.len());
        let peak = peak(&out);
        assert!((15_500..=16_800).contains(&peak), "peak {peak}");
    }

    #[test]
    fn opposite_channels_cancel_in_the_downmix_and_bad_floats_are_silence() {
        let mut converter = PcmConverter::new();
        let mut bytes = Vec::new();
        for _ in 0..4_800 {
            bytes.extend_from_slice(&0.5f32.to_le_bytes());
            bytes.extend_from_slice(&(-0.5f32).to_le_bytes());
        }
        assert_eq!(peak(&converter.process(&bytes)), 0);

        let mut bytes = Vec::new();
        for _ in 0..960 {
            bytes.extend_from_slice(&f32::NAN.to_le_bytes());
            bytes.extend_from_slice(&f32::INFINITY.to_le_bytes());
        }
        assert_eq!(peak(&converter.process(&bytes)), 0);
        // A partial frame is dropped, not misread.
        assert!(converter.process(&[1, 2, 3]).is_empty());
    }

    #[test]
    fn the_conversion_keeps_its_place_across_packets() {
        let mut converter = PcmConverter::new();
        let packet = vec![0u8; 480 * BYTES_PER_FRAME]; // 10 ms
        let total: usize = (0..100).map(|_| converter.process(&packet).len()).sum();
        assert_eq!(total, 16_000, "one second in 10 ms packets");
    }

    #[test]
    fn an_app_that_goes_quiet_is_reported_once_and_audio_clears_it() {
        let mut t = ActivityTracker::new(0);
        assert_eq!(t.update(1_000, true), None);
        t.sound(2_000);
        assert_eq!(t.update(16_999, true), None, "14.9 s since the last sound");
        assert_eq!(t.update(17_000, true), Some(Flow::Silent));
        assert_eq!(t.update(18_000, true), None, "told once");
        t.sound(19_000);
        assert_eq!(t.update(19_020, true), Some(Flow::Audio));
    }

    #[test]
    fn an_app_that_never_made_a_sound_is_silent_after_the_same_wait() {
        let mut t = ActivityTracker::new(5_000);
        assert_eq!(t.update(19_999, true), None);
        assert_eq!(t.update(20_000, true), Some(Flow::Silent));
    }

    #[test]
    fn an_app_that_closes_is_reported_after_a_moment_and_a_restart_starts_fresh() {
        let mut t = ActivityTracker::new(0);
        t.sound(100);
        assert_eq!(t.update(1_000, false), None, "a restart takes a moment");
        assert_eq!(t.update(3_999, false), None);
        assert_eq!(t.update(4_000, false), Some(Flow::Closed));
        assert_eq!(t.update(9_000, false), None);
        // Back: audio is judged from now, not from the sound before it closed.
        assert_eq!(t.update(10_000, true), Some(Flow::Audio));
        assert_eq!(t.update(24_999, true), None);
        assert_eq!(t.update(25_000, true), Some(Flow::Silent));
    }

    #[test]
    fn a_short_blip_of_not_running_is_never_reported() {
        let mut t = ActivityTracker::new(0);
        t.sound(0);
        assert_eq!(t.update(1_000, false), None);
        assert_eq!(t.update(2_000, true), None);
        assert_eq!(t.update(3_000, false), None);
    }

    #[test]
    fn status_serializes_for_the_frontend() {
        let json = serde_json::to_value(ThemSourceStatus::app("app", "no_audio", "Zoom", "zoom.exe")).unwrap();
        assert_eq!(json["state"], "no_audio");
        assert_eq!(json["app_name"], "Zoom");
        assert_eq!(json["meeting_only"], false);
        let src = serde_json::to_value(ThemAudioSource::app("Zoom.exe", None)).unwrap();
        assert_eq!(src["mode"], "app");
        assert_eq!(src["exe"], "zoom.exe");
    }
}
