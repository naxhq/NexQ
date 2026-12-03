import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalSTTEngineInfo, ModelDownloadProgress } from "../../lib/types";
import { expectHelpOnEveryControl } from "../../test/helpCoverage";
import { expectNoAxeViolations } from "../../test/axe";

const saved = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async (key: string) => saved.get(key),
    set: async (key: string, value: unknown) => void saved.set(key, value),
    onKeyChange: async () => () => {},
  }),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));

const net = vi.hoisted(() => ({
  keys: {} as Record<string, boolean>,
  engines: [] as unknown[],
  download: vi.fn(async (_engine: string, _id: string) => {}),
  cancel: vi.fn(async (_engine: string, _id: string) => {}),
  handlers: new Set<(e: unknown) => void>(),
}));
vi.mock("../../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/ipc")>()),
  hasApiKey: async (provider: string) => net.keys[provider] ?? false,
  listLocalSTTEngines: async () => net.engines,
  downloadLocalSTTModel: (e: string, id: string) => net.download(e, id),
  cancelModelDownload: (e: string, id: string) => net.cancel(e, id),
}));
vi.mock("../../lib/events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/events")>()),
  onModelDownloadProgress: async (handler: (e: unknown) => void) => {
    net.handlers.add(handler);
    return () => void net.handlers.delete(handler);
  },
}));

import { STTSetupStep } from "./STTSetupStep";
import { useConfigStore } from "../../stores/configStore";
import { useSttSetupStore } from "../../stores/sttSetupStore";
import { resetListeningForTests, useLocalDownloadStore } from "../../stores/localDownloadStore";

const LARGE = "parakeet-tdt-0.6b-v3-int8";
const SMALL = "parakeet-tdt-ctc-110m-int8";

function engines(downloaded: string[] = []): LocalSTTEngineInfo[] {
  const model = (id: string, name: string, size: number) => ({
    id,
    engine: "parakeet_tdt",
    name,
    size_bytes: size,
    accuracy_rating: 5,
    speed_rating: 3,
    is_streaming: false,
    is_downloaded: downloaded.includes(id),
  });
  return [
    {
      engine: "parakeet_tdt",
      name: "Parakeet TDT",
      description: "",
      models: [model(LARGE, "Parakeet TDT 0.6B v3", 487_587_840), model(SMALL, "Parakeet CTC 110M", 104_857_600)],
    },
  ];
}

function progress(over: Partial<ModelDownloadProgress> & Pick<ModelDownloadProgress, "status">): ModelDownloadProgress {
  return { engine: "parakeet_tdt", model_id: LARGE, downloaded_bytes: 0, total_bytes: 487_587_840, percent: 0, ...over };
}

async function emit(e: ModelDownloadProgress) {
  await act(async () => net.handlers.forEach((h) => h(e)));
}

async function freshInstall() {
  saved.clear();
  useConfigStore.setState({ meetingAudioConfig: null, _loaded: false });
  await useConfigStore.getState().loadConfig();
}

beforeEach(async () => {
  net.keys = {};
  net.engines = engines();
  net.download.mockClear();
  net.cancel.mockClear();
  net.handlers.clear();
  vi.spyOn(console, "log").mockImplementation(() => {});
  useLocalDownloadStore.getState().reset();
  resetListeningForTests();
  useSttSetupStore.setState({ engines: null });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("speech step on a fresh install", () => {
  it("leads with 'On this PC (recommended)' and both sides already on Parakeet, the online engines below", async () => {
    await freshInstall();
    render(<STTSetupStep />);
    const local = await screen.findByRole("region", { name: /On this PC \(recommended\)/ });
    expect(within(local).getByRole("radio", { name: /Parakeet TDT 0.6B v3/ })).toHaveAttribute("aria-checked", "true");
    expect(within(local).getByRole("radio", { name: /Smaller: Parakeet 110M/ })).toHaveAttribute("aria-checked", "false");
    expect(local).toHaveTextContent("465 MB, 25 languages");
    expect(local).toHaveTextContent("English, 100 MB");
    expect(local).toHaveTextContent("Used for You and Them.");
    // the local card comes before the online heading in the page
    const all = document.body.textContent ?? "";
    expect(all.indexOf("On this PC (recommended)")).toBeLessThan(all.indexOf("Or send audio to an online service"));
    const cfg = useConfigStore.getState().meetingAudioConfig!;
    expect([cfg.you.stt_provider, cfg.them.stt_provider]).toEqual(["parakeet_tdt", "parakeet_tdt"]);
  });

  it("opening the step changes nothing and reaches no online engine: no download, no engine picked", async () => {
    await freshInstall();
    const before = JSON.stringify(useConfigStore.getState().meetingAudioConfig);
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no network in this test"));
    render(<STTSetupStep />);
    await screen.findByRole("region", { name: /On this PC/ });
    await waitFor(() => expect(screen.getAllByRole("img", { name: "API key missing" }).length).toBeGreaterThan(0));
    expect(net.download).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(JSON.stringify(useConfigStore.getState().meetingAudioConfig)).toBe(before);
    for (const radio of screen.getAllByRole("radio", { name: /Deepgram|Web Speech|Whisper API|Groq|Cartesia|Azure/ })) {
      expect(radio).toHaveAttribute("aria-checked", "false");
    }
  });

  it("says where the audio goes for every online engine, Web Speech included", async () => {
    await freshInstall();
    render(<STTSetupStep />);
    await screen.findByRole("region", { name: /On this PC/ });
    const where: Array<[RegExp, RegExp]> = [
      [/Web Speech API/, /microphone audio goes to an online speech service/],
      [/Deepgram/, /Audio goes to Deepgram, online/],
      [/Whisper API/, /Audio goes to OpenAI/],
      [/Azure MAI Streaming/, /Audio goes to Microsoft Azure/],
      [/Groq Whisper/, /Audio goes to Groq/],
      [/Cartesia/, /Audio goes to Cartesia/],
    ];
    for (const [name, line] of where) {
      const radios = screen.getAllByRole("radio", { name });
      expect(radios.length).toBeGreaterThan(0);
      expect(radios[0]).toHaveTextContent(line);
    }
    const mai = screen.getAllByRole("radio", { name: /Azure MAI Streaming/ });
    expect(mai).toHaveLength(2);
    for (const choice of mai) expect(choice).toHaveTextContent("Public Preview");
  });

  it("Web Speech is not offered for Them", async () => {
    await freshInstall();
    render(<STTSetupStep />);
    const groups = await screen.findAllByRole("radiogroup");
    // the model group, You, Them
    expect(groups).toHaveLength(3);
    expect(within(groups[1]).getByRole("radio", { name: /Web Speech API/ })).toBeInTheDocument();
    expect(within(groups[2]).queryByRole("radio", { name: /Web Speech API/ })).toBeNull();
    expect(screen.getByText(/Web Speech is not offered for Them/)).toBeInTheDocument();
  });

  it("picking an online engine for one side changes only that side, on a click", async () => {
    await freshInstall();
    render(<STTSetupStep />);
    const groups = await screen.findAllByRole("radiogroup");
    fireEvent.click(within(groups[2]).getByRole("radio", { name: /Deepgram/ }));
    const cfg = useConfigStore.getState().meetingAudioConfig!;
    expect(cfg.them.stt_provider).toBe("deepgram");
    expect(cfg.them.local_model_id).toBeUndefined();
    expect(cfg.you.stt_provider).toBe("parakeet_tdt");
    expect(cfg.you.local_model_id).toBe(LARGE);
    expect(await screen.findByText(/Deepgram needs an API key/)).toHaveTextContent("Or use the on this PC option above");
    expect(screen.getByText("Used for You only. Them is set to an online service below.")).toBeInTheDocument();
    // the button brings Them back
    fireEvent.click(screen.getByRole("button", { name: "Use it for both sides" }));
    expect(useConfigStore.getState().meetingAudioConfig!.them.stt_provider).toBe("parakeet_tdt");
  });

  it("shows no missing-key note when the key is saved", async () => {
    net.keys.deepgram = true;
    await freshInstall();
    render(<STTSetupStep />);
    const groups = await screen.findAllByRole("radiogroup");
    fireEvent.click(within(groups[2]).getByRole("radio", { name: /Deepgram/ }));
    await screen.findAllByRole("img", { name: "API key saved" });
    expect(screen.queryByText(/needs an API key/)).toBeNull();
  });

  it("choosing the smaller model puts both sides on it", async () => {
    await freshInstall();
    render(<STTSetupStep />);
    fireEvent.click(await screen.findByRole("radio", { name: /Smaller: Parakeet 110M/ }));
    const cfg = useConfigStore.getState().meetingAudioConfig!;
    expect([cfg.you.local_model_id, cfg.them.local_model_id]).toEqual([SMALL, SMALL]);
    expect(useConfigStore.getState().activeModelPerEngine.parakeet_tdt).toBe(SMALL);
    expect(screen.getByRole("button", { name: "Download 100 MB" })).toBeInTheDocument();
  });

  it("has help on every control and no accessibility violations", async () => {
    await freshInstall();
    const { container } = render(<STTSetupStep />);
    await screen.findByRole("region", { name: /On this PC/ });
    expectHelpOnEveryControl(container);
    await expectNoAxeViolations(container);
  });
});

describe("the download: progress, cancel, try again", () => {
  it("downloads on a click, shows progress, and ends on 'ready' with the models read again", async () => {
    await freshInstall();
    render(<STTSetupStep />);
    const button = await screen.findByRole("button", { name: "Download 465 MB" });
    expect(screen.getByText("Not downloaded yet. Meetings cannot start on it until it is.")).toBeInTheDocument();
    fireEvent.click(button);
    await waitFor(() => expect(net.download).toHaveBeenCalledWith("parakeet_tdt", LARGE));

    await emit(progress({ status: "downloading", downloaded_bytes: 200 * 1024 * 1024, percent: 43 }));
    const bar = await screen.findByRole("progressbar", { name: "Download progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "43");
    expect(screen.getByText("200 MB of 465 MB")).toBeInTheDocument();
    expect(screen.getByText(/The download keeps running/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Download/ })).toBeNull();

    await emit(progress({ status: "extracting", percent: 100 }));
    expect(screen.getByText("Unpacking...")).toBeInTheDocument();

    net.engines = engines([LARGE]);
    await emit(progress({ status: "complete", percent: 100 }));
    expect(await screen.findByText("Downloaded and ready. Works offline.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Download|Cancel|Try again/ })).toBeNull();
    await waitFor(() => expect(useSttSetupStore.getState().engines?.[0].models[0].is_downloaded).toBe(true));
  });

  it("cancel stops it and asks the backend, then 'Try again' starts it from the beginning", async () => {
    await freshInstall();
    render(<STTSetupStep />);
    fireEvent.click(await screen.findByRole("button", { name: "Download 465 MB" }));
    await emit(progress({ status: "downloading", downloaded_bytes: 10 * 1024 * 1024, percent: 2 }));

    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(net.cancel).toHaveBeenCalledWith("parakeet_tdt", LARGE));
    expect(await screen.findByText("Cancelling...")).toBeInTheDocument();

    await emit(progress({ status: "cancelled" }));
    expect(await screen.findByText("The download was cancelled. Nothing was kept.")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();

    net.download.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(net.download).toHaveBeenCalledTimes(1));
    await emit(progress({ status: "downloading", percent: 5, downloaded_bytes: 24 * 1024 * 1024 }));
    expect(await screen.findByRole("progressbar", { name: "Download progress" })).toHaveAttribute("aria-valuenow", "5");
  });

  it("a failed download says so plainly and can be tried again", async () => {
    await freshInstall();
    render(<STTSetupStep />);
    fireEvent.click(await screen.findByRole("button", { name: "Download 465 MB" }));
    await emit(progress({ status: "downloading", percent: 60, downloaded_bytes: 280 * 1024 * 1024 }));
    await emit(progress({ status: "error", percent: 60 }));
    expect(await screen.findByText(/The download did not finish\. Check your internet connection, then try again\./)).toBeInTheDocument();
    net.download.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(net.download).toHaveBeenCalledTimes(1));
  });

  it("a download the backend refuses to start shows its reason, and again can be retried", async () => {
    await freshInstall();
    net.download.mockRejectedValueOnce("Model manager not initialized");
    render(<STTSetupStep />);
    fireEvent.click(await screen.findByRole("button", { name: "Download 465 MB" }));
    expect(await screen.findByText("The download did not finish: Model manager not initialized")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(net.download).toHaveBeenCalledTimes(2));
  });

  it("a second press while it runs starts nothing twice", async () => {
    await freshInstall();
    render(<STTSetupStep />);
    const button = await screen.findByRole("button", { name: "Download 465 MB" });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(net.download).toHaveBeenCalled());
    expect(net.download).toHaveBeenCalledTimes(1);
  });

  it("remembers a running download when the step is opened again", async () => {
    await freshInstall();
    const first = render(<STTSetupStep />);
    fireEvent.click(await screen.findByRole("button", { name: "Download 465 MB" }));
    await emit(progress({ status: "downloading", percent: 30, downloaded_bytes: 140 * 1024 * 1024 }));
    first.unmount();
    render(<STTSetupStep />);
    expect(await screen.findByRole("progressbar", { name: "Download progress" })).toHaveAttribute("aria-valuenow", "30");
    expect(screen.queryByRole("button", { name: /^Download/ })).toBeNull();
  });

  it("an already downloaded model shows ready at once, with no download button", async () => {
    net.engines = engines([LARGE]);
    await freshInstall();
    render(<STTSetupStep />);
    expect(await screen.findByText("Downloaded and ready. Works offline.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Download/ })).toBeNull();
  });
});

describe("a config saved by an earlier version", () => {
  const side = (role: "You" | "Them", provider: string, input: boolean) => ({ role, device_id: "default", is_input_device: input, stt_provider: provider });
  const audio = (preset: string | null) => ({ you: side("You", "web_speech", true), them: side("Them", "deepgram", false), recording_enabled: false, preset_name: preset });
  // v3.1.0: Web Speech for You and Deepgram for Them, an AI provider, a finished first run.
  // v3.3.0 adds the Them source, a proxy and the name of the preset that was applied.
  const V310 = () => new Map<string, unknown>([["sttProvider", "deepgram"], ["llmProvider", "openai"], ["firstRunCompleted", true], ["meetingAudioConfig", audio(null)]]);
  const V330 = () => {
    const m = V310();
    m.set("meetingAudioConfig", audio("Best Quality"));
    m.set("themAudioSource", { kind: "all" });
    m.set("proxy", { mode: "system" });
    return m;
  };

  for (const [name, make] of [["v3.1.0", V310], ["v3.3.0", V330]] as const) {
    it(`${name}: the step shows what was saved, opening it changes nothing, and nothing is downloaded`, async () => {
      saved.clear();
      for (const [k, v] of make()) saved.set(k, structuredClone(v));
      useConfigStore.setState({ meetingAudioConfig: null, _loaded: false });
      await useConfigStore.getState().loadConfig();
      const before = JSON.stringify(useConfigStore.getState().meetingAudioConfig);
      expect(JSON.parse(before)).toEqual(make().get("meetingAudioConfig"));

      render(<STTSetupStep />);
      const groups = await screen.findAllByRole("radiogroup");
      expect(within(groups[1]).getByRole("radio", { name: /Web Speech API/ })).toHaveAttribute("aria-checked", "true");
      expect(within(groups[2]).getByRole("radio", { name: /Deepgram/ })).toHaveAttribute("aria-checked", "true");
      expect(screen.getByText("Not used yet. Both sides are set to an online service below.")).toBeInTheDocument();
      await waitFor(() => expect(screen.getAllByRole("img", { name: /API key/ }).length).toBeGreaterThan(0));
      expect(JSON.stringify(useConfigStore.getState().meetingAudioConfig)).toBe(before);
      expect(net.download).not.toHaveBeenCalled();
    });
  }
});
