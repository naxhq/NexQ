//! The live level of every app's audio session, for the "One app" meters in Settings.
//!
//! The meter is Windows' own (`IAudioMeterInformation` on the session), so it works with no
//! capture running: before a meeting, during one, and for an app NexQ is not capturing. The
//! device monitor owns one [`SessionMeters`] and emits the result as the `app_levels` event.

#![cfg(target_os = "windows")]

use std::time::{Duration, Instant};

use windows::core::Interface;
use windows::Win32::Media::Audio::{
    eRender, Endpoints::IAudioMeterInformation, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
    MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};

/// How often the output devices are looked at again (a headset plugged in mid-call).
const REFRESH_EVERY: Duration = Duration::from_secs(2);

/// Reads the peak of every session on every output device. Create it and use it on one thread
/// that has initialized COM.
pub struct SessionMeters {
    managers: Vec<IAudioSessionManager2>,
    refreshed: Option<Instant>,
}

impl Default for SessionMeters {
    fn default() -> Self {
        Self::new()
    }
}

impl SessionMeters {
    pub fn new() -> Self {
        Self { managers: Vec::new(), refreshed: None }
    }

    fn refresh(&mut self) {
        self.refreshed = Some(Instant::now());
        self.managers.clear();
        // SAFETY: plain COM calls on the caller's COM-initialized thread; each interface is released on drop.
        unsafe {
            let Ok(enumerator) = CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL) else {
                return;
            };
            let Ok(devices) = enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) else {
                return;
            };
            for i in 0..devices.GetCount().unwrap_or(0) {
                let Ok(device) = devices.Item(i) else { continue };
                if let Ok(manager) = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) {
                    self.managers.push(manager);
                }
            }
        }
    }

    /// One reading: `(pid, peak 0 to 1)` for every session of every output device.
    pub fn read(&mut self) -> Vec<(u32, f32)> {
        if self.refreshed.is_none_or(|t| t.elapsed() >= REFRESH_EVERY) {
            self.refresh();
        }
        let mut readings = Vec::new();
        // SAFETY: the interfaces belong to this thread's COM apartment and are used only here.
        unsafe {
            for manager in &self.managers {
                let Ok(sessions) = manager.GetSessionEnumerator() else { continue };
                for j in 0..sessions.GetCount().unwrap_or(0) {
                    let Ok(control) = sessions.GetSession(j) else { continue };
                    let Ok(control2) = control.cast::<IAudioSessionControl2>() else { continue };
                    let pid = control2.GetProcessId().unwrap_or(0);
                    if pid == 0 {
                        continue; // system sounds
                    }
                    let Ok(meter) = control.cast::<IAudioMeterInformation>() else { continue };
                    readings.push((pid, meter.GetPeakValue().unwrap_or(0.0)));
                }
            }
        }
        readings
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};

    /// Reads this machine's sessions: no hardware is required to have any, only that reading is safe.
    #[test]
    fn reading_the_meters_never_fails_and_stays_in_range() {
        // SAFETY: balanced with CoUninitialize below; S_FALSE (already initialized) is fine.
        unsafe {
            let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
            let mut meters = SessionMeters::new();
            for (pid, level) in meters.read() {
                assert!(pid != 0);
                assert!((0.0..=1.0).contains(&level), "{pid}: {level}");
            }
            if hr.is_ok() {
                CoUninitialize();
            }
        }
    }
}
