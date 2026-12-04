//! Windows process loopback: capture one app's audio (and its child
//! processes') instead of everything an output plays. Windows 11 / build
//! 20348+. The rules for what to capture live in `per_app.rs`; this is the
//! hardware side: the WASAPI capture thread, the process list, the Windows
//! build number and app icons.
//!
//! One thread per "Them" capture. It re-resolves the target every
//! [`RESOLVE_EVERY`], so a call app that restarts is picked up again under its
//! new pid, and a call that starts in auto mode is followed from then on. Its
//! audio is converted to the pipeline's 16 kHz mono and sent on the same
//! channel as every other capture. While the app plays nothing it still sends
//! silence by the clock ([`SilenceClock`]), so the transcript and recording
//! keep their time. It never switches to all system audio by itself: when the
//! app is quiet or gone it says so (`them_source_status`) and the user decides.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread::JoinHandle;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use tokio::sync::mpsc;
use wasapi::{AudioCaptureClient, AudioClient, Direction, Handle, SampleType, StreamMode, WaveFormat};

use super::per_app::{
    self, ActivityTracker, CallHint, Flow, OnsetTrace, PacketTiming, PcmConverter, Plan, ProcInfo, Resolution, SilenceClock,
    StatusReporter, ThemAudioSource, ThemRoute, ThemSourceStatus, CAPTURE_CHANNELS, CAPTURE_RATE, SOUND_THRESHOLD,
};
use super::{AudioChunk, AudioSource};

/// How often the target is looked up again.
const RESOLVE_EVERY: Duration = Duration::from_millis(1500);
/// After a failed attach, how long before the next try.
const ATTACH_RETRY: Duration = Duration::from_secs(2);
/// The loop wakes at least this often (packets wake it sooner).
const TICK_MS: u32 = 20;

// ── The machine ─────────────────────────────────────────────────────────────

/// The Windows build number (26100 for 24H2), or None if it can't be read.
pub fn windows_build() -> Option<u32> {
    static BUILD: OnceLock<Option<u32>> = OnceLock::new();
    *BUILD.get_or_init(|| {
        use windows::Wdk::System::SystemServices::RtlGetVersion;
        use windows::Win32::System::SystemInformation::OSVERSIONINFOW;
        let mut info = OSVERSIONINFOW {
            dwOSVersionInfoSize: std::mem::size_of::<OSVERSIONINFOW>() as u32,
            ..Default::default()
        };
        // SAFETY: `info` is a valid OSVERSIONINFOW with its size set.
        let status = unsafe { RtlGetVersion(&mut info) };
        status.is_ok().then_some(info.dwBuildNumber)
    })
}

/// Every running process: pid, parent pid, lowercase executable name.
pub fn list_processes() -> Vec<ProcInfo> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
    };
    let mut procs = Vec::new();
    // SAFETY: the snapshot handle is closed below; `entry` has its size set.
    unsafe {
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return procs;
        };
        let mut entry = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        if Process32FirstW(snapshot, &mut entry).is_ok() {
            loop {
                let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(entry.szExeFile.len());
                procs.push(ProcInfo {
                    pid: entry.th32ProcessID,
                    ppid: entry.th32ParentProcessID,
                    exe: String::from_utf16_lossy(&entry.szExeFile[..len]).to_lowercase(),
                });
                if Process32NextW(snapshot, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snapshot);
    }
    procs
}

/// Processes with an audio session playing right now.
pub fn playing_pids() -> Vec<u32> {
    super::session_monitor::enumerate_audio_sessions()
        .map(|sessions| sessions.into_iter().filter(|s| s.is_active).map(|s| s.pid).collect())
        .unwrap_or_default()
}

/// Every process that has an audio session, playing or idle.
pub fn audio_sessions() -> Vec<per_app::SessionPid> {
    super::session_monitor::enumerate_audio_sessions()
        .map(|sessions| sessions.into_iter().map(|s| per_app::SessionPid { pid: s.pid, active: s.is_active }).collect())
        .unwrap_or_default()
}

/// The full path of a process's executable.
pub fn process_exe_path(pid: u32) -> Option<String> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_FORMAT, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    // SAFETY: the handle is closed; the buffer and its size match.
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut size = buf.len() as u32;
        let result = QueryFullProcessImageNameW(handle, PROCESS_NAME_FORMAT(0), windows::core::PWSTR(buf.as_mut_ptr()), &mut size);
        let _ = CloseHandle(handle);
        result.ok()?;
        Some(String::from_utf16_lossy(&buf[..size as usize]))
    }
}

// ── Icons ───────────────────────────────────────────────────────────────────

/// A PNG data URI of an executable's icon (32 px), cached per path. None when
/// Windows has none to give: the picker then shows a generic icon.
pub fn exe_icon(path: &str) -> Option<String> {
    static CACHE: OnceLock<Mutex<std::collections::HashMap<String, Option<String>>>> = OnceLock::new();
    let cache = CACHE.get_or_init(Default::default);
    if let Some(hit) = cache.lock().ok().and_then(|c| c.get(path).cloned()) {
        return hit;
    }
    let icon = read_icon(path).and_then(|rgba| encode_png(rgba.0, rgba.1, rgba.2));
    if let Ok(mut c) = cache.lock() {
        c.insert(path.to_string(), icon.clone());
    }
    icon
}

fn encode_png(width: u32, height: u32, rgba: Vec<u8>) -> Option<String> {
    use base64::Engine;
    let image = image::RgbaImage::from_raw(width, height, rgba)?;
    let mut png = std::io::Cursor::new(Vec::new());
    image.write_to(&mut png, image::ImageFormat::Png).ok()?;
    Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png.into_inner())))
}

/// (width, height, RGBA) of the file's large icon.
fn read_icon(path: &str) -> Option<(u32, u32, Vec<u8>)> {
    use windows::core::PCWSTR;
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP, BITMAPINFO, BITMAPINFOHEADER,
        BI_RGB, DIB_RGB_COLORS, HGDIOBJ,
    };
    use windows::Win32::Storage::FileSystem::FILE_FLAGS_AND_ATTRIBUTES;
    use windows::Win32::UI::Shell::{SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON};
    use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, ICONINFO};

    let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
    // SAFETY: every handle taken here is released before returning; the bitmap
    // buffer is `width * height * 4` bytes as GetDIBits is told.
    unsafe {
        let mut info = SHFILEINFOW::default();
        let got = SHGetFileInfoW(
            PCWSTR(wide.as_ptr()),
            FILE_FLAGS_AND_ATTRIBUTES(0),
            Some(&mut info),
            std::mem::size_of::<SHFILEINFOW>() as u32,
            SHGFI_ICON | SHGFI_LARGEICON,
        );
        if got == 0 || info.hIcon.is_invalid() {
            return None;
        }
        let hicon = info.hIcon;
        let mut icon = ICONINFO::default();
        let result = (|| {
            GetIconInfo(hicon, &mut icon).ok()?;
            let mut bitmap = BITMAP::default();
            if GetObjectW(HGDIOBJ(icon.hbmColor.0), std::mem::size_of::<BITMAP>() as i32, Some(&mut bitmap as *mut _ as *mut _)) == 0 {
                return None;
            }
            let (width, height) = (bitmap.bmWidth as u32, bitmap.bmHeight as u32);
            if width == 0 || height == 0 || width > 256 || height > 256 {
                return None;
            }
            let mut header = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: width as i32,
                    biHeight: -(height as i32), // top-down
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };
            let mut pixels = vec![0u8; (width * height * 4) as usize];
            let dc = CreateCompatibleDC(None);
            let lines = GetDIBits(dc, icon.hbmColor, 0, height, Some(pixels.as_mut_ptr() as *mut _), &mut header, DIB_RGB_COLORS);
            let _ = DeleteDC(dc);
            if lines == 0 {
                return None;
            }
            // BGRA -> RGBA. An icon without an alpha channel comes back all
            // transparent: show it opaque.
            let has_alpha = pixels.as_chunks::<4>().0.iter().any(|p| p[3] != 0);
            for p in pixels.as_chunks_mut::<4>().0 {
                p.swap(0, 2);
                if !has_alpha {
                    p[3] = 255;
                }
            }
            Some((width, height, pixels))
        })();
        if !icon.hbmColor.is_invalid() {
            let _ = DeleteObject(HGDIOBJ(icon.hbmColor.0));
        }
        if !icon.hbmMask.is_invalid() {
            let _ = DeleteObject(HGDIOBJ(icon.hbmMask.0));
        }
        let _ = DestroyIcon(hicon);
        result
    }
}

// ── The capture thread ──────────────────────────────────────────────────────

/// A running per-app "Them" capture. Dropping it stops the thread.
pub struct AppCapture {
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl AppCapture {
    pub fn request_stop(&self) {
        self.stop.store(true, Ordering::SeqCst);
    }

    pub fn join(mut self) {
        self.request_stop();
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

impl Drop for AppCapture {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

pub struct AppCaptureSpec {
    pub source: ThemAudioSource,
    pub tx: mpsc::Sender<AudioChunk>,
    pub route: Arc<ThemRoute>,
    pub report: StatusReporter,
}

pub fn spawn(spec: AppCaptureSpec) -> Result<AppCapture, String> {
    let stop = Arc::new(AtomicBool::new(false));
    let thread_stop = Arc::clone(&stop);
    let thread = std::thread::Builder::new()
        .name("them-app-audio".into())
        .spawn(move || run(spec, thread_stop))
        .map_err(|e| format!("Couldn't start the app audio capture: {e}"))?;
    Ok(AppCapture { stop, thread: Some(thread) })
}

/// One attached process.
struct Attached {
    pid: u32,
    client: AudioClient,
    capture: AudioCaptureClient,
    event: Handle,
    converter: PcmConverter,
    raw: VecDeque<u8>,
    /// Debug-log bookkeeping: when packets arrived against the device clock.
    timing: PacketTiming,
    clock: Instant,
    last_report: Instant,
}

/// How often the packet timing summary is logged (debug level).
const TIMING_REPORT_EVERY: Duration = Duration::from_secs(10);

impl Drop for Attached {
    fn drop(&mut self) {
        let _ = self.client.stop_stream();
    }
}

fn attach(pid: u32) -> Result<Attached, String> {
    let format = WaveFormat::new(32, 32, SampleType::Float, CAPTURE_RATE as usize, CAPTURE_CHANNELS as usize, None);
    let mut client = AudioClient::new_application_loopback_client(pid, true).map_err(|e| format!("open: {e}"))?;
    client
        .initialize_client(
            &format,
            Direction::Capture,
            StreamMode::EventsShared { autoconvert: true, buffer_duration_hns: 0 },
            None,
        )
        .map_err(|e| format!("initialize: {e}"))?;
    let event = client.set_get_eventhandle().map_err(|e| format!("event: {e}"))?;
    let capture = client.get_audiocaptureclient().map_err(|e| format!("capture client: {e}"))?;
    client.start_stream().map_err(|e| format!("start: {e}"))?;
    let now = Instant::now();
    Ok(Attached {
        pid,
        client,
        capture,
        event,
        converter: PcmConverter::new(),
        raw: VecDeque::new(),
        timing: PacketTiming::new(),
        clock: now,
        last_report: now,
    })
}

impl Attached {
    /// Everything the app has sent since the last call, as 16 kHz mono.
    fn read(&mut self) -> Result<Vec<i16>, String> {
        let _ = self.event.wait_for_event(TICK_MS); // a timeout is a quiet app
        let trace = log::log_enabled!(log::Level::Debug);
        loop {
            let frames = self.capture.get_next_packet_size().map_err(|e| e.to_string())?.unwrap_or(0);
            if frames == 0 {
                break;
            }
            let info = self.capture.read_from_device_to_deque(&mut self.raw).map_err(|e| e.to_string())?;
            if trace {
                let now_us = self.clock.elapsed().as_micros() as u64;
                if let Some(gap) = self.timing.packet(now_us, frames, info.timestamp, info.flags.silent, info.flags.data_discontinuity) {
                    log::debug!(
                        "Them capture: {gap} ms since the last packet ({frames} frames now, silent={}, discontinuity={})",
                        info.flags.silent,
                        info.flags.data_discontinuity
                    );
                }
            }
        }
        if trace && self.last_report.elapsed() >= TIMING_REPORT_EVERY {
            self.last_report = Instant::now();
            let r = self.timing.take_report();
            log::debug!(
                "Them capture: {} packets, {} frames, longest wait {} ms, {} silent, {} discontinuities, worst lateness against the device clock {} ms",
                r.packets, r.frames, r.max_gap_ms, r.silent, r.discontinuities, r.lateness_spread_ms
            );
        }
        if self.raw.is_empty() {
            return Ok(Vec::new());
        }
        let bytes = self.raw.make_contiguous();
        let pcm = self.converter.process(bytes);
        self.raw.clear();
        Ok(pcm)
    }
}

fn wall_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64
}

fn call_hint() -> Option<CallHint> {
    crate::meeting_detect::current_call().map(|m| CallHint { app_id: m.app, app_name: m.app_name, exe: m.exe })
}

/// Puts the capture thread in the Windows "Audio" scheduling class (MMCSS), as the
/// system loopback's thread is. A capture thread on normal priority is starved by a
/// busy machine (the speech engines run flat out beside it) and then reads a late
/// packet burst instead of a packet every 10 ms.
struct AudioThreadBoost(Option<windows::Win32::Foundation::HANDLE>);

impl AudioThreadBoost {
    fn new() -> Self {
        use windows::Win32::System::Threading::AvSetMmThreadCharacteristicsW;
        let mut task_index = 0u32;
        // SAFETY: a valid task name and an index to write; the handle is reverted on drop, on this thread.
        match unsafe { AvSetMmThreadCharacteristicsW(windows::core::w!("Audio"), &mut task_index) } {
            Ok(handle) => Self(Some(handle)),
            Err(e) => {
                log::debug!("Them capture: the thread stays on normal priority ({e})");
                Self(None)
            }
        }
    }
}

impl Drop for AudioThreadBoost {
    fn drop(&mut self) {
        if let Some(handle) = self.0.take() {
            // SAFETY: the handle came from AvSetMmThreadCharacteristicsW on this thread.
            let _ = unsafe { windows::Win32::System::Threading::AvRevertMmThreadCharacteristics(handle) };
        }
    }
}

fn run(spec: AppCaptureSpec, stop: Arc<AtomicBool>) {
    use windows::Win32::System::Com::{CoUninitialize};
    let com = wasapi::initialize_mta().is_ok();
    let _boost = AudioThreadBoost::new();
    run_loop(spec, &stop);
    if com {
        // SAFETY: balances the successful initialize_mta above, on this thread.
        unsafe { CoUninitialize() };
    }
}

fn run_loop(spec: AppCaptureSpec, stop: &AtomicBool) {
    let AppCaptureSpec { source, tx, route, report } = spec;
    let mode = source.mode();
    let own_pid = std::process::id();
    let started = Instant::now();
    let now = || started.elapsed().as_millis() as u64;

    let mut attached: Option<Attached> = None;
    let mut clock = SilenceClock::new(now());
    let mut tracker = ActivityTracker::new(now());
    let mut onset = OnsetTrace::new();
    let mut target: Option<(String, String)> = None; // (exe, shown name) of the app we follow
    let mut last_resolve: Option<Instant> = None;
    let mut retry_attach_at: Option<Instant> = None;
    let mut last_status: Option<ThemSourceStatus> = None;
    // Silence on the app being followed asks for one fresh look: another browser may be the one playing.
    let mut looked_again = false;
    let emit = |status: ThemSourceStatus, last: &mut Option<ThemSourceStatus>| {
        if last.as_ref() != Some(&status) {
            *last = Some(status.clone());
            report(status);
        }
    };

    while !stop.load(Ordering::SeqCst) {
        // Who to capture, now.
        if last_resolve.is_none_or(|t| t.elapsed() >= RESOLVE_EVERY) {
            last_resolve = Some(Instant::now());
            let resolve_started = Instant::now();
            let procs = list_processes();
            let active = || playing_pids();
            let resolution = per_app::resolve(&source, &procs, &active, call_hint().as_ref(), own_pid);
            // The capture does not read while it looks the app up: a long look is a stall.
            let looked_ms = resolve_started.elapsed().as_millis();
            if looked_ms >= per_app::PACKET_GAP_LOG_MS as u128 {
                log::debug!("Them capture: looking for the app took {looked_ms} ms (no packets were read meanwhile)");
            }
            let current_pid = attached.as_ref().map(|a| a.pid);
            match (per_app::plan(current_pid, &resolution), &resolution) {
                (Plan::UseAll, Resolution::All { note }) => {
                    if !route.full_is_them() {
                        log::info!("Them: no app to follow ({note:?}); capturing all system audio");
                    }
                    attached = None;
                    target = None;
                    route.set_full_is_them(true);
                    emit(ThemSourceStatus::all(mode, note.clone()), &mut last_status);
                }
                (plan, Resolution::Attach { exe, name, .. }) | (plan, Resolution::Waiting { exe, name }) => {
                    if route.full_is_them() {
                        // Leaving the full loopback: the app's clock starts now.
                        route.set_full_is_them(false);
                        clock.data(now());
                        tracker.reset(now());
                    }
                    if target.as_ref().map(|t| &t.0) != Some(exe) {
                        tracker.reset(now());
                    }
                    target = Some((exe.clone(), name.clone()));
                    match plan {
                        Plan::Attach(pid) => {
                            attached = None; // the old process is gone or replaced
                            looked_again = false;
                            if retry_attach_at.is_none_or(|t| Instant::now() >= t) {
                                match attach(pid) {
                                    Ok(a) => {
                                        log::info!("Them: capturing {name} ({exe}, pid {pid}) with its process tree");
                                        attached = Some(a);
                                        retry_attach_at = None;
                                        tracker.reset(now());
                                        clock.data(now());
                                    }
                                    Err(e) => {
                                        log::warn!("Them: couldn't capture {name} (pid {pid}): {e}");
                                        retry_attach_at = Some(Instant::now() + ATTACH_RETRY);
                                    }
                                }
                            }
                        }
                        Plan::Detach => {
                            if attached.take().is_some() {
                                log::info!("Them: {name} closed");
                            }
                        }
                        Plan::Keep | Plan::UseAll => {}
                    }
                }
                _ => {}
            }
        }

        // What the app sent.
        let app_route = !route.full_is_them();
        if let Some(a) = attached.as_mut() {
            match a.read() {
                Ok(pcm) => {
                    if !pcm.is_empty() && app_route {
                        if per_app::peak(&pcm) > SOUND_THRESHOLD {
                            tracker.sound(now());
                        }
                        clock.data(now());
                        if onset.is_onset(&pcm) {
                            log::debug!("Them capture: sound starts, delivered at wall {} ms epoch", wall_ms());
                        }
                        send(&tx, pcm, AudioSource::System);
                    }
                }
                Err(e) => {
                    log::warn!("Them: capture of the app failed ({e}); looking for it again");
                    attached = None;
                    last_resolve = None;
                }
            }
        } else {
            // Nothing to read: keep the loop's pace.
            std::thread::sleep(Duration::from_millis(TICK_MS as u64));
        }

        if app_route {
            // Silence by the clock while the app sends nothing.
            let owed = clock.due(now());
            if owed > 0 {
                send(&tx, vec![0i16; owed], AudioSource::System);
            }
            if let Some((exe, name)) = &target {
                if let Some(flow) = tracker.update(now(), attached.is_some()) {
                    if flow == Flow::Audio {
                        looked_again = false;
                    }
                    if flow == Flow::Silent && !looked_again && matches!(source, ThemAudioSource::CallAppAuto) {
                        looked_again = true;
                        last_resolve = None;
                    }
                    let state = match flow {
                        Flow::Audio => "capturing",
                        Flow::Silent => "no_audio",
                        Flow::Closed => "closed",
                    };
                    emit(ThemSourceStatus::app(mode, state, name, exe), &mut last_status);
                } else if last_status.as_ref().is_none_or(|s| s.state == "all" || s.exe.as_deref() != Some(exe.as_str())) {
                    emit(ThemSourceStatus::app(mode, "capturing", name, exe), &mut last_status);
                }
            }
        }
    }
}

fn send(tx: &mpsc::Sender<AudioChunk>, pcm: Vec<i16>, source: AudioSource) {
    let chunk = AudioChunk { pcm_data: pcm, source, timestamp_ms: wall_ms(), is_speech: false };
    // A full channel drops the chunk, as the other captures do.
    let _ = tx.try_send(chunk);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn this_machine_reports_a_build() {
        assert!(windows_build().is_some_and(|b| b > 10_000));
    }

    #[test]
    fn the_process_list_has_this_process_with_its_parent() {
        let procs = list_processes();
        let me = procs.iter().find(|p| p.pid == std::process::id()).expect("own process listed");
        assert!(me.exe.ends_with(".exe"));
        assert!(procs.iter().any(|p| p.pid == me.ppid) || me.ppid != 0);
    }

    #[test]
    fn an_executables_icon_is_a_png() {
        let icon = exe_icon("C:\\Windows\\explorer.exe").expect("explorer has an icon");
        assert!(icon.starts_with("data:image/png;base64,"));
        assert!(icon.len() > 200);
        // Cached: the same answer, no second read.
        assert_eq!(exe_icon("C:\\Windows\\explorer.exe"), Some(icon));
        assert_eq!(exe_icon("C:\\no\\such\\file.exe"), None);
    }

    /// Captures 3 s from the process in `NEXQ_TEST_PID` (with its tree), which should
    /// be playing audio, and checks that sound arrives at 16 kHz.
    /// `NEXQ_TEST_PID=1234 cargo test --lib -- --ignored hardware_process_loopback`
    #[test]
    #[ignore = "needs a process playing audio: set NEXQ_TEST_PID"]
    fn hardware_process_loopback_delivers_16k_from_a_pid() {
        let pid: u32 = std::env::var("NEXQ_TEST_PID").expect("NEXQ_TEST_PID").parse().expect("a pid");
        let _ = wasapi::initialize_mta();
        let mut a = attach(pid).expect("attach to the process");
        let started = Instant::now();
        let (mut samples, mut loudest) = (0usize, 0i16);
        while started.elapsed() < Duration::from_secs(3) {
            let pcm = a.read().expect("read");
            loudest = loudest.max(per_app::peak(&pcm));
            samples += pcm.len();
        }
        eprintln!("pid {pid}: {samples} samples in 3 s, peak {loudest}");
        assert!(samples >= 3 * 14_000, "{samples} samples");
        assert!(loudest > SOUND_THRESHOLD, "the process was silent (peak {loudest})");
    }

    /// The whole thread: follows `NEXQ_TEST_EXE` (e.g. "pwsh.exe") that plays audio,
    /// sends 16 kHz audio as "Them" and reports it is capturing.
    /// `NEXQ_TEST_EXE=pwsh.exe cargo test --lib -- --ignored hardware_app_thread`
    #[test]
    #[ignore = "needs an app playing audio: set NEXQ_TEST_EXE"]
    fn hardware_app_thread_follows_an_exe_and_sends_them_audio() {
        let exe = std::env::var("NEXQ_TEST_EXE").expect("NEXQ_TEST_EXE");
        let (tx, mut rx) = mpsc::channel(512);
        let statuses = Arc::new(Mutex::new(Vec::<ThemSourceStatus>::new()));
        let seen = Arc::clone(&statuses);
        let route = Arc::new(ThemRoute::new(true));
        let capture = spawn(AppCaptureSpec {
            source: ThemAudioSource::app(&exe, None),
            tx,
            route: Arc::clone(&route),
            report: Arc::new(move |s| seen.lock().unwrap().push(s)),
        })
        .expect("spawn");
        let started = Instant::now();
        let (mut samples, mut loudest) = (0usize, 0i16);
        while started.elapsed() < Duration::from_secs(4) {
            while let Ok(chunk) = rx.try_recv() {
                assert_eq!(chunk.source, AudioSource::System);
                samples += chunk.pcm_data.len();
                loudest = loudest.max(per_app::peak(&chunk.pcm_data));
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        capture.join();
        eprintln!("{exe}: {samples} samples in 4 s, peak {loudest}, statuses {:?}", statuses.lock().unwrap());
        assert!(!route.full_is_them(), "the app, not the full loopback, is Them");
        assert!(samples >= 3 * 14_000);
        assert!(loudest > SOUND_THRESHOLD);
        assert!(statuses.lock().unwrap().iter().any(|s| s.state == "capturing" && s.exe.as_deref() == Some(exe.as_str())));
    }
}
