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
const people = vi.hoisted(() => ({
  list: [] as unknown[],
  forgetEveryone: vi.fn(async () => {}),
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
  setSpeakerMemory: async () => {},
  listPeople: async () => people.list,
  forgetEveryone: () => people.forgetEveryone(),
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
import { SpeakersPeopleSettings } from "./SpeakersPeopleSettings";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { PEOPLE_SECTION_ID, SPEAKERS_CARD_ID } from "./settingsNav";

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
  people.list = [];
  people.forgetEveryone.mockClear();
  useConfigStore.setState({
    speakers: { enabled: false, localOnly: false, recognizePeople: false },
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
    expect(useConfigStore.getState().speakers).toEqual({ enabled: true, localOnly: false, recognizePeople: false });
    expect(useConfigStore.getState().deepgramConfig.diarize).toBe(true);
    expect(status()).toBe("Them: Deepgram tells speakers apart");
  });

  it("Only on this PC turns Deepgram's own diarize off and says this PC does it", async () => {
    useConfigStore.setState({ speakers: { enabled: true, localOnly: false, recognizePeople: false } });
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
    useConfigStore.setState({ meetingAudioConfig: config("parakeet_tdt"), speakers: { enabled: true, localOnly: false, recognizePeople: false } });
    render(<SpeakersCard />);
    await waitFor(() => expect(status()).toBe("Them: this PC"));
  });

  it("Flux can't do it, so this PC does", async () => {
    useConfigStore.setState({
      deepgramConfig: { ...initial.deepgramConfig, model: "flux-general-en" },
      speakers: { enabled: true, localOnly: false, recognizePeople: false },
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
    useConfigStore.setState({ meetingAudioConfig: config("parakeet_tdt"), speakers: { enabled: true, localOnly: false, recognizePeople: false } });
    render(<SpeakersCard />);
    await waitFor(() => expect(status()).toBe("Room: this PC"));
  });

  it("an engine that listens outside NexQ is told why voices can't be told apart", async () => {
    useConfigStore.setState({ meetingAudioConfig: config("web_speech"), speakers: { enabled: true, localOnly: false, recognizePeople: false } });
    render(<SpeakersCard />);
    await waitFor(() => expect(status()).toMatch(/can't be told apart/));
  });

  it("states what the voice model is, once", () => {
    useConfigStore.setState({ speakers: { enabled: true, localOnly: false, recognizePeople: false } });
    render(<SpeakersCard />);
    expect(screen.getByTestId("speakers-model").textContent).toBe("CAM++, Apache-2.0, trained on VoxCeleb, about 4% of one core");
  });
});

describe("Speakers & People page", () => {
  it("shows the Speakers card and the People section, with help on every control and no accessibility violations", async () => {
    useConfigStore.setState({ speakers: { enabled: true, localOnly: false, recognizePeople: true } });
    const { container } = render(<SpeakersPeopleSettings />);
    await screen.findByRole("switch", { name: "Tell speakers apart" });
    expect(screen.getByRole("switch", { name: "Recognize people I've named" })).toBeChecked();
    expect(await screen.findByTestId("people-section")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "People" })).toBeInTheDocument();
    expectHelpOnEveryControl(container, { allow: [/^Refresh/] });
    await expectNoAxeViolations(container);
  });

  it("has the cards a link can scroll to", async () => {
    useConfigStore.setState({ speakers: { enabled: true, localOnly: false, recognizePeople: true } });
    const { container } = render(<SpeakersPeopleSettings />);
    await screen.findByTestId("people-section");
    expect(container.querySelector(`#${SPEAKERS_CARD_ID} [role="switch"]`)).not.toBeNull();
    expect(container.querySelector(`#${PEOPLE_SECTION_ID} [data-testid="people-section"]`)).not.toBeNull();
  });

  it("has exactly one speakers switch", async () => {
    render(<SpeakersPeopleSettings />);
    await screen.findByRole("switch", { name: "Tell speakers apart" });
    expect(screen.queryAllByRole("switch", { name: /speakers? apart|diariz/i })).toHaveLength(1);
  });
});

describe("Audio & Devices no longer holds the speakers", () => {
  it("has no speakers switch, Speakers card or People section", async () => {
    useConfigStore.setState({ speakers: { enabled: true, localOnly: false, recognizePeople: true } });
    const { container } = render(<MeetingAudioSettings />);
    await screen.findByRole("button", { name: /^You speech-to-text provider: .+/ });
    expect(screen.queryByRole("radio", { name: "Only on this PC" })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Tell speakers apart" })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Recognize people I've named" })).toBeNull();
    expect(screen.queryByTestId("people-section")).toBeNull();
    expectHelpOnEveryControl(container, { allow: [/^Refresh/] });
  });
});

describe("SpeakersCard: Recognize people I've named", () => {
  const switchName = "Recognize people I've named";
  const on = { enabled: true, localOnly: false, recognizePeople: false };

  it("shows only when speakers are on, and is off until the person turns it on", async () => {
    const { rerender } = render(<SpeakersCard />);
    expect(screen.queryByRole("switch", { name: switchName })).toBeNull();
    useConfigStore.setState({ speakers: on, speakerModelReady: true });
    rerender(<SpeakersCard />);
    expect(await screen.findByRole("switch", { name: switchName })).not.toBeChecked();
  });

  it("saves the choice and keeps the rest of the setting", async () => {
    useConfigStore.setState({ speakers: on, speakerModelReady: true });
    const user = userEvent.setup();
    render(<SpeakersCard />);
    await waitFor(() => expect(useConfigStore.getState().speakerModelReady).toBe(true));
    await user.click(await screen.findByRole("switch", { name: switchName }));
    expect(useConfigStore.getState().speakers).toEqual({ enabled: true, localOnly: false, recognizePeople: true });
    expect(screen.getByRole("switch", { name: switchName })).toBeChecked();
  });

  it("is unavailable without the voice model, says why and offers the download", async () => {
    model.downloaded = false;
    useConfigStore.setState({ speakers: on, speakerModelReady: false });
    render(<SpeakersCard />);
    const row = await screen.findByRole("switch", { name: switchName });
    await waitFor(() => expect(row).toBeDisabled());
    expect(screen.getByText("Needs the 30 MB voice model on this PC.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Download" }).length).toBeGreaterThan(0);
  });

  it("is unavailable for an engine NexQ cannot listen to, and says why", async () => {
    useConfigStore.setState({ meetingAudioConfig: config("web_speech"), speakers: on, speakerModelReady: true });
    render(<SpeakersCard />);
    const row = await screen.findByRole("switch", { name: switchName });
    expect(row).toBeDisabled();
    expect(screen.getByText("This engine listens outside NexQ, so voices can't be remembered.")).toBeInTheDocument();
  });

  it("switching it off asks whether to keep the remembered voices", async () => {
    people.list = [{ id: "p1", name: "Erin" }, { id: "p2", name: "Mia" }];
    useConfigStore.setState({ speakers: { ...on, recognizePeople: true }, speakerModelReady: true });
    const user = userEvent.setup();
    render(<SpeakersCard />);
    await user.click(await screen.findByRole("switch", { name: switchName }));
    expect(useConfigStore.getState().speakers.recognizePeople).toBe(false);
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Recognize people is off. People still remembered on this PC: 2.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Keep remembered voices" }));
    expect(people.forgetEveryone).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("Forget everyone in that question forgets them", async () => {
    people.list = [{ id: "p1", name: "Erin" }];
    useConfigStore.setState({ speakers: { ...on, recognizePeople: true }, speakerModelReady: true });
    const user = userEvent.setup();
    render(<SpeakersCard />);
    await user.click(await screen.findByRole("switch", { name: switchName }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Forget everyone" }));
    expect(people.forgetEveryone).toHaveBeenCalledTimes(1);
  });

  it("switching it off with nobody remembered asks nothing", async () => {
    useConfigStore.setState({ speakers: { ...on, recognizePeople: true }, speakerModelReady: true });
    const user = userEvent.setup();
    render(<SpeakersCard />);
    await user.click(await screen.findByRole("switch", { name: switchName }));
    await act(async () => {});
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
