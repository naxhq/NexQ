// Audio & Devices: every control has hover help (no allowlist) and the screen passes axe, in each state
// a person can reach: Listen to on sound from this PC, one app (list open) and a microphone, an
// in-person meeting, Windows 10 (no per-app capture), the provider list open, the "switch the shared
// engine" confirm, "needs setup", and the Auto-detect warning. Also: the Speakers card's read failure,
// and the settings never saving a placeholder before the saved config is read.

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
// @ts-ignore node typings are not part of the app's tsconfig
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalSTTEngineInfo, MeetingAudioConfig, PartyAudioConfig } from "../lib/types";
import type * as IPC from "../lib/ipc";

const ipc = vi.hoisted(() => ({
  support: { supported: true, reason: null } as { supported: boolean; reason: string | null },
  engines: [] as unknown[],
  speakerModel: "ok" as "ok" | "fail",
}));

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => null) }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof IPC>()),
  listAudioDevices: async () => ({
    inputs: [{ id: "mic-1", name: "USB mic", is_input: true, is_default: false }],
    outputs: [{ id: "out-1", name: "Headphones", is_input: false, is_default: true }],
  }),
  getAudioSessions: async () => [],
  hasApiKey: async () => true,
  listLocalSTTEngines: async () => ipc.engines,
  startDeviceMonitor: async () => {},
  stopDeviceMonitor: async () => {},
  stopAudioTest: async () => false,
  getPerAppSupport: async () => ipc.support,
  listAudioApps: async () => [
    { exe: "zoom.exe", name: "Zoom", call_app: true, playing: true, icon: null },
    { exe: "chrome.exe", name: "Google Chrome", call_app: false, playing: false, icon: null },
  ],
  getThemSourceStatus: async () => null,
  setThemAudioSource: async () => {},
  syncThemAudioSource: async () => {},
  getSpeakerModelStatus: async () => {
    if (ipc.speakerModel === "fail") throw new Error("not available");
    return { engine: "diarization", model_id: "m", display_name: "m", size_bytes: 29_596_979, downloaded: true };
  },
}));

import { MeetingAudioSettings } from "./MeetingAudioSettings";
import { SpeakersPeopleSettings } from "./SpeakersPeopleSettings";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useSttSetupStore } from "../stores/sttSetupStore";
import { useThemSourceStore } from "../hooks/useThemSource";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import { expectNoAxeViolations } from "../test/axe";
import { findTitleAttributes } from "../test/titleAttr";

const you: PartyAudioConfig = { role: "You", device_id: "default", is_input_device: true, stt_provider: "deepgram" };
const them: PartyAudioConfig = { role: "Them", device_id: "default", is_input_device: false, stt_provider: "deepgram" };
const audio = (over: Partial<MeetingAudioConfig> = {}): MeetingAudioConfig => ({
  you,
  them,
  recording_enabled: false,
  preset_name: null,
  ...over,
});

const parakeetMissing: LocalSTTEngineInfo[] = [
  {
    engine: "parakeet_tdt",
    name: "Parakeet",
    description: "",
    models: [
      {
        id: "parakeet-tdt-0.6b-v3-int8",
        engine: "parakeet_tdt",
        name: "Parakeet TDT 0.6B v3",
        size_bytes: 465_000_000,
        accuracy_rating: 5,
        speed_rating: 4,
        is_streaming: true,
        is_downloaded: false,
      },
    ],
  },
];

const initialDeepgramConfig = useConfigStore.getState().deepgramConfig;
beforeEach(() => {
  ipc.support = { supported: true, reason: null };
  ipc.engines = [];
  ipc.speakerModel = "ok";
  useThemSourceStore.setState({ status: null, support: null });
  useSttSetupStore.setState({ engines: null });
  useMeetingStore.setState({ audioMode: "online", isRecording: false });
  useConfigStore.setState({
    _loaded: true,
    sttLanguage: "en-US",
    themAudioSource: { mode: "all" },
    meetingAudioConfig: audio(),
    speakers: { enabled: false, localOnly: false, recognizePeople: false },
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useConfigStore.setState({ deepgramConfig: initialDeepgramConfig });
});

/** Everything on the screen has loaded (devices, support, engines). */
async function settled() {
  await waitFor(() => expect(screen.queryByText("Loading…")).toBeNull());
  await waitFor(() => expect(useThemSourceStore.getState().support).not.toBeNull());
}

async function check(container: HTMLElement) {
  expectHelpOnEveryControl(container, {});
  await expectNoAxeViolations(container);
}

describe("Audio & Devices: help on every control and axe (no allowlist)", () => {
  it("Listen to on sound from this PC", async () => {
    const { container } = render(<MeetingAudioSettings />);
    await settled();
    await check(container);
  });

  it("Listen to on one app, with the app list open", async () => {
    useConfigStore.setState({
      themAudioSource: { mode: "app", exe: "zoom.exe", name: "Zoom" },
      meetingAudioConfig: audio(),
    });
    const { container } = render(<MeetingAudioSettings />);
    await settled();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("combobox", { name: "App" }));
    expect(await screen.findByRole("listbox")).toBeInTheDocument();
    await check(container);
  });

  it("Listen to on a microphone", async () => {
    useConfigStore.setState({ meetingAudioConfig: audio({ them: { ...them, device_id: "mic-1", is_input_device: true } }) });
    const { container } = render(<MeetingAudioSettings />);
    await settled();
    expect(screen.getByRole("combobox", { name: "Microphone" })).toBeInTheDocument();
    await check(container);
  });

  it("an in-person meeting (the room is one microphone)", async () => {
    useMeetingStore.setState({ audioMode: "in_person" });
    const { container } = render(<MeetingAudioSettings />);
    await settled();
    expect(screen.getAllByText(/Not used in an in-person meeting/).length).toBeGreaterThan(0);
    await check(container);
  });

  it("Windows 10, where one app cannot be captured", async () => {
    ipc.support = { supported: false, reason: null };
    const { container } = render(<MeetingAudioSettings />);
    await settled();
    expect(screen.getByText("One app needs Windows 11.")).toBeInTheDocument();
    await check(container);
  });

  it("the provider list, open", async () => {
    const { container } = render(<MeetingAudioSettings />);
    await settled();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^You speech-to-text provider: .+/ }));
    expect(await screen.findByRole("button", { name: "Parakeet TDT (Best Local)" })).toBeInTheDocument();
    await check(container);
  });

  it("the confirm to take the shared microphone engine", async () => {
    useConfigStore.setState({
      meetingAudioConfig: audio({
        you: { ...you, stt_provider: "web_speech" },
        them: { ...them, device_id: "mic-1", is_input_device: true, stt_provider: "windows_native" },
      }),
    });
    const { container } = render(<MeetingAudioSettings />);
    await settled();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^You speech-to-text provider: .+/ }));
    await user.click(await screen.findByRole("button", { name: /^Windows Speech/ }));
    expect(await screen.findByRole("button", { name: "Switch" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    await check(container);
  });

  it("needs setup (the model is not downloaded)", async () => {
    ipc.engines = parakeetMissing;
    useConfigStore.setState({
      meetingAudioConfig: audio({
        you: { ...you, stt_provider: "parakeet_tdt", local_model_id: "parakeet-tdt-0.6b-v3-int8" },
        them: { ...them, stt_provider: "parakeet_tdt", local_model_id: "parakeet-tdt-0.6b-v3-int8" },
      }),
    });
    const { container } = render(<MeetingAudioSettings />);
    await settled();
    expect((await screen.findAllByText("Needs setup.")).length).toBeGreaterThan(0);
    await check(container);
  });

  it("the Auto-detect warning", async () => {
    useConfigStore.setState({
      sttLanguage: "auto",
      meetingAudioConfig: audio({ you: { ...you, stt_provider: "web_speech" }, them: { ...them, stt_provider: "groq_whisper" } }),
    });
    const { container } = render(<MeetingAudioSettings />);
    await settled();
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
    await check(container);
  });

  it("the device override warning (Web Speech on a chosen microphone)", async () => {
    useConfigStore.setState({
      meetingAudioConfig: audio({ you: { ...you, device_id: "mic-1", stt_provider: "web_speech" } }),
    });
    const { container } = render(<MeetingAudioSettings />);
    await settled();
    expect(screen.getByText("Device override active.")).toBeInTheDocument();
    await check(container);
  });

  it("Speakers & People page, Speakers on, voice model on this PC", async () => {
    useConfigStore.setState({ speakers: { enabled: true, localOnly: true, recognizePeople: false } });
    const { container } = render(<SpeakersPeopleSettings />);
    await screen.findByRole("switch", { name: "Tell speakers apart" });
    await check(container);
  });
});

describe("Speakers & People: the Speakers card when the voice model status cannot be read", () => {
  it("says so and offers Try again (with help), never 'Needs the  voice model'", async () => {
    ipc.speakerModel = "fail";
    useConfigStore.setState({
      speakers: { enabled: true, localOnly: true, recognizePeople: false },
      speakerModelReady: false,
      meetingAudioConfig: audio({ them: { ...them, stt_provider: "parakeet_tdt", local_model_id: "parakeet-tdt-0.6b-v3-int8" } }),
    });
    const { container } = render(<SpeakersPeopleSettings />);
    const status = await screen.findByTestId("speakers-status");
    await waitFor(() => expect(status).toHaveTextContent("Couldn't check whether the voice model is on this PC."));
    expect(status.textContent).not.toMatch(/Needs the\s+voice model/);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    await check(container);

    // Trying again reads the status; it works this time and the line goes away.
    ipc.speakerModel = "ok";
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Try again" })).toBeNull());
  });
});

describe("Audio & Devices: the placeholder is never saved before the saved config is read", () => {
  it("opened before the config is loaded, it saves nothing and shows the local default", async () => {
    const setSpy = vi.spyOn(useConfigStore.getState(), "setMeetingAudioConfig");
    useConfigStore.setState({ _loaded: false, meetingAudioConfig: null, setMeetingAudioConfig: setSpy });
    render(<MeetingAudioSettings />);
    await settled();
    expect(setSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^You speech-to-text provider: .+/ })).toHaveTextContent("Parakeet");
    expect(screen.getByRole("button", { name: /^Them speech-to-text provider: .+/ })).toHaveTextContent("Parakeet");
  });
});

describe("Audio & Devices: no title attribute", () => {
  it("none of the audio files uses one", () => {
    for (const file of ["MeetingAudioSettings.tsx", "ThemListenTo.tsx", "SpeakersCard.tsx", "SpeakersPeopleSettings.tsx"]) {
      expect(findTitleAttributes(readFileSync(`src/settings/${file}`, "utf8")), file).toEqual([]);
    }
  });
});
