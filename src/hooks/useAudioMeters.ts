// The live meters of Settings > Audio & Devices: every device's level (event `device_levels`, keyed
// by device) and every app's level (event `app_levels`, keyed "app:<exe>"). The backend's device
// monitor sends both while this screen is open, before a meeting and during one.

import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { startDeviceMonitor, stopDeviceMonitor, type DevicePeakLevel } from "../lib/ipc";
import { applyAppLevels, applyDeviceLevels, type Levels } from "../lib/audioLevels";

export interface AppPeakLevel {
  exe: string;
  level: number;
}

export function useAudioMeters(): { levels: Levels; peaks: Levels } {
  const [state, setState] = useState<{ levels: Levels; peaks: Levels }>({ levels: {}, peaks: {} });

  useEffect(() => {
    startDeviceMonitor().catch(() => {});
    const unlisten = [
      listen<DevicePeakLevel[]>("device_levels", (e) => setState((prev) => applyDeviceLevels(prev, e.payload))),
      listen<AppPeakLevel[]>("app_levels", (e) => setState((prev) => applyAppLevels(prev, e.payload))),
    ];
    return () => {
      stopDeviceMonitor().catch(() => {});
      unlisten.forEach((u) => u.then((fn) => fn()).catch(() => {}));
    };
  }, []);

  return state;
}
