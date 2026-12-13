//! Linux: which apps are recording from a microphone (PipeWire), and the
//! titles of their windows (X11, which also covers XWayland windows, and KWin
//! on KDE Plasma under Wayland).
//!
//! PipeWire is the audio server of every current desktop (PulseAudio apps go
//! through pipewire-pulse), and NexQ already links its client library for
//! capture. A background thread keeps a PipeWire connection and follows the
//! recording streams as they come and go; a check only reads that list. A
//! stream counts while it is running (a paused/corked one doesn't), like an
//! active audio session on Windows. Level meters (pavucontrol) and recordings
//! of an output (another app's loopback) aren't microphones and are skipped.
//!
//! Window titles: GNOME under Wayland gives apps no way to read other
//! windows' titles, so there only XWayland windows have one (desktop call
//! apps are, browsers usually aren't).

use std::collections::HashMap;
use std::sync::{Mutex, Once, PoisonError};
use std::time::Duration;

use super::rules::WindowInfo;

/// A recording stream, as PipeWire describes it.
#[derive(Debug, Clone, Default, PartialEq)]
struct Stream {
    /// Lowercase file name of the recording program ("zoom", "chrome").
    binary: Option<String>,
    pid: Option<u32>,
    running: bool,
    /// Whether it records a microphone at all (not a meter, not an output).
    is_mic: bool,
    /// The PipeWire client that made it: native PipeWire apps describe the
    /// program there, not on the stream.
    client: Option<u32>,
    /// The stream's name. Firefox names it after the tab that holds the
    /// microphone ("Meet - abc-defg-hij"), which needs no window title.
    name: Option<String>,
}

/// A PipeWire client (a connected program).
#[derive(Debug, Clone, Default, PartialEq)]
struct Client {
    binary: Option<String>,
    pid: Option<u32>,
}

#[derive(Debug, Default)]
struct Graph {
    streams: HashMap<u32, Stream>,
    clients: HashMap<u32, Client>,
}

impl Graph {
    /// A stream's program and pid, from the stream or else its client.
    fn program(&self, stream: &Stream) -> (Option<String>, Option<u32>) {
        let client = stream.client.and_then(|id| self.clients.get(&id));
        let pid = stream.pid.or_else(|| client.and_then(|c| c.pid));
        let binary = stream
            .binary
            .clone()
            .or_else(|| client.and_then(|c| c.binary.clone()))
            .or_else(|| pid.and_then(exe_of_pid));
        (binary, pid)
    }

    /// The names of the running microphone streams, as titles of their
    /// programs' windows (a browser tab's, for Firefox), not `own_pid`'s.
    fn stream_titles(&self, own_pid: u32) -> Vec<WindowInfo> {
        let mut out = Vec::new();
        for stream in self.streams.values().filter(|s| s.running && s.is_mic) {
            let Some(title) = stream.name.as_ref().filter(|n| !n.trim().is_empty()) else { continue };
            let (binary, pid) = self.program(stream);
            if pid == Some(own_pid) {
                continue;
            }
            if let Some(exe) = binary {
                out.push(WindowInfo { exe, title: title.clone(), class: STREAM_CLASS.to_string() });
            }
        }
        out
    }

    /// Lowercase program names of the running microphone streams, not `own_pid`'s.
    fn recording(&self, own_pid: u32) -> Vec<String> {
        let mut exes: Vec<String> = Vec::new();
        for stream in self.streams.values().filter(|s| s.running && s.is_mic) {
            let (binary, pid) = self.program(stream);
            if pid == Some(own_pid) {
                continue;
            }
            if let Some(exe) = binary {
                if !exes.contains(&exe) {
                    exes.push(exe);
                }
            }
        }
        exes
    }
}

/// The `class` of a title that comes from a recording stream, not a window.
const STREAM_CLASS: &str = "pipewire-stream";

/// `None` until the monitor is connected (and again while it reconnects).
static GRAPH: Mutex<Option<Graph>> = Mutex::new(None);

/// Lowercase executable names of processes recording from a microphone now,
/// excluding NexQ itself.
pub fn capturing_processes() -> Vec<String> {
    monitor::ensure_started();
    GRAPH.lock().unwrap_or_else(PoisonError::into_inner).as_ref().map(|g| g.recording(std::process::id())).unwrap_or_default()
}

/// Whether PipeWire answered: without it nothing can be detected.
pub fn available() -> bool {
    monitor::ensure_started();
    // The first connection takes a moment: give it that, once.
    for _ in 0..20 {
        if GRAPH.lock().unwrap_or_else(PoisonError::into_inner).is_some() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    false
}

/// Whether a recording stream with these properties records a microphone:
/// not a level meter, not a recording of an output, not a NexQ stream.
fn is_mic_stream(prop: impl Fn(&str) -> Option<String>) -> bool {
    let yes = |key: &str| prop(key).is_some_and(|v| v == "true" || v == "1");
    if yes("stream.monitor") || yes("stream.capture.sink") {
        return false;
    }
    // pavucontrol's meters
    if prop("resample.peaks").is_some_and(|v| v == "true") || prop("media.name").is_some_and(|n| n == "Peak detect") {
        return false;
    }
    // Pointed at an output's monitor ("alsa_output….monitor").
    if prop("target.object").or_else(|| prop("node.target")).is_some_and(|t| t.ends_with(".monitor")) {
        return false;
    }
    true
}

/// The program's file name from its properties: `application.process.binary`
/// (what pipewire-pulse and libpipewire set), lowercase, without a path.
fn binary_of(prop: impl Fn(&str) -> Option<String>) -> Option<String> {
    let raw = prop("application.process.binary")?;
    let name = raw.rsplit('/').next().unwrap_or(&raw).trim();
    (!name.is_empty()).then(|| name.to_lowercase())
}

/// The lowercase file name of a running process's executable (`/proc/<pid>/exe`).
pub fn exe_of_pid(pid: u32) -> Option<String> {
    let path = std::fs::read_link(format!("/proc/{pid}/exe")).ok()?;
    let name = path.file_name()?.to_string_lossy();
    // A replaced binary reads "chrome (deleted)" until the app restarts.
    let name = name.strip_suffix(" (deleted)").unwrap_or(&name);
    Some(name.to_lowercase())
}

mod monitor {
    use super::*;
    use pipewire as pw;
    use pw::types::ObjectType;
    use std::cell::RefCell;
    use std::rc::Rc;

    pub fn ensure_started() {
        static START: Once = Once::new();
        START.call_once(|| {
            let spawned = std::thread::Builder::new().name("meeting-detect-pw".into()).spawn(|| loop {
                match run() {
                    Ok(()) => log::info!("Meeting detection: PipeWire connection ended; reconnecting"),
                    Err(e) => log::debug!("Meeting detection: PipeWire unavailable ({e}); retrying"),
                }
                *GRAPH.lock().unwrap_or_else(PoisonError::into_inner) = None;
                std::thread::sleep(Duration::from_secs(10));
            });
            if let Err(e) = spawned {
                log::warn!("Meeting detection: couldn't start the PipeWire monitor: {e}");
            }
        });
    }

    fn props_of(dict: Option<&pw::spa::utils::dict::DictRef>) -> impl Fn(&str) -> Option<String> + '_ {
        move |key| dict.and_then(|d| d.get(key)).map(str::to_string)
    }

    /// Follow PipeWire's recording streams until the connection ends.
    fn run() -> Result<(), pw::Error> {
        pw::init();
        let main_loop = pw::main_loop::MainLoopRc::new(None)?;
        let context = pw::context::ContextRc::new(&main_loop, None)?;
        let core = context.connect_rc(None)?;
        let quit = main_loop.downgrade();
        let _core_listener = core
            .add_listener_local()
            .error(move |id, _seq, _res, message| {
                // id 0 is the connection itself: it's gone.
                if id == 0 {
                    log::debug!("Meeting detection: PipeWire error: {message}");
                    if let Some(main_loop) = quit.upgrade() {
                        main_loop.quit();
                    }
                }
            })
            .register();
        let registry = core.get_registry_rc()?;
        *GRAPH.lock().unwrap_or_else(PoisonError::into_inner) = Some(Graph::default());

        // Bound objects and their listeners stay alive here until the object goes.
        let bound: Rc<RefCell<HashMap<u32, Box<dyn std::any::Any>>>> = Rc::default();
        let weak_registry = registry.downgrade();
        let on_add = bound.clone();
        let _registry_listener = registry
            .add_listener_local()
            .global(move |global| {
                if global.type_ == ObjectType::Client {
                    let Some(registry) = weak_registry.upgrade() else { return };
                    let Ok(client) = registry.bind::<pw::client::Client, _>(global) else { return };
                    let id = global.id;
                    let listener = client
                        .add_listener_local()
                        .info(move |info| {
                            let props = props_of(info.props());
                            let pid = props("application.process.id")
                                .or_else(|| props("pipewire.sec.pid"))
                                .and_then(|p| p.parse().ok());
                            with_graph(|g| {
                                g.clients.insert(id, Client { binary: binary_of(&props), pid });
                            });
                        })
                        .register();
                    on_add.borrow_mut().insert(id, Box::new((client, listener)));
                    return;
                }
                if global.type_ != ObjectType::Node {
                    return;
                }
                let props = props_of(global.props);
                if props("media.class").as_deref() != Some("Stream/Input/Audio") {
                    return;
                }
                let Some(registry) = weak_registry.upgrade() else { return };
                let node: pw::node::Node = match registry.bind(global) {
                    Ok(node) => node,
                    Err(e) => {
                        log::debug!("Meeting detection: couldn't follow a PipeWire stream: {e}");
                        return;
                    }
                };
                let id = global.id;
                with_graph(|g| {
                    g.streams.insert(id, Stream { is_mic: is_mic_stream(&props), binary: binary_of(&props), ..Stream::default() });
                });
                let listener = node
                    .add_listener_local()
                    .info(move |info| {
                        let running = matches!(info.state(), pw::node::NodeState::Running);
                        let props = props_of(info.props());
                        with_graph(|g| {
                            let stream = g.streams.entry(id).or_default();
                            stream.running = running;
                            // The node's own properties are complete (the global's are a subset).
                            if info.props().is_some() {
                                stream.is_mic = is_mic_stream(&props);
                                stream.binary = binary_of(&props).or(stream.binary.take());
                                stream.pid = props("application.process.id").and_then(|p| p.parse().ok()).or(stream.pid);
                                stream.client = props("client.id").and_then(|c| c.parse().ok()).or(stream.client);
                                stream.name = props("media.name").or(stream.name.take());
                            }
                        });
                    })
                    .register();
                on_add.borrow_mut().insert(id, Box::new((node, listener)));
            })
            .global_remove(move |id| {
                bound.borrow_mut().remove(&id);
                with_graph(|g| {
                    g.streams.remove(&id);
                    g.clients.remove(&id);
                });
            })
            .register();

        main_loop.run();
        Ok(())
    }

    fn with_graph(f: impl FnOnce(&mut Graph)) {
        if let Some(graph) = GRAPH.lock().unwrap_or_else(PoisonError::into_inner).as_mut() {
            f(graph);
        }
    }
}

/// Visible top-level windows with a title: X11 (and XWayland) windows, plus
/// KWin's own list on KDE Plasma under Wayland. The names of the recording
/// streams count as titles too: Firefox names its stream after the tab.
pub fn visible_windows() -> Vec<WindowInfo> {
    let mut windows = GRAPH
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .as_ref()
        .map(|g| g.stream_titles(std::process::id()))
        .unwrap_or_default();
    windows.extend(x11::windows());
    if matches!(crate::linux_capture::desktop(), crate::linux_capture::Desktop::KdeWayland { .. }) {
        match kwin::windows() {
            Ok(native) => {
                for w in native {
                    if !windows.iter().any(|x| x.exe == w.exe && x.title == w.title) {
                        windows.push(w);
                    }
                }
            }
            Err(e) => log::debug!("Meeting detection: KWin window list unavailable: {e}"),
        }
    }
    windows
}

mod x11 {
    use super::*;
    use x11rb::connection::Connection;
    use x11rb::protocol::xproto::{Atom, AtomEnum, ConnectionExt, Window};

    /// Every window the window manager lists, with its title and program.
    /// Empty without an X server (a pure Wayland session without XWayland).
    pub fn windows() -> Vec<WindowInfo> {
        if std::env::var_os("DISPLAY").is_none() {
            return Vec::new();
        }
        match list() {
            Ok(w) => w,
            Err(e) => {
                log::debug!("Meeting detection: X11 window list unavailable: {e}");
                Vec::new()
            }
        }
    }

    fn list() -> Result<Vec<WindowInfo>, Box<dyn std::error::Error>> {
        let (conn, screen) = x11rb::connect(None)?;
        let root = conn.setup().roots[screen].root;
        let atom = |name: &str| -> Result<Atom, Box<dyn std::error::Error>> {
            Ok(conn.intern_atom(false, name.as_bytes())?.reply()?.atom)
        };
        let client_list = atom("_NET_CLIENT_LIST")?;
        let net_wm_name = atom("_NET_WM_NAME")?;
        let net_wm_pid = atom("_NET_WM_PID")?;
        let utf8 = atom("UTF8_STRING")?;

        let windows: Vec<Window> = conn
            .get_property(false, root, client_list, AtomEnum::WINDOW, 0, 4096)?
            .reply()?
            .value32()
            .map(|v| v.collect())
            .unwrap_or_default();
        let mut exe_by_pid: HashMap<u32, Option<String>> = HashMap::new();
        let mut out = Vec::new();
        for window in windows {
            // Ask for all three at once, then read the answers.
            let name = conn.get_property(false, window, net_wm_name, utf8, 0, 1024)?;
            let legacy = conn.get_property(false, window, AtomEnum::WM_NAME, AtomEnum::STRING, 0, 1024)?;
            let pid = conn.get_property(false, window, net_wm_pid, AtomEnum::CARDINAL, 0, 1)?;
            let class = conn.get_property(false, window, AtomEnum::WM_CLASS, AtomEnum::STRING, 0, 256)?;
            let mut title = name.reply().map(|r| String::from_utf8_lossy(&r.value).into_owned()).unwrap_or_default();
            if title.is_empty() {
                title = legacy.reply().map(|r| String::from_utf8_lossy(&r.value).into_owned()).unwrap_or_default();
            }
            let pid = pid.reply().ok().and_then(|r| r.value32().and_then(|mut v| v.next()));
            // WM_CLASS is "instance\0Class\0".
            let class = class
                .reply()
                .map(|r| String::from_utf8_lossy(&r.value).split('\0').nth(1).unwrap_or("").to_string())
                .unwrap_or_default();
            if title.trim().is_empty() {
                continue;
            }
            let Some(pid) = pid else { continue };
            if let Some(exe) = exe_by_pid.entry(pid).or_insert_with(|| exe_of_pid(pid)).clone() {
                out.push(WindowInfo { exe, title, class });
            }
        }
        Ok(out)
    }
}

/// KWin (KDE Plasma) lists every window, Wayland ones included, to its
/// scripts. A short script sends the list back over D-Bus to a connection
/// opened for that, then is unloaded.
mod kwin {
    use super::*;
    use dbus::blocking::Connection;
    use dbus::channel::MatchingReceiver;
    use dbus::message::MatchRule;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;

    const SCRIPT_NAME: &str = "nexq-meeting-detect-windows";
    const INTERFACE: &str = "org.nexq.MeetingDetect";
    const TIMEOUT: Duration = Duration::from_secs(2);

    /// The script: every normal window's pid, title and class, one per line,
    /// fields separated by a tab (neither appears in them after cleaning).
    pub fn script(destination: &str) -> String {
        format!(
            "// NexQ: meeting detection reads window titles.\n\
             const clean = (s) => String(s || \"\").replace(/[\\t\\n\\r]/g, \" \");\n\
             const lines = workspace.windowList()\n\
             \x20   .filter((w) => w.normalWindow && w.pid > 0)\n\
             \x20   .map((w) => [w.pid, clean(w.caption), clean(w.resourceClass)].join(\"\\t\"));\n\
             callDBus({destination:?}, \"/\", \"{INTERFACE}\", \"Windows\", lines.join(\"\\n\"));\n"
        )
    }

    /// `pid\ttitle\tclass` lines into windows of their programs.
    pub fn parse(report: &str, exe_of: impl Fn(u32) -> Option<String>) -> Vec<WindowInfo> {
        let mut exe_by_pid: HashMap<u32, Option<String>> = HashMap::new();
        report
            .lines()
            .filter_map(|line| {
                let mut fields = line.splitn(3, '\t');
                let pid: u32 = fields.next()?.trim().parse().ok()?;
                let title = fields.next()?.to_string();
                let class = fields.next().unwrap_or("").to_string();
                if title.trim().is_empty() {
                    return None;
                }
                let exe = exe_by_pid.entry(pid).or_insert_with(|| exe_of(pid)).clone()?;
                Some(WindowInfo { exe, title, class })
            })
            .collect()
    }

    pub fn windows() -> Result<Vec<WindowInfo>, String> {
        let conn = Connection::new_session().map_err(|e| format!("no session bus: {e}"))?;
        let me = conn.unique_name().to_string();
        let report: Arc<Mutex<Option<String>>> = Arc::default();
        let done = Arc::new(AtomicBool::new(false));
        let (got, flag) = (report.clone(), done.clone());
        let mut rule = MatchRule::new_method_call();
        rule.interface = Some(INTERFACE.into());
        conn.start_receive(
            rule,
            Box::new(move |msg, conn| {
                if let Ok(text) = msg.read1::<String>() {
                    *got.lock().unwrap_or_else(PoisonError::into_inner) = Some(text);
                }
                flag.store(true, Ordering::SeqCst);
                use dbus::channel::Sender;
                let _ = conn.send(msg.method_return());
                true
            }),
        );

        let dir = std::env::var_os("XDG_RUNTIME_DIR")
            .filter(|d| std::path::Path::new(d).is_dir())
            .map(std::path::PathBuf::from)
            .unwrap_or_else(std::env::temp_dir);
        let path = dir.join(format!("{SCRIPT_NAME}-{}.js", std::process::id()));
        std::fs::write(&path, script(&me)).map_err(|e| format!("couldn't write the KWin script: {e}"))?;
        let scripting = conn.with_proxy("org.kde.KWin", "/Scripting", TIMEOUT);
        let call = |e: dbus::Error| format!("KWin scripting failed: {e}");
        let _: (bool,) = scripting.method_call("org.kde.kwin.Scripting", "unloadScript", (SCRIPT_NAME,)).map_err(call)?;
        let (id,): (i32,) = scripting
            .method_call("org.kde.kwin.Scripting", "loadScript", (path.to_string_lossy().as_ref(), SCRIPT_NAME))
            .map_err(call)?;
        if id < 0 {
            return Err("KWin refused the script".to_string());
        }
        let _: () = scripting.method_call("org.kde.kwin.Scripting", "start", ()).map_err(call)?;
        let deadline = std::time::Instant::now() + Duration::from_millis(800);
        while !done.load(Ordering::SeqCst) && std::time::Instant::now() < deadline {
            conn.process(Duration::from_millis(50)).map_err(|e| e.to_string())?;
        }
        let _: Result<(bool,), _> = scripting.method_call("org.kde.kwin.Scripting", "unloadScript", (SCRIPT_NAME,));
        let _ = std::fs::remove_file(&path);
        let report = report.lock().unwrap_or_else(PoisonError::into_inner).take();
        report.map(|r| parse(&r, exe_of_pid)).ok_or_else(|| "KWin's script didn't answer".to_string())
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn the_script_reports_to_the_connection_that_asked() {
            let s = script(":1.42");
            assert!(s.contains("callDBus(\":1.42\", \"/\", \"org.nexq.MeetingDetect\", \"Windows\""));
            assert!(s.contains("w.normalWindow"));
        }

        #[test]
        fn the_report_becomes_windows_of_their_programs() {
            let report = "100\tMeet - abc-defg-hij — Mozilla Firefox\tfirefox\n200\t\tzoom\n300\tZoom Meeting\tzoom\nbad line\n";
            let exe = |pid: u32| match pid {
                100 => Some("firefox".to_string()),
                300 => Some("zoom".to_string()),
                _ => None,
            };
            let windows = parse(report, exe);
            assert_eq!(windows.len(), 2);
            assert_eq!((windows[0].exe.as_str(), windows[0].title.as_str()), ("firefox", "Meet - abc-defg-hij — Mozilla Firefox"));
            assert_eq!(windows[1].class, "zoom");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn props<'a>(pairs: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
        move |key| pairs.iter().find(|(k, _)| *k == key).map(|(_, v)| v.to_string())
    }

    #[test]
    fn a_microphone_stream_counts_and_meters_and_loopbacks_do_not() {
        assert!(is_mic_stream(props(&[("application.process.binary", "zoom")])));
        assert!(!is_mic_stream(props(&[("stream.monitor", "true")])));
        assert!(!is_mic_stream(props(&[("stream.capture.sink", "true")])));
        assert!(!is_mic_stream(props(&[("resample.peaks", "true")])));
        assert!(!is_mic_stream(props(&[("media.name", "Peak detect")])));
        assert!(!is_mic_stream(props(&[("target.object", "alsa_output.pci-0000_00_1f.3.analog-stereo.monitor")])));
        assert!(is_mic_stream(props(&[("target.object", "alsa_input.usb-mic")])));
    }

    #[test]
    fn the_binary_is_a_lowercase_file_name() {
        assert_eq!(binary_of(props(&[("application.process.binary", "Discord")])).as_deref(), Some("discord"));
        assert_eq!(binary_of(props(&[("application.process.binary", "/opt/zoom/zoom")])).as_deref(), Some("zoom"));
        assert_eq!(binary_of(props(&[])), None);
        assert_eq!(binary_of(props(&[("application.process.binary", " ")])), None);
    }

    #[test]
    fn a_running_mic_stream_names_its_program_from_itself_or_its_client() {
        let mut g = Graph::default();
        g.clients.insert(7, Client { binary: Some("pw-cat".into()), pid: Some(70) });
        g.clients.insert(8, Client { binary: Some("nexq".into()), pid: Some(1) });
        let stream = |binary: Option<&str>, client, running, is_mic| Stream {
            binary: binary.map(str::to_string),
            pid: None,
            running,
            is_mic,
            client: Some(client),
            name: Some("Meet - abc-defg-hij".into()),
        };
        g.streams.insert(1, stream(Some("zoom"), 9, true, true));
        g.streams.insert(2, stream(None, 7, true, true));
        g.streams.insert(3, stream(Some("chrome"), 9, false, true)); // paused
        g.streams.insert(4, stream(Some("pavucontrol"), 9, true, false)); // a meter
        g.streams.insert(5, stream(None, 8, true, true)); // NexQ itself
        let mut seen = g.recording(1);
        seen.sort();
        assert_eq!(seen, ["pw-cat", "zoom"]);
        // Their names are titles of their programs (NexQ's own and stopped ones aren't).
        let mut titled: Vec<String> = g.stream_titles(1).into_iter().map(|w| w.exe).collect();
        titled.sort();
        assert_eq!(titled, ["pw-cat", "zoom"]);
    }

    #[test]
    fn this_process_has_an_executable() {
        assert!(exe_of_pid(std::process::id()).is_some());
    }

    /// Live probe of this machine: `cargo test --lib probe_linux::tests::live_probe -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn live_probe() {
        assert!(available(), "no PipeWire");
        std::thread::sleep(Duration::from_millis(300));
        println!("capturing: {:?}", capturing_processes());
        println!("graph: {:#?}", GRAPH.lock().unwrap().as_ref().map(|g| &g.streams));
        let t = std::time::Instant::now();
        let windows = visible_windows();
        println!("windows ({:?}):", t.elapsed());
        for w in windows.iter().take(40) {
            println!("{:<22} {:<28} {}", w.exe, w.class, w.title);
        }
    }
}
