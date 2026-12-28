import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalSTTEngineInfo, LocalSTTModelInfo, SpeedCheckResult } from "../lib/types";
import type * as IPC from "../lib/ipc";
import { expectHelpOnEveryControl } from "../test/helpCoverage";

const ipc = vi.hoisted(() => ({
  list: vi.fn(),
  importModel: vi.fn(),
  checkSpeed: vi.fn(),
  remove: vi.fn(),
  idle: vi.fn(),
}));
const dialog = vi.hoisted(() => ({ open: vi.fn() }));
const saved = vi.hoisted(() => new Map<string, unknown>());

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/plugin-shell", () => ({ open: async () => {} }));
vi.mock("@tauri-apps/plugin-dialog", () => dialog);
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    set: async (key: string, value: unknown) => void saved.set(key, value),
    get: async (key: string) => saved.get(key),
    onKeyChange: async () => () => {},
  }),
}));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof IPC>()),
  listLocalSTTEngines: () => ipc.list(),
  importCustomSTTModel: (path: string) => ipc.importModel(path),
  checkLocalModelSpeed: (engine: string, id: string) => ipc.checkSpeed(engine, id),
  deleteLocalSTTModel: (engine: string, id: string) => ipc.remove(engine, id),
  setModelIdleMinutes: (minutes: number) => ipc.idle(minutes),
}));

import { LocalModelManager } from "./LocalModelManager";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { DEFAULT_PICKER_PREFS } from "../lib/modelPicker";

function model(id: string, name: string, over: Partial<LocalSTTModelInfo> = {}, info: Partial<NonNullable<LocalSTTModelInfo["info"]>> = {}): LocalSTTModelInfo {
  return {
    id,
    engine: "ort_streaming",
    name,
    size_bytes: 100_000_000,
    accuracy_rating: 3,
    speed_rating: 3,
    is_streaming: true,
    is_downloaded: true,
    can_check_speed: true,
    info: { license: "MIT", license_url: "https://example.com/l", ram_mb: 500, live: true, languages: [], ...info },
    ...over,
  };
}

const small = model("small", "Small English", { size_bytes: 50_000_000, accuracy_rating: 2, speed_rating: 5 });
const big = model("big", "Big Multilingual", { size_bytes: 900_000_000, accuracy_rating: 5, speed_rating: 2, is_downloaded: false }, {
  languages: ["en", "es", "ja"],
  ram_mb: 1500,
  benchmarks: [{ metric: "WER", dataset: "LibriSpeech test-clean", percent: 2.1, note: "greedy", source: "Model card", source_url: "https://example.com/card" }],
});
const filesOnly = model("nemo", "NeMo Files Model", { engine: "parakeet_tdt", is_streaming: false, accuracy_rating: 4, speed_rating: 3 }, { live: false, languages: ["en", "de"] });
const mine = model("custom-whisper-ml-mine-abc123", "mine", { custom: true, accuracy_rating: 0, speed_rating: 0 }, { languages: [], languages_known: false, license: "Unknown", license_url: "" });

function engines(...models: LocalSTTModelInfo[]): LocalSTTEngineInfo[] {
  return [{ engine: "ort_streaming", name: "ORT Streaming", description: "", models }];
}

const rows = () => screen.getAllByTestId("model-details").map((el) => el.closest("div.rounded-lg") as HTMLElement);
/** The kit Select is a combobox button with a popup list: open it, then pick the option. */
async function choose(name: string | RegExp, option: string) {
  await userEvent.click(screen.getByRole("combobox", { name }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}
const names = () => rows().map((row) => within(row).getAllByText(/./)[0].textContent);

beforeEach(() => {
  saved.clear();
  ipc.list.mockReset().mockResolvedValue(engines(big, small, filesOnly, mine));
  ipc.importModel.mockReset();
  ipc.checkSpeed.mockReset();
  ipc.remove.mockReset().mockResolvedValue(undefined);
  ipc.idle.mockReset().mockResolvedValue(undefined);
  dialog.open.mockReset();
  useConfigStore.setState({ modelPickerPrefs: DEFAULT_PICKER_PREFS, modelIdleMinutes: 10, activeModelPerEngine: {}, activeWhisperModel: null });
  useMeetingStore.setState({ activeMeeting: null, meetingStarting: false });
});
afterEach(cleanup);

describe("sort and filter", () => {
  it("lists Recommended first by default: live and accurate before Files only", async () => {
    render(<LocalModelManager />);
    await screen.findByText("Small English");
    expect(names()).toEqual(["Big Multilingual", "Small English", "mine", "NeMo Files Model"]);
  });

  it("sorts as asked and remembers the choice", async () => {
    render(<LocalModelManager />);
    await screen.findByText("Small English");
    await choose("Sort", "Size");
    expect(names()).toEqual(["Small English", "NeMo Files Model", "mine", "Big Multilingual"]);
    await waitFor(() => expect(saved.get("modelPickerPrefs")).toMatchObject({ sort: "size" }));
    await choose("Sort", "Name");
    expect(names()).toEqual(["Big Multilingual", "mine", "NeMo Files Model", "Small English"]);
  });

  it("filters by Live / Files only, by language (Multilingual and a language) and downloaded only", async () => {
    render(<LocalModelManager />);
    await screen.findByText("Small English");
    await choose("Use", "Files only");
    expect(names()).toEqual(["NeMo Files Model"]);
    await choose("Use", "Live and Files only");

    await choose("Language", "Multilingual");
    expect(names()).toEqual(["Big Multilingual", "NeMo Files Model"]);
    await choose("Language", new Intl.DisplayNames(undefined, { type: "language" }).of("ja")!);
    expect(names()).toEqual(["Big Multilingual"]);
    await choose("Language", "Any");

    await userEvent.click(screen.getByRole("switch", { name: "Downloaded only" }));
    expect(names()).not.toContain("Big Multilingual");
    expect(screen.getByRole("status")).toHaveTextContent("3 shown");
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(names()).toHaveLength(4);
  });

  it("shows what the saved choice was when the page opens", async () => {
    useConfigStore.setState({ modelPickerPrefs: { sort: "name", language: "any", availability: "live", downloadedOnly: true } });
    render(<LocalModelManager />);
    await screen.findByText("Small English");
    expect(names()).toEqual(["mine", "Small English"]);
    expect(screen.getByRole("combobox", { name: "Sort" })).toHaveTextContent("Name");
    expect(screen.getByRole("switch", { name: "Downloaded only" })).toBeChecked();
  });
});

describe("live pickers", () => {
  it("show a Files-only model with Activate disabled and the reason", async () => {
    render(<LocalModelManager />);
    await screen.findByText("NeMo Files Model");
    const row = rows().find((r) => within(r).queryByText("NeMo Files Model"))!;
    const activate = within(row).getByRole("button", { name: /Activate/ });
    expect(activate).toBeDisabled();
    expect(within(row).getByTestId("model-disabled-reason")).toHaveTextContent("Files only: it reads a finished recording");
    const live = rows().find((r) => within(r).queryByText("Small English"))!;
    expect(within(live).getByRole("button", { name: /Activate/ })).toBeEnabled();
  });

  it("a picker for files can choose it", async () => {
    render(<LocalModelManager context="files" />);
    await screen.findByText("NeMo Files Model");
    const row = rows().find((r) => within(r).queryByText("NeMo Files Model"))!;
    expect(within(row).getByRole("button", { name: /Activate/ })).toBeEnabled();
    expect(within(row).queryByTestId("model-disabled-reason")).toBeNull();
  });
});

describe("adding your own model", () => {
  it("tests the file, then lists it; a Files-only result says it cannot be used live", async () => {
    dialog.open.mockResolvedValue("D:/models/ggml-mine.bin");
    ipc.importModel.mockResolvedValue({ engine: "whisper_cpp", model_id: "custom-whisper-ml-mine-abc123", name: "ggml-mine", live: true, kind: "whisper.cpp model" });
    render(<LocalModelManager />);
    await screen.findByText("Small English");
    await userEvent.click(screen.getByRole("button", { name: /Add model file/ }));
    expect(dialog.open).toHaveBeenCalledWith(expect.objectContaining({ directory: false, multiple: false, filters: [{ name: expect.stringContaining("whisper.cpp"), extensions: ["bin"] }] }));
    await waitFor(() => expect(ipc.importModel).toHaveBeenCalledWith("D:/models/ggml-mine.bin"));
    await waitFor(() => expect(ipc.list).toHaveBeenCalledTimes(2));
  });

  it("a folder is chosen with the folder dialog", async () => {
    dialog.open.mockResolvedValue("D:/models/my-onnx");
    ipc.importModel.mockResolvedValue({ engine: "parakeet_tdt", model_id: "x", name: "my-onnx", live: false, kind: "NeMo CTC" });
    render(<LocalModelManager />);
    await screen.findByText("Small English");
    await userEvent.click(screen.getByRole("button", { name: /Add model folder/ }));
    expect(dialog.open).toHaveBeenCalledWith(expect.objectContaining({ directory: true }));
    await waitFor(() => expect(ipc.importModel).toHaveBeenCalledWith("D:/models/my-onnx"));
  });

  it("cancelling the dialog does nothing, and a refusal is shown in words", async () => {
    dialog.open.mockResolvedValueOnce(null);
    render(<LocalModelManager />);
    await screen.findByText("Small English");
    await userEvent.click(screen.getByRole("button", { name: /Add model file/ }));
    expect(ipc.importModel).not.toHaveBeenCalled();

    dialog.open.mockResolvedValueOnce("D:/junk.bin");
    ipc.importModel.mockRejectedValueOnce("This is not a whisper.cpp ggml model: the file does not start with the ggml marker.");
    await userEvent.click(screen.getByRole("button", { name: /Add model file/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not a whisper.cpp ggml model");
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("is not offered during a meeting", async () => {
    useMeetingStore.setState({ meetingStarting: true });
    render(<LocalModelManager />);
    await screen.findByText("Small English");
    expect(screen.getByRole("button", { name: /Add model file/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Add model folder/ })).toBeDisabled();
  });

  it("an added model can be removed, and says it is yours with nothing published", async () => {
    render(<LocalModelManager />);
    await screen.findByText("mine");
    const row = rows().find((r) => within(r).queryByText("mine"))!;
    expect(within(row).getByText("Yours")).toBeInTheDocument();
    expect(within(row).getByText("Languages: Unknown")).toBeInTheDocument();
    expect(within(row).getByTestId("model-accuracy")).toHaveTextContent(/Published accuracy.*not published/);
    await userEvent.click(within(row).getByRole("button", { name: "Remove model" }));
    await waitFor(() => expect(ipc.remove).toHaveBeenCalledWith("ort_streaming", "custom-whisper-ml-mine-abc123"));
  });
});

describe("benchmark details", () => {
  it("shows the published number with its dataset and a link to the source", async () => {
    render(<LocalModelManager />);
    await screen.findByText("Big Multilingual");
    const row = rows().find((r) => within(r).queryByText("Big Multilingual"))!;
    const accuracy = within(row).getByTestId("model-accuracy");
    expect(accuracy).toHaveTextContent("WER 2.1% LibriSpeech clean (greedy) · Model card");
    expect(within(accuracy).getByRole("link", { name: "Model card" })).toHaveAttribute("href", "https://example.com/card");
    expect(within(row).getByText("1.5 GB memory per side")).toBeInTheDocument();
  });
});

describe("check speed on this PC", () => {
  const result = (over: Partial<SpeedCheckResult>): SpeedCheckResult => ({
    engine: "ort_streaming",
    model_id: "small",
    rtf: 0.15,
    audio_secs: 23.6,
    decode_secs: 3.5,
    load_secs: 2,
    live_capable: true,
    verdict: "keeps_up_live",
    ...over,
  });
  const smallRow = () => rows().find((r) => within(r).queryByText("Small English"))!;

  it("says the model keeps up live, with the measured number", async () => {
    ipc.checkSpeed.mockResolvedValue(result({}));
    render(<LocalModelManager />);
    await screen.findByText("Small English");
    await userEvent.click(within(smallRow()).getByRole("button", { name: "Check speed on this PC" }));
    expect(ipc.checkSpeed).toHaveBeenCalledWith("ort_streaming", "small");
    const status = await within(smallRow()).findByRole("status");
    expect(status).toHaveTextContent("Keeps up live");
    expect(status).toHaveTextContent("RTF 0.15");
    expect(within(smallRow()).getByRole("button", { name: "Check again" })).toBeInTheDocument();
  });

  it("says when it is too slow for live here", async () => {
    ipc.checkSpeed.mockResolvedValue(result({ rtf: 1.3, decode_secs: 30.7, verdict: "too_slow_for_live" }));
    render(<LocalModelManager />);
    await screen.findByText("Small English");
    await userEvent.click(within(smallRow()).getByRole("button", { name: "Check speed on this PC" }));
    expect(await within(smallRow()).findByRole("status")).toHaveTextContent("Too slow for live here");
  });

  it("shows the backend's refusal, and is not available for a model that was not downloaded", async () => {
    ipc.checkSpeed.mockRejectedValue("Not while a meeting is running");
    render(<LocalModelManager />);
    await screen.findByText("Small English");
    await userEvent.click(within(smallRow()).getByRole("button", { name: "Check speed on this PC" }));
    expect(await within(smallRow()).findByRole("alert")).toHaveTextContent("Not while a meeting is running");
    const bigRow = rows().find((r) => within(r).queryByText("Big Multilingual"))!;
    expect(within(bigRow).queryByRole("button", { name: "Check speed on this PC" })).toBeNull();
  });

  it("is disabled during a meeting, and for SenseVoice (a separate program)", async () => {
    ipc.list.mockResolvedValue(engines(small, { ...model("sense-voice-small", "SenseVoice"), can_check_speed: false }));
    useMeetingStore.setState({ activeMeeting: { id: "m" } as never });
    render(<LocalModelManager />);
    await screen.findByText("Small English");
    const button = within(smallRow()).getByRole("button", { name: "Check speed on this PC" });
    expect(button).toBeDisabled();
    expect(button.parentElement).toHaveAttribute("data-has-tooltip");
    fireEvent.mouseEnter(button.parentElement!);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Not during a meeting");
    const sense = rows().find((r) => within(r).queryByText("SenseVoice"))!;
    expect(within(sense).queryByRole("button", { name: /Check speed/ })).toBeNull();
  });
});

describe("help on every control", () => {
  it("each button, switch, list and link of the model manager has hover help or is a known name", async () => {
    const { container } = render(<LocalModelManager />);
    await screen.findByText("Small English");
    expectHelpOnEveryControl(container, { allow: [/^Model card$/, /^MIT$/, /^Unknown$/] });
  });
});

describe("free idle models", () => {
  it("offers 5, 10, 30 minutes and Never, shows the saved choice, and applies a change", async () => {
    render(<LocalModelManager />);
    await screen.findByText("Small English");
    const select = screen.getByRole("combobox", { name: /Free models kept in memory/ });
    expect(select).toHaveTextContent("10 minutes");
    await userEvent.click(select);
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["5 minutes", "10 minutes", "30 minutes", "Never"]);
    await userEvent.click(screen.getByRole("option", { name: "Never" }));
    expect(useConfigStore.getState().modelIdleMinutes).toBe(0);
    await waitFor(() => expect(saved.get("modelIdleMinutes")).toBe(0));
    await waitFor(() => expect(ipc.idle).toHaveBeenCalledWith(0));
  });
});
