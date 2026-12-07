// Sub-PRD 3: Audio device enumeration and monitoring

use cpal::traits::{DeviceTrait, HostTrait};

use super::{AudioDevice, AudioDeviceList};

/// Display name of a cpal device (the friendly name on Windows). Device IDs
/// saved in settings are these names, so keep them stable across cpal upgrades.
pub fn device_name(device: &cpal::Device) -> Result<String, cpal::Error> {
    device.description().map(|d| d.name().to_string())
}

/// Which list a device belongs in. Most hosts list devices as they are, but
/// PipeWire (Linux) also lists every output (sink) as input-capable, so that an
/// input stream can record what plays to it, adds `default_*` placeholders, and
/// lists other apps' playback and recording streams. A sound card's speaker and
/// mic often share one name there, and devices are saved and found by name, so
/// a "microphone" could open the speaker and record what plays (silence in a
/// room). Under PipeWire the microphones are the input-only devices and the
/// outputs are the sinks. The cost: a "Pro Audio" duplex node, rare, is offered
/// as an output only.
fn belongs_in_list(pipewire: bool, name: &str, direction: cpal::DeviceDirection, input: bool) -> bool {
    if !pipewire {
        return true;
    }
    if matches!(name, "default_input" | "default_output" | "default_sink") {
        return false;
    }
    match direction {
        cpal::DeviceDirection::Input => input,
        // Sinks; an input stream on one records what plays to it.
        cpal::DeviceDirection::Duplex => !input,
        // Other apps' playback streams: nothing to record from.
        _ => false,
    }
}

/// Whether `host` is PipeWire, which `belongs_in_list` sorts.
fn is_pipewire(host: &cpal::Host) -> bool {
    #[cfg(target_os = "linux")]
    {
        host.id() == cpal::HostId::PipeWire
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = host;
        false
    }
}

/// `device`'s name if it belongs in the input (`input`) or output list.
fn listed_name(device: &cpal::Device, pipewire: bool, input: bool) -> Result<Option<String>, cpal::Error> {
    let description = device.description()?;
    let name = description.name().to_string();
    Ok(belongs_in_list(pipewire, &name, description.direction(), input).then_some(name))
}

/// Enumerate all available audio input and output devices.
/// Returns an AudioDeviceList with input devices (microphones) and
/// output devices (speakers/headphones, relevant for system audio loopback).
pub fn enumerate_devices() -> Result<AudioDeviceList, String> {
    let host = cpal::default_host();
    let pipewire = is_pipewire(&host);

    // Get default devices for marking
    let default_input_name = host
        .default_input_device()
        .and_then(|d| device_name(&d).ok());

    let default_output_name = host
        .default_output_device()
        .and_then(|d| device_name(&d).ok());

    // Enumerate input devices
    let mut inputs = Vec::new();
    match host.input_devices() {
        Ok(devices) => {
            for device in devices {
                let name = match listed_name(&device, pipewire, true) {
                    Ok(Some(n)) => n,
                    Ok(None) => continue,
                    Err(e) => {
                        log::warn!("Failed to get input device name: {}", e);
                        continue;
                    }
                };

                let is_default = default_input_name
                    .as_ref()
                    .map(|d| d == &name)
                    .unwrap_or(false);

                inputs.push(AudioDevice {
                    id: name.clone(),
                    name: name.clone(),
                    is_input: true,
                    is_default,
                });
            }
        }
        Err(e) => {
            log::warn!("Failed to enumerate input devices: {}", e);
        }
    }

    // Enumerate output devices
    let mut outputs = Vec::new();
    match host.output_devices() {
        Ok(devices) => {
            for device in devices {
                let name = match listed_name(&device, pipewire, false) {
                    Ok(Some(n)) => n,
                    Ok(None) => continue,
                    Err(e) => {
                        log::warn!("Failed to get output device name: {}", e);
                        continue;
                    }
                };

                let is_default = default_output_name
                    .as_ref()
                    .map(|d| d == &name)
                    .unwrap_or(false);

                outputs.push(AudioDevice {
                    id: name.clone(),
                    name: name.clone(),
                    is_input: false,
                    is_default,
                });
            }
        }
        Err(e) => {
            log::warn!("Failed to enumerate output devices: {}", e);
        }
    }

    log::info!(
        "Enumerated {} input and {} output devices",
        inputs.len(),
        outputs.len()
    );

    Ok(AudioDeviceList { inputs, outputs })
}

/// Find a cpal input device by its name/ID.
/// If device_id is "default" or empty, returns the default input device.
pub fn find_input_device(device_id: &str) -> Result<cpal::Device, String> {
    let host = cpal::default_host();

    if device_id.is_empty() || device_id == "default" {
        return host
            .default_input_device()
            .ok_or_else(|| "No default input device available".to_string());
    }

    let pipewire = is_pipewire(&host);
    let devices = host
        .input_devices()
        .map_err(|e| format!("Failed to enumerate input devices: {}", e))?;

    for device in devices {
        if let Ok(Some(name)) = listed_name(&device, pipewire, true) {
            if name == device_id {
                return Ok(device);
            }
        }
    }

    Err(format!("Input device '{}' not found", device_id))
}

/// Find a cpal output device by its name/ID.
/// If device_id is "default" or empty, returns the default output device.
pub fn find_output_device(device_id: &str) -> Result<cpal::Device, String> {
    let host = cpal::default_host();

    if device_id.is_empty() || device_id == "default" {
        return host
            .default_output_device()
            .ok_or_else(|| "No default output device available".to_string());
    }

    let pipewire = is_pipewire(&host);
    let devices = host
        .output_devices()
        .map_err(|e| format!("Failed to enumerate output devices: {}", e))?;

    for device in devices {
        if let Ok(Some(name)) = listed_name(&device, pipewire, false) {
            if name == device_id {
                return Ok(device);
            }
        }
    }

    Err(format!("Output device '{}' not found", device_id))
}

/// Test whether an audio device can be opened successfully.
/// Returns Ok(true) if the device works, Ok(false) or Err if not.
pub fn test_device(device_id: &str) -> Result<bool, String> {
    // Try as input device first
    if let Ok(device) = find_input_device(device_id) {
        match device.default_input_config() {
            Ok(config) => {
                log::info!("Input device '{}' supports config: {:?}", device_id, config);
                return Ok(true);
            }
            Err(e) => {
                log::warn!("Input device '{}' config error: {}", device_id, e);
            }
        }
    }

    // Then try as output device
    if let Ok(device) = find_output_device(device_id) {
        match device.default_output_config() {
            Ok(config) => {
                log::info!("Output device '{}' supports config: {:?}", device_id, config);
                return Ok(true);
            }
            Err(e) => {
                log::warn!("Output device '{}' config error: {}", device_id, e);
            }
        }
    }

    Ok(false)
}

/// Check the requested direction without falling back to the other direction
/// when both sides use the same OS label (including "default").
pub fn test_device_direction(device_id: &str, is_input: bool) -> bool {
    if is_input {
        find_input_device(device_id).is_ok_and(|device| device.default_input_config().is_ok())
    } else {
        find_output_device(device_id).is_ok_and(|device| device.default_output_config().is_ok())
    }
}

#[cfg(test)]
mod tests {
    use super::belongs_in_list;
    use cpal::DeviceDirection::{Duplex, Input, Output};

    #[test]
    fn other_hosts_list_every_device_as_it_is() {
        for direction in [Input, Output, Duplex] {
            assert!(belongs_in_list(false, "Built-in Audio Analog Stereo", direction, true));
            assert!(belongs_in_list(false, "Built-in Audio Analog Stereo", direction, false));
        }
    }

    /// A card's speaker (a duplex sink) and mic (an input source) share a name:
    /// the mic list has only the mic, the output list only the speaker.
    #[test]
    fn under_pipewire_a_speaker_is_never_a_microphone() {
        let name = "Built-in Audio Analog Stereo";
        assert!(belongs_in_list(true, name, Input, true));
        assert!(!belongs_in_list(true, name, Input, false));
        assert!(belongs_in_list(true, name, Duplex, false));
        assert!(!belongs_in_list(true, name, Duplex, true));
    }

    #[test]
    fn under_pipewire_placeholders_and_playback_streams_are_left_out() {
        for name in ["default_input", "default_output", "default_sink"] {
            for direction in [Input, Output, Duplex] {
                assert!(!belongs_in_list(true, name, direction, true), "{name}");
                assert!(!belongs_in_list(true, name, direction, false), "{name}");
            }
        }
        assert!(!belongs_in_list(true, "Firefox", Output, false));
        assert!(!belongs_in_list(true, "Firefox", Output, true));
    }

    /// Against the session's real audio host: every microphone NexQ lists opens
    /// an input-only device, never a speaker of the same name. Under PipeWire,
    /// with a speaker and a mic that share a name:
    /// `cargo test --lib live_microphones_open_microphones -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn live_microphones_open_microphones() {
        use cpal::traits::{DeviceTrait, HostTrait};
        let host = cpal::default_host();
        println!("host: {:?}", host.id());
        for device in host.input_devices().unwrap() {
            let d = device.description().unwrap();
            println!("cpal input_devices(): {:?} {:?}", d.name(), d.direction());
        }
        let list = super::enumerate_devices().unwrap();
        println!("NexQ microphones: {:?}", list.inputs.iter().map(|d| &d.name).collect::<Vec<_>>());
        println!("NexQ outputs: {:?}", list.outputs.iter().map(|d| &d.name).collect::<Vec<_>>());
        assert!(!list.inputs.is_empty(), "no microphone found");
        for mic in &list.inputs {
            let opened = super::find_input_device(&mic.id).unwrap().description().unwrap().direction();
            println!("find_input_device({:?}) opens a {:?} device", mic.id, opened);
            if super::is_pipewire(&host) {
                assert_eq!(opened, Input, "{} opened a non-microphone", mic.id);
            }
        }
    }
}
