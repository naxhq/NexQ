import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

import { useMeetingStore } from "./meetingStore";
import { useConfigStore } from "./configStore";
import { useSttSetupStore } from "./sttSetupStore";
import { useToastStore } from "./toastStore";
import { useWorkspaceStore } from "./workspaceStore";
import { mockBackend, seedWorkspaces, ws } from "../workspace/testUtils";
import { SttSetupBlockedError } from "../lib/sttSetup";

const engines = (downloaded: boolean) =>
  JSON.stringify([
    {
      engine: "whisper_cpp",
      name: "Whisper.cpp",
      description: "",
      models: [{ definition: { model_id: "base", engine: "whisper_cpp", display_name: "Base", size_bytes: 1, accuracy_rating: 3, speed_rating: 3, is_streaming: false }, is_downloaded: downloaded }],
    },
  ]);

function backend(downloaded: boolean) {
  return mockBackend({
    list_local_stt_engines: () => engines(downloaded),
    start_meeting: () => JSON.stringify({ id: "m-1", title: "Standup", workspace_id: "general" }),
  });
}

const config = (you: string, them: string) => ({
  you: { role: "You", device_id: "default", is_input_device: true, stt_provider: you },
  them: { role: "Them", device_id: "default", is_input_device: false, stt_provider: them },
  recording_enabled: false,
  preset_name: null,
});

beforeEach(() => {
  seedWorkspaces([ws({ id: "general", name: "General", is_default: true, default_scenario: null })], "general");
  useToastStore.setState({ toasts: [] });
  useSttSetupStore.setState({ engines: null });
});
afterEach(() => {
  useMeetingStore.getState().stopTimer();
  useMeetingStore.setState({ activeMeeting: null, currentView: "launcher", isRecording: false, settingsTab: null });
  useConfigStore.setState({ meetingAudioConfig: null });
  useWorkspaceStore.setState({ workspaces: [] });
});

describe("startMeetingFlow with a side that needs setup", () => {
  it("does not start, keeps the chosen engines, and offers the STT settings", async () => {
    const b = backend(false);
    const chosen = config("whisper_cpp", "whisper_cpp");
    useConfigStore.setState({ meetingAudioConfig: chosen as never });

    await expect(useMeetingStore.getState().startMeetingFlow("Standup", "online")).rejects.toBeInstanceOf(SttSetupBlockedError);

    expect(b.called("start_meeting")).toHaveLength(0);
    expect(useMeetingStore.getState().activeMeeting).toBeNull();
    expect(useConfigStore.getState().meetingAudioConfig).toEqual(chosen);

    const toast = useToastStore.getState().toasts.find((t) => t.key === "stt-needs-setup");
    expect(toast?.message).toBe("You and Them: Download the model or choose a provider");
    expect(toast?.action?.label).toBe("Open STT settings");
    toast?.action?.onClick();
    expect(useMeetingStore.getState()).toMatchObject({ settingsTab: "stt", currentView: "settings" });
  });

  it("blocks when only one side needs setup, and names it", async () => {
    backend(false);
    useConfigStore.setState({ meetingAudioConfig: config("deepgram", "whisper_cpp") as never });
    await expect(useMeetingStore.getState().startMeetingFlow("Standup", "online")).rejects.toThrow("Them: Download the model or choose a provider");
  });

  it("blocks two sides on the shared microphone engine and keeps both choices", async () => {
    backend(true);
    const both = config("web_speech", "windows_native");
    both.them.is_input_device = true;
    useConfigStore.setState({ meetingAudioConfig: both as never });
    await expect(useMeetingStore.getState().startMeetingFlow("Standup", "online")).rejects.toBeInstanceOf(SttSetupBlockedError);
    expect(useConfigStore.getState().meetingAudioConfig?.them.stt_provider).toBe("windows_native");
  });

  it("starts once the model is downloaded, with the chosen engines, and clears the notice", async () => {
    const b = backend(true);
    useToastStore.getState().setStickyToast("stt-needs-setup", "old", "warning");
    useConfigStore.setState({ meetingAudioConfig: config("whisper_cpp", "whisper_cpp") as never });
    await useMeetingStore.getState().startMeetingFlow("Standup", "online");
    expect(b.called("start_meeting")).toHaveLength(1);
    expect(useMeetingStore.getState().activeMeeting?.id).toBe("m-1");
    expect(useConfigStore.getState().meetingAudioConfig?.you.stt_provider).toBe("whisper_cpp");
    expect(useToastStore.getState().toasts.filter((t) => t.key === "stt-needs-setup" && !t.leaving)).toHaveLength(0);
  });

  it("never blocks a cloud side for lack of a model", async () => {
    const b = backend(false);
    useConfigStore.setState({ meetingAudioConfig: config("deepgram", "deepgram") as never });
    await useMeetingStore.getState().startMeetingFlow("Standup", "online");
    expect(b.called("start_meeting")).toHaveLength(1);
  });
});
