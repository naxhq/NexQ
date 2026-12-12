import { invoke } from "@tauri-apps/api/core";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeetingAudioConfig } from "../lib/types";
import type * as IPC from "../lib/ipc";

const savedApiKeys = vi.hoisted(() => new Set<string>());

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => null) }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof IPC>()),
  listAudioDevices: async () => ({
    inputs: [{ id: 'Studio: USB "Audio"', name: 'Studio: USB "Audio"', is_input: true, is_default: false }],
    outputs: [{ id: 'Studio: USB "Audio"', name: 'Studio: USB "Audio"', is_input: false, is_default: false }],
  }),
  getAudioSessions: async () => [],
  hasApiKey: async (provider: string) => savedApiKeys.has(provider),
  listLocalSTTEngines: async () => [{
    engine: "gigaam", name: "GigaAM Streaming", description: "",
    models: ["gigaam-v4-stream-int8", "gigaam-v4-stream-fp16-cuda"].map((id) => ({
      id, engine: "gigaam", name: id, is_downloaded: true, is_streaming: true,
      size_bytes: 1, accuracy_rating: 4, speed_rating: 4,
    })),
  }],
  startDeviceMonitor: async () => {},
  stopDeviceMonitor: async () => {},
  stopAudioTest: async () => false,
  getPerAppSupport: async () => ({ supported: true, reason: null }),
  listAudioApps: async () => [],
  getThemSourceStatus: async () => null,
  setThemAudioSource: async () => {},
  syncThemAudioSource: async () => {},
  getSpeakerModelStatus: async () => ({ engine: "diarization", model_id: "m", display_name: "m", size_bytes: 29_596_979, downloaded: true }),
}));

import { MeetingAudioSettings } from "./MeetingAudioSettings";
import { AudioSetupStep } from "../components/wizard/AudioSetupStep";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { whisperLiveNote } from "../lib/whisperLive";
import { sttLanguageOptions } from "../lib/sttLanguages";

const initialConfig: MeetingAudioConfig = {
  you: { role: "You", device_id: 'Studio: USB "Audio"', is_input_device: true, stt_provider: "deepgram" },
  them: { role: "Them", device_id: 'Studio: USB "Audio"', is_input_device: true, stt_provider: "deepgram" },
  recording_enabled: false,
  preset_name: null,
};

/** Open one of our selects by its name and pick an option by the start of its name. */
async function choose(user: ReturnType<typeof userEvent.setup>, name: string | RegExp, option: string | RegExp) {
  await user.click(screen.getByRole("combobox", { name }));
  const list = await screen.findByRole("listbox");
  await user.click(within(list).getByRole("option", { name: typeof option === "string" ? new RegExp(`^${option}`) : option }));
}

const initialDeepgramConfig = useConfigStore.getState().deepgramConfig;
beforeEach(() => {
  savedApiKeys.clear();
  useConfigStore.setState({ meetingAudioConfig: initialConfig, _loaded: true });
});
afterEach(() => {
  cleanup();
  // A test's Deepgram model (Flux, say) must not reach the next test.
  useConfigStore.setState({ deepgramConfig: initialDeepgramConfig });
});

it("offers Azure MAI Streaming in each side's cloud provider picker when its key is saved", async () => {
  savedApiKeys.add("azure_mai_streaming");
  savedApiKeys.add("azure_mai_streaming_region");
  const user = userEvent.setup();
  render(<MeetingAudioSettings />);

  for (const side of ["You", "Them"] as const) {
    await user.click(screen.getByRole("button", { name: `${side} speech-to-text provider` }));
    const maiChoice = await screen.findByRole("button", { name: "Azure MAI Streaming" });
    await user.click(maiChoice);
    expect(useConfigStore.getState().meetingAudioConfig?.[side.toLowerCase() as "you" | "them"].stt_provider)
      .toBe("azure_mai_streaming");
  }
});

it("tells the person whisper.cpp may lag, on the side that uses it and only there", () => {
  useConfigStore.setState({
    meetingAudioConfig: { ...initialConfig, them: { ...initialConfig.them, stt_provider: "whisper_cpp" } },
  });
  render(<MeetingAudioSettings />);
  expect(screen.getByTestId("whisper-live-note-them")).toHaveTextContent(whisperLiveNote());
  expect(screen.queryByTestId("whisper-live-note-you")).toBeNull();
});

it("uses MAI multilingual Auto-detect by default and keeps explicit per-side language selection", async () => {
  useConfigStore.setState({
    sttLanguage: "auto",
    meetingAudioConfig: {
      ...initialConfig,
      you: { ...initialConfig.you, stt_provider: "azure_mai_streaming" },
      them: { ...initialConfig.them, stt_provider: "azure_mai_streaming" },
    },
  });
  const user = userEvent.setup();
  render(<MeetingAudioSettings />);

  expect(screen.getByText("Azure MAI Streaming uses multilingual mode with automatic language detection by default."))
    .toBeInTheDocument();
  expect(screen.queryByRole("alert")).toBeNull();

  await choose(user, "You language", "French");
  expect(useConfigStore.getState().meetingAudioConfig?.you.language).toBe("fr-FR");
  expect(screen.queryByRole("alert")).toBeNull();
});

it.each([
  ["Vietnamese", "vi-VN"],
  ["Ukrainian", "uk-UA"],
])("allows %s to be selected in Audio & Devices", async (label, locale) => {
  useConfigStore.setState({ sttLanguage: "en-US" });
  render(<MeetingAudioSettings />);
  await choose(userEvent.setup(), /Transcription language/i, label);
  expect(useConfigStore.getState().sttLanguage).toBe(locale);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("set_stt_language", { language: locale }));
  expect(screen.getByRole("combobox", { name: /Transcription language/i })).toHaveTextContent(label);
});

it("selects Auto-detect and identifies the channel that needs a different STT engine", async () => {
  useConfigStore.setState({
    sttLanguage: "en-US",
    meetingAudioConfig: {
      ...initialConfig,
      you: { ...initialConfig.you, stt_provider: "web_speech" },
      them: { ...initialConfig.them, stt_provider: "groq_whisper" },
    },
  });
  const user = userEvent.setup();
  render(<MeetingAudioSettings />);
  const select = () => screen.getByRole("combobox", { name: /Transcription language/i });

  await choose(user, /Transcription language/i, "Auto-detect");
  expect(useConfigStore.getState().sttLanguage).toBe("auto");
  expect(select()).toHaveAccessibleDescription(
    "Auto-detect won't work for You. See its card below, or pick a language."
  );
  // Only the affected side's card carries the explanation.
  const alerts = screen.getAllByRole("alert");
  expect(alerts).toHaveLength(1);
  expect(alerts[0]).toHaveTextContent(
    "Auto-detect doesn't work with Web Speech, used for You. " +
    "Choose Deepgram Nova-3, Parakeet TDT 0.6B v3, Groq Whisper or Whisper API for that side, or pick a language."
  );

  await choose(user, /Transcription language/i, "American English");
  expect(useConfigStore.getState().sttLanguage).toBe("en-US");
  expect(select()).not.toHaveAccessibleDescription();
  expect(screen.queryByRole("alert")).toBeNull();
});

describe("the controls wait for the saved settings to load", () => {
  const gatedControls = () => [
    ...within(screen.getByRole("group", { name: "Presets" })).getAllByRole("button"),
    screen.getByRole("combobox", { name: "You source" }),
    screen.getByRole("button", { name: "You speech-to-text provider" }),
    screen.getByRole("button", { name: "Them speech-to-text provider" }),
    screen.getByRole("switch", { name: /record/i }),
  ];

  it("keeps them disabled until the config is loaded, so an edit cannot overwrite the saved settings", async () => {
    useConfigStore.setState({ _loaded: false });
    const save = vi.spyOn(useConfigStore.getState(), "setMeetingAudioConfig");
    const user = userEvent.setup();
    render(<MeetingAudioSettings />);
    const controls = gatedControls();
    expect(controls.length).toBeGreaterThan(5);
    for (const control of controls) expect(control).toBeDisabled();

    // Clicking a disabled control does nothing: nothing is saved over the placeholder config.
    for (const control of controls) await user.click(control);
    expect(save).not.toHaveBeenCalled();
    expect(useConfigStore.getState().meetingAudioConfig).toBe(initialConfig);

    act(() => useConfigStore.setState({ _loaded: true }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "You source" })).toBeEnabled());
    for (const control of gatedControls()) expect(control).toBeEnabled();
    save.mockRestore();
  });
});

describe("You: the source is one list of microphones and outputs", () => {
  it("keeps the input and output distinct when their names match, and restores the choice", async () => {
    const user = userEvent.setup();
    const view = render(<MeetingAudioSettings />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "You source" })).toBeEnabled());

    await choose(user, "You source", /Speakers or output/);
    expect(useConfigStore.getState().meetingAudioConfig?.you).toMatchObject({ device_id: 'Studio: USB "Audio"', is_input_device: false });

    view.unmount();
    render(<MeetingAudioSettings />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "You source" })).toBeEnabled());
    await user.click(screen.getByRole("combobox", { name: "You source" }));
    const list = await screen.findByRole("listbox");
    expect(within(list).getByRole("option", { name: /Speakers or output/ })).toHaveAttribute("aria-selected", "true");
    await user.click(within(list).getByRole("option", { name: /Microphone$/ }));
    expect(useConfigStore.getState().meetingAudioConfig?.you).toMatchObject({ device_id: 'Studio: USB "Audio"', is_input_device: true });
  });

  it("the default is a microphone", async () => {
    const user = userEvent.setup();
    render(<MeetingAudioSettings />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "You source" })).toBeEnabled());
    await choose(user, "You source", "Default microphone");
    expect(useConfigStore.getState().meetingAudioConfig?.you).toMatchObject({ device_id: "default", is_input_device: true });
  });
});

describe("the wizard's audio source selection (unchanged)", () => {
  it.each(["you", "them"] as const)("keeps the %s input and output distinct when their names match", async (party) => {
    const user = userEvent.setup();
    render(<AudioSetupStep />);
    const group = await screen.findAllByRole("group", { name: "Speakers / Output" });
    const output = within(group[party === "you" ? 0 : 1]).getByRole<HTMLOptionElement>("option");
    const select = output.closest("select")!;
    await waitFor(() => expect(select).toBeEnabled());

    await user.selectOptions(select, output);
    expect(useConfigStore.getState().meetingAudioConfig?.[party]).toMatchObject({
      device_id: 'Studio: USB "Audio"',
      is_input_device: false,
    });
    expect(output.selected).toBe(true);
  });
});

describe("a language for each side", () => {
  const SAME = /^Default: /;
  const side = (name: "You" | "Them" | "Room") => screen.getByRole("combobox", { name: `${name} language` });
  const pick = (name: "You" | "Them" | "Room", option: string | RegExp) => choose(userEvent.setup(), `${name} language`, option);

  afterEach(() => useMeetingStore.setState({ audioMode: "online" }));

  it("shows a picker on each card that starts on the shared language, for a config saved by an older version", async () => {
    // initialConfig has no `language`, like every config saved before this setting.
    useConfigStore.setState({ sttLanguage: "en-US" });
    const user = userEvent.setup();
    render(<MeetingAudioSettings />);
    for (const name of ["You", "Them"] as const) {
      expect(side(name)).toHaveTextContent("Default: American English");
      await user.click(side(name));
      const list = await screen.findByRole("listbox");
      // The shared list, Auto-detect included.
      const labels = within(list).getAllByRole("option").map((o) => o.textContent);
      expect(labels).toEqual(["Default: American English", ...sttLanguageOptions().map((l) => l.label)]);
      await user.keyboard("{Escape}");
    }
    // Showing the pickers saved nothing.
    expect(useConfigStore.getState().meetingAudioConfig).toEqual(initialConfig);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("names the shared language in the default option", async () => {
    useConfigStore.setState({ sttLanguage: "es-ES" });
    render(<MeetingAudioSettings />);
    expect(side("You")).toHaveTextContent("Default: Spanish");
    await act(async () => useConfigStore.setState({ sttLanguage: "auto" }));
    expect(side("Them")).toHaveTextContent("Default: Auto-detect");
  });

  it("saves a side's language into meetingAudioConfig and leaves the shared language and the other side alone", async () => {
    useConfigStore.setState({ sttLanguage: "en-US" });
    render(<MeetingAudioSettings />);

    await pick("Them", "Spanish");
    const saved = useConfigStore.getState().meetingAudioConfig!;
    expect(saved.them.language).toBe("es-ES");
    expect("language" in saved.you).toBe(false);
    expect(useConfigStore.getState().sttLanguage).toBe("en-US");
    expect(side("Them")).toHaveTextContent("Spanish");

    await pick("You", "Auto-detect");
    expect(useConfigStore.getState().meetingAudioConfig!.you.language).toBe("auto");

    // Back to "Default" drops the field, so the config has its old shape again.
    await pick("Them", SAME);
    await pick("You", SAME);
    expect(useConfigStore.getState().meetingAudioConfig).toEqual(initialConfig);
    expect("language" in useConfigStore.getState().meetingAudioConfig!.them).toBe(false);
  });

  it("names the room side Room in in-person meetings and has no picker for You", () => {
    useMeetingStore.setState({ audioMode: "in_person" });
    render(<MeetingAudioSettings />);
    expect(side("Room")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "You language" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Them language" })).toBeNull();
  });

  it("checks Auto-detect with each side's own language", async () => {
    // Shared Auto-detect, but You speaks English: only Them is judged.
    useConfigStore.setState({
      sttLanguage: "auto",
      meetingAudioConfig: {
        ...initialConfig,
        you: { ...initialConfig.you, stt_provider: "web_speech", language: "en-US" },
        them: { ...initialConfig.them, stt_provider: "azure_speech" },
      },
    });
    render(<MeetingAudioSettings />);
    let alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent("Auto-detect doesn't work with Azure Speech, used for Them.");
    expect(screen.getByRole("combobox", { name: /Transcription language/i })).toHaveAccessibleDescription(
      "Auto-detect won't work for Them. See its card below, or pick a language.",
    );

    // Them picks a language: nothing left to refuse.
    await pick("Them", "Spanish");
    expect(screen.queryByRole("alert")).toBeNull();

    // A fixed shared language, but You picks Auto-detect on a provider that can't.
    await act(async () => useConfigStore.setState({ sttLanguage: "en-US" }));
    await pick("You", "Auto-detect");
    alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent("Auto-detect doesn't work with Web Speech, used for You.");
  });

  it("uses the side's language for the provider hints", async () => {
    useConfigStore.setState({
      sttLanguage: "en-US",
      deepgramConfig: { ...useConfigStore.getState().deepgramConfig, model: "flux-general-multi" },
      meetingAudioConfig: {
        ...initialConfig,
        you: { ...initialConfig.you, stt_provider: "cartesia" },
        them: { ...initialConfig.them, stt_provider: "deepgram" },
      },
    });
    render(<MeetingAudioSettings />);
    expect(screen.queryByRole("alert")).toBeNull();

    // Ukrainian is a problem for Flux on Them only.
    await pick("Them", "Ukrainian");
    expect(screen.getByRole("alert")).toHaveTextContent("Switch from Flux to Nova-3 for Ukrainian transcription.");
    await pick("You", "Russian");
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    expect(
      screen.getByText(/Cartesia transcribes only English, French, Hindi, Japanese and Spanish/),
    ).toBeInTheDocument();

    // Sides with a language of their own ignore the shared one.
    await pick("You", "Spanish");
    await pick("Them", "American English");
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => useConfigStore.setState({ sttLanguage: "uk-UA" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the chosen languages when a preset is applied", async () => {
    useConfigStore.setState({
      meetingAudioConfig: {
        ...initialConfig,
        you: { ...initialConfig.you, language: "en-US" },
        them: { ...initialConfig.them, language: "es-ES" },
      },
    });
    const user = userEvent.setup();
    render(<MeetingAudioSettings />);
    await user.click(screen.getByRole("button", { name: "All Cloud" }));
    const saved = useConfigStore.getState().meetingAudioConfig!;
    expect(saved.preset_name).toBe("All Cloud");
    expect([saved.you.language, saved.them.language]).toEqual(["en-US", "es-ES"]);
  });
});


it("uses the active FP16 CUDA model when a side switches to GigaAM", async () => {
  const previous = useConfigStore.getState().activeModelPerEngine;
  const cuda = "gigaam-v4-stream-fp16-cuda";
  useConfigStore.setState({ activeModelPerEngine: { gigaam: cuda } });
  try {
    const user = userEvent.setup();
    render(<MeetingAudioSettings />);
    await user.click(screen.getByRole("button", { name: "Them speech-to-text provider" }));
    await user.click(await screen.findByRole("button", { name: "GigaAM Streaming" }));
    expect(useConfigStore.getState().meetingAudioConfig?.them.local_model_id).toBe(cuda);
    act(() => useConfigStore.getState().setActiveModelForEngine("gigaam", "gigaam-v4-stream-int8"));
    expect(useConfigStore.getState().meetingAudioConfig?.them.local_model_id).toBe("gigaam-v4-stream-int8");
    expect(useConfigStore.getState().meetingAudioConfig?.you.local_model_id).toBeUndefined();
  } finally {
    useConfigStore.setState({ activeModelPerEngine: previous });
  }
});

it("stores the GigaAM interval independently for each source", async () => {
  useConfigStore.setState({
    meetingAudioConfig: { ...initialConfig, you: { ...initialConfig.you, stt_provider: "gigaam" }, them: { ...initialConfig.them, stt_provider: "gigaam" } },
  });
  const user = userEvent.setup();
  render(<MeetingAudioSettings />);
  const you = screen.getByRole("combobox", { name: "You GigaAM processing interval" });
  const them = screen.getByRole("combobox", { name: "Them GigaAM processing interval" });
  expect(you).toHaveTextContent("160 ms");
  expect(them).toHaveTextContent("160 ms");
  await user.click(you);
  const list = await screen.findByRole("listbox");
  expect(within(list).getAllByRole("option").map((o) => o.textContent)).toEqual([
    "160 ms (updates soonest)",
    "320 ms",
    "640 ms (updates least often)",
  ]);
  await user.click(within(list).getByRole("option", { name: /^640/ }));
  await choose(user, "Them GigaAM processing interval", /^320/);
  expect(useConfigStore.getState().meetingAudioConfig?.you.gigaam_context_ms).toBe(640);
  expect(useConfigStore.getState().meetingAudioConfig?.them.gigaam_context_ms).toBe(320);
});
