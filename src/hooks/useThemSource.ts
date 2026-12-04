// What "Them" listens to, for any window that shows or changes it: whether this
// PC can capture one app, how the source is doing (the backend's
// `them_source_status`), and the actions the overlay offers (switch for this
// meeting, use all system audio). The saved choice is a setting
// (`configStore.themAudioSource`); a choice made in a meeting lasts for that
// meeting only, and replacing only "Them"'s capture never restarts transcription.

import { useCallback, useEffect, useState } from "react";
import { create } from "zustand";
import { getPerAppSupport, getThemSourceStatus, listAudioApps, setThemAudioSource } from "../lib/ipc";
import { onAudioCaptureStopped, onThemSourceStatus } from "../lib/events";
import i18n from "../i18n";
import { ALL_SYSTEM_AUDIO, needsWindows11, perAppReason } from "../lib/themSource";
import { showToast } from "../stores/toastStore";
import { useConfigStore } from "../stores/configStore";
import type { AudioApp, PerAppSupport, ThemAudioSource, ThemSourceStatus } from "../lib/types";

interface ThemSourceState {
  status: ThemSourceStatus | null;
  /** Null until the backend has answered. */
  support: PerAppSupport | null;
  setStatus: (status: ThemSourceStatus | null) => void;
  setSupport: (support: PerAppSupport) => void;
}

export const useThemSourceStore = create<ThemSourceState>((set) => ({
  status: null,
  support: null,
  setStatus: (status) => set({ status }),
  setSupport: (support) => set({ support }),
}));

export interface ThemSource {
  /** The saved source (Settings). */
  saved: ThemAudioSource;
  /** How the source is doing now; null outside a meeting. */
  status: ThemSourceStatus | null;
  /** Whether one app can be captured on this PC; `reason` shows beside the disabled options. */
  perApp: { ready: boolean; supported: boolean; reason: string | null };
  /** Listen to `source` for the running meeting only. Resolves false when it failed (a toast says why). */
  switchForMeeting: (source: ThemAudioSource) => Promise<boolean>;
  /** Back to all system audio for this meeting (the notice's button). */
  allAudioForMeeting: () => Promise<boolean>;
}

export function useThemSource(): ThemSource {
  const saved = useConfigStore((s) => s.themAudioSource);
  const status = useThemSourceStore((s) => s.status);
  const support = useThemSourceStore((s) => s.support);

  useEffect(() => {
    let cancelled = false;
    const unlisten: Array<() => void> = [];
    const store = useThemSourceStore.getState();
    if (!useThemSourceStore.getState().support) {
      getPerAppSupport()
        .then((s) => !cancelled && store.setSupport(s))
        .catch(() => !cancelled && store.setSupport({ supported: false, reason: needsWindows11() }));
    }
    // A window that opens mid-meeting asks for what it missed.
    getThemSourceStatus()
      .then((s) => !cancelled && s && useThemSourceStore.getState().setStatus(s))
      .catch(() => {});
    // Outside the app (a plain browser, a test without the Tauri bridge) there is nothing to hear.
    onThemSourceStatus((s) => useThemSourceStore.getState().setStatus(s))
      .then((u) => (cancelled ? u() : unlisten.push(u)))
      .catch(() => {});
    onAudioCaptureStopped(() => useThemSourceStore.getState().setStatus(null))
      .then((u) => (cancelled ? u() : unlisten.push(u)))
      .catch(() => {});
    return () => {
      cancelled = true;
      unlisten.forEach((u) => u());
    };
  }, []);

  const switchForMeeting = useCallback(async (source: ThemAudioSource) => {
    try {
      await setThemAudioSource(source, true);
      return true;
    } catch (e) {
      showToast(i18n.t("listen.switchFailed", { ns: "audio", error: e instanceof Error ? e.message : String(e) }), "error");
      return false;
    }
  }, []);
  const allAudioForMeeting = useCallback(() => switchForMeeting(ALL_SYSTEM_AUDIO), [switchForMeeting]);

  return {
    saved,
    status,
    perApp: { ready: support !== null, supported: support?.supported ?? false, reason: perAppReason(support) },
    switchForMeeting,
    allAudioForMeeting,
  };
}

/** The apps to offer (running call apps and apps playing audio), refreshed while `active`. */
export function useAudioApps(active: boolean, refreshMs = 3000) {
  const [apps, setApps] = useState<AudioApp[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const load = () =>
      listAudioApps()
        .then((list) => {
          if (cancelled) return;
          setApps(list);
          setLoaded(true);
        })
        .catch(() => !cancelled && setLoaded(true));
    load();
    const timer = setInterval(load, refreshMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active, refreshMs]);
  return { apps, loaded };
}
