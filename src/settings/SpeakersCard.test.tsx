import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeetingAudioConfig, STTProviderType } from "../lib/types";
import type * as IPC from "../lib/ipc";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import { expectNoAxeViolations } from "../test/axe";

const model = vi.hoisted(() => ({
  downloaded: true,
  start: vi.fn(async (..._a: unknown[]) => {}),
}));

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => null) }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof IPC>()),
  listAudioDevices: async () => ({
    inputs: [{ id: "mic-1", name: "USB mic", is_input: true, is_default: true }],
    outputs: [{ id: "out-1", name: "Headphones", is_input: false, is_default: true }],
  }),
  getAudioSessions: async () => [],
  hasApiKey: async () => false,
  listLocalSTTEngines: async () => [],
  startDeviceMonitor: async () => {},
  stopDeviceMonitor: async () => {},
  stopAudioTest: async () => false,
  getPerAppSupport: async () => ({ supported: true, reason: null }),
  listAudioApps: async () => [],
  getThemSourceStatus: async () => null,
  setThemAudioSource: async () => {},
  syncThemAudioSource: async () => {},
  setLocalDiarization: async () => {},
  updateDeepgramConfig: async () => {},
  getSpeakerModelStatus: async () => ({
    engine: "diarization",
    model_id: "campplus",
    display_name: "CAM++",
    size_bytes: 29_596_979,
    downloaded: model.downloaded,
  }),
}));
vi.mock("../hooks/useModelDownload", () => ({
  useModelDownload: () => ({
    downloads: {},
    startDownload: (...a: unknown[]) => model.start(...a),
    cancelDownload: async () => {},
  }),
}));

import { SpeakersCard } from "./SpeakersCard";
import { MeetingAudioSettings } from "./MeetingAudioSettings";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";

const config = (themProvider: STTProviderType): MeetingAudioConfig => ({
  you: { role: "You", device_id: "default", is_input_device: true, stt_provider: "deepgram" },
  them: { role: "Them", device_id: "default", is_input_device: false, stt_provider: themProvider },
  recording_enabled: false,
  preset_name: null,
});

const initial = useConfigStore.getState();

beforeEach(() => {
  model.downloaded = true;
  model.start.mockClear();
  useConfigStore.setState({
    speakers: { enabled: false, localOnly: false },
    speakerModelReady: false,
    meetingAudioConfig: config("deepgram"),
    deepgramConfig: { ...initial.deepgramConfig, model: "nova-3" },
  });
});
afterEach(() => {
  cleanup();
  useConfigStore.setState({ deepgramConfig: initial.deepgramConfig, speakers: initial.speakers });
  useMeetingStore.setState({ audioMode: "meeting" as never });
});

const status = () => screen.queryByTestId("speakers-status")?.textContent ?? null;

describe("SpeakersCard: the one place that switches speakers", () => {
  it("is off by default and shows nothing else until it is on", () => {
    render(<SpeakersCard />);
    expect(screen.getByRole("switch", { name: "Tell speakers apart" })).not.toBeChecked();
    expect(screen.queryByRole("radio", { name: "Only on this PC" })).toBeNull();
    expect(status()).toBeNull();
  });

  it("the switch saves speakers and derives Deepgram's diarize flag from it", async () => {
    const user = userEvent.setup();
    render(<SpeakersCard />);
    await user.click(screen.getByRole("switch", { name: "Tell speakers apart" }));
    expect(useConfigStore.getState().speakers).toEqual({ enabled: true, localOnly: false });
    expect(useConfigStore.getState().deepgramConfig.diarize).toBe(true);
    expect(status()).toBe("Them: Deepgram tells speakers apart");
  });

  it("Only on this PC turns Deepgram's own diarize off and says this PC does it", async () => {
    useConfigStore.setState({ speakers: { enabled: true, localOnly: false } });
    useConfigStore.getState().setSpeakers({ enabled: true });
    const user = userEvent.setup();
    render(<SpeakersCard />);
    await waitFor(() => expect(screen.getByTestId("speakers-status")).toBeInTheDocument());
    await user.click(screen.getByRole("radio", { name: "Only on this PC" }));
    expect(useConfigStore.getState().speakers.localOnly).toBe(true);
    expect(useConfigStore.getState().deepgramConfig.diarize).toBe(false);
    await waitFor(() => expect(status()).toBe("Them: this PC"));
  });

  it("a local engine uses this PC once the voice model is here", async () => {
    useConfigStore.setState({ meetingAudioConfig: config("parakeet_tdt"), speakers: { enabled: true, localOnly: false } });
    render(<SpeakersCard />);
    await waitFor(() => expect(status()).toBe("Them: this PC"));
  });

  it("Flux can't do it, so this PC does", async () => {
    useConfigStore.setState({
      deepgramConfig: { ...initial.deepgramConfig, model: "flux-general-en" },
      speakers: { enabled: true, localOnly: false },
    });
    render(<SpeakersCard />);
    await waitFor(() => expect(status()).toBe("Them: this PC"));
  });

  it("without the voice model it says so and fetches it when the switch goes on", async () => {
    model.downloaded = false;
    useConfigStore.setState({ meetingAudioConfig: config("groq_whisper") });
    const user = userEvent.setup();
    render(<SpeakersCard />);
    await waitFor(() => expect(useConfigStore.getState().speakerModelReady).toBe(false));
    await act(async () => {});
    await user.click(screen.getByRole("switch", { name: "Tell speakers apart" }));
    expect(status()).toMatch(/^Needs the 30 MB voice model$/);
    await waitFor(() => expect(model.start).toHaveBeenCalledWith("diarization", "campplus"));
    expect(screen.getByRole("button", { name: "Download" })).toBeInTheDocument();
  });

  it("names the Room in an in-person meeting", async () => {
    useMeetingStore.setState({ audioMode: "in_person" as never });
    useConfigStore.setState({ meetingAudioConfig: config("parakeet_tdt"), speakers: { enabled: true, localOnly: false } });
    render(<SpeakersCard />);
    await waitFor(() => expect(status()).toBe("Room: this PC"));
  });

  it("an engine that listens outside NexQ is told why voices can't be told apart", async () => {
    useConfigStore.setState({ meetingAudioConfig: config("web_speech"), speakers: { enabled: true, localOnly: false } });
    render(<SpeakersCard />);
    await waitFor(() => expect(status()).toMatch(/can't be told apart/));
  });

  it("states what the voice model is, once", () => {
    useConfigStore.setState({ speakers: { enabled: true, localOnly: false } });
    render(<SpeakersCard />);
    expect(screen.getByTestId("speakers-model").textContent).toBe("CAM++, Apache-2.0, trained on VoxCeleb, about 4% of one core");
  });
});

describe("Audio & Devices as a whole", () => {
  it("every control has help and there are no accessibility violations", async () => {
    useConfigStore.setState({ speakers: { enabled: true, localOnly: false } });
    const { container } = render(<MeetingAudioSettings />);
    await screen.findByRole("switch", { name: "Tell speakers apart" });
    await waitFor(() => expect(within(container).getAllByRole("radio").length).toBeGreaterThan(3));
    expectHelpOnEveryControl(container, { allow: [/^Refresh/] });
    await expectNoAxeViolations(container);
  });

  it("has exactly one speakers switch", async () => {
    render(<MeetingAudioSettings />);
    await screen.findByRole("switch", { name: "Tell speakers apart" });
    expect(screen.queryAllByRole("switch", { name: /speakers? apart|diariz/i })).toHaveLength(1);
  });
});
