import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeetingAudioConfig } from "../lib/types";

const engines = [
  {
    engine: "whisper_cpp",
    name: "Whisper.cpp",
    description: "",
    models: [{ definition: { model_id: "tiny", engine: "whisper_cpp", display_name: "Tiny", size_bytes: 1, accuracy_rating: 1, speed_rating: 1, is_streaming: false }, is_downloaded: true }],
  },
];
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (cmd: string) => (cmd === "list_local_stt_engines" ? JSON.stringify(engines) : null)),
}));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));

import { ServiceStatusBar } from "./ServiceStatusBar";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { WHISPER_LIVE_NOTE } from "../lib/whisperLive";

const config: MeetingAudioConfig = {
  you: { role: "You", device_id: "mic", is_input_device: true, stt_provider: "deepgram" },
  them: { role: "Them", device_id: "out", is_input_device: false, stt_provider: "deepgram" },
  recording_enabled: false,
  preset_name: null,
};

describe("the speech-to-text quick switcher in the footer", () => {
  beforeEach(() => {
    useConfigStore.setState({ meetingAudioConfig: config, sttLanguage: "en-US" });
    useMeetingStore.setState({ isRecording: true, audioMode: "online" });
  });
  afterEach(cleanup);

  it("says whisper.cpp may lag, where the engine is chosen", async () => {
    render(<ServiceStatusBar compact />);
    fireEvent.click(screen.getByRole("button", { name: /^Your STT/ }));
    expect(await screen.findByText(WHISPER_LIVE_NOTE)).toBeInTheDocument();
  });
});
