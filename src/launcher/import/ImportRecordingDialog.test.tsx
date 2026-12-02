import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ImportProviderOption, MediaInfo } from "../../lib/types";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {}, onKeyChange: async () => () => {} }) }));

const ipc = vi.hoisted(() => ({
  pickMediaFile: vi.fn(async (): Promise<string | null> => null),
  probeMediaFile: vi.fn(),
  listImportProviders: vi.fn(),
  startImport: vi.fn(),
}));
vi.mock("../../lib/ipc", () => ipc);
const toasts = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock("../../stores/toastStore", () => toasts);

import { useConfigStore } from "../../stores/configStore";
import { useWorkspaceStore } from "../../stores/workspaceStore";
import { seedWorkspaces, ws } from "../../workspace/testUtils";
import { ImportRecordingDialog } from "./ImportRecordingDialog";
import { useImportDialog } from "./importDialogStore";
import { toLocalInput } from "./importForm";

const info: MediaInfo = {
  path: "C:/audio/Budget call.m4a",
  file_name: "Budget call.m4a",
  size_bytes: 4_200_000,
  duration_ms: 1_800_000,
  format: "M4A",
  codec: "AAC",
  sample_rate: 44100,
  channels: 2,
  has_video: false,
  recorded_at: "2026-02-10T09:30:00.000Z",
  recorded_at_source: "metadata",
};

function option(over: Partial<ImportProviderOption> = {}): ImportProviderOption {
  return { id: "groq_whisper", model: "whisper-large-v3-turbo", label: "Groq (whisper-large-v3-turbo)", detail: "Fast Whisper in the cloud. Your audio is sent to Groq.", local: false, uploads: true, diarizes: false, available: true, unavailable_reason: null, is_default: false, ...over };
}

const deepgram = option({ id: "deepgram", model: "nova-3", label: "Deepgram (nova-3)", detail: "Tells the speakers apart. Your audio is sent to Deepgram.", diarizes: true });
const whisper = option({ id: "whisper_cpp", model: "small", label: "Whisper Small (488 MB)", detail: "Stays on this PC. 488 MB on disk.", local: true, uploads: false, is_default: true });
const noKey = option({ id: "whisper_api", model: "whisper-1", label: "OpenAI (whisper-1)", detail: "Your audio is sent to OpenAI.", available: false, unavailable_reason: "Add an OpenAI key in Settings" });

beforeEach(() => {
  Object.values(ipc).forEach((f) => f.mockReset());
  toasts.showToast.mockReset();
  ipc.pickMediaFile.mockResolvedValue(null);
  ipc.probeMediaFile.mockResolvedValue(info);
  ipc.listImportProviders.mockResolvedValue([deepgram, option(), whisper, noKey]);
  ipc.startImport.mockResolvedValue({ id: "job1" });
  seedWorkspaces([ws(), ws({ id: "acme", name: "Acme", is_default: false })], "acme");
  useConfigStore.setState({ importProvider: null, sttLanguage: "en-US", meetingAudioConfig: null } as never);
  useImportDialog.setState({ open: false, path: null });
});

afterEach(() => {
  cleanup();
  useImportDialog.setState({ open: false, path: null });
});

async function openWith(path: string | null = info.path) {
  render(<ImportRecordingDialog />);
  await act(async () => useImportDialog.getState().show(path));
  if (path) await screen.findByText("Budget call.m4a");
  await waitFor(() => expect(ipc.listImportProviders).toHaveBeenCalled());
  await screen.findByRole("radio", { name: /Whisper Small/ });
}

const addButton = () => screen.getByRole("button", { name: "Add meeting" });

describe("Add a meeting from a recording", () => {
  it("opened from a drop it reads the file and shows its length, format and date", async () => {
    await openWith();
    expect(ipc.probeMediaFile).toHaveBeenCalledWith(info.path);
    expect(screen.getByText(/30 min 00 s · M4A · AAC · 4 MB/)).toBeInTheDocument();
    expect(screen.getByLabelText("Recorded on")).toHaveValue(toLocalInput(info.recorded_at));
    expect(screen.getByText("From the date in the file.")).toBeInTheDocument();
    // Untitled: the file's name is offered.
    expect(screen.getByLabelText(/Title/)).toHaveAttribute("placeholder", "Budget call");
  });

  it("opened empty it asks for a file, and Add meeting waits for one", async () => {
    await openWith(null);
    expect(screen.getByRole("button", { name: "Choose a recording" })).toBeInTheDocument();
    expect(addButton()).toBeDisabled();
    ipc.pickMediaFile.mockResolvedValueOnce("C:/audio/Budget call.m4a");
    fireEvent.click(screen.getByRole("button", { name: "Choose a recording" }));
    await screen.findByText("Budget call.m4a");
    expect(ipc.probeMediaFile).toHaveBeenCalledWith("C:/audio/Budget call.m4a");
    expect(addButton()).toBeEnabled();
  });

  it("a file that can not be read says why and can be replaced", async () => {
    ipc.probeMediaFile.mockRejectedValueOnce("NexQ can not read AC-3 audio yet. It reads WAV, MP3 and more.");
    render(<ImportRecordingDialog />);
    await act(async () => useImportDialog.getState().show("C:/audio/film.mkv"));
    expect(await screen.findByRole("alert")).toHaveTextContent("NexQ can not read AC-3 audio yet");
    expect(addButton()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Choose a recording" })).toBeEnabled();
  });

  it("starts on the provider the app suggests, with a privacy note for a cloud one", async () => {
    await openWith();
    expect(screen.getByRole("radio", { name: /Whisper Small/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/The audio stays on this PC/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Deepgram/ }));
    expect(screen.getByRole("note")).toHaveTextContent("Your audio will be sent to Deepgram to be transcribed.");
    expect(screen.getByRole("radio", { name: /Deepgram/ })).toHaveAttribute("aria-checked", "true");
  });

  it("starts on the provider used last time when it is still there", async () => {
    useConfigStore.setState({ importProvider: { id: "deepgram", model: "nova-3" } } as never);
    await openWith();
    expect(screen.getByRole("radio", { name: /Deepgram/ })).toHaveAttribute("aria-checked", "true");
  });

  it("the providers are one radio group: one tab stop, and the arrow keys move the choice and the focus", async () => {
    await openWith();
    const radio = (name: RegExp) => screen.getByRole("radio", { name });
    // The chosen one is the tab stop; the rest, and the one that is off, are not.
    expect(radio(/Whisper Small/)).toHaveAttribute("tabindex", "0");
    expect(radio(/Deepgram/)).toHaveAttribute("tabindex", "-1");
    expect(radio(/Groq/)).toHaveAttribute("tabindex", "-1");
    radio(/Whisper Small/).focus();
    // Down from the last usable one wraps to the first; the unavailable OpenAI is skipped.
    fireEvent.keyDown(radio(/Whisper Small/), { key: "ArrowDown" });
    expect(radio(/Deepgram/)).toHaveAttribute("aria-checked", "true");
    expect(radio(/Deepgram/)).toHaveFocus();
    expect(radio(/Deepgram/)).toHaveAttribute("tabindex", "0");
    expect(radio(/Whisper Small/)).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(radio(/Deepgram/), { key: "ArrowRight" });
    expect(radio(/Groq/)).toHaveAttribute("aria-checked", "true");
    expect(radio(/Groq/)).toHaveFocus();
    fireEvent.keyDown(radio(/Groq/), { key: "ArrowUp" });
    expect(radio(/Deepgram/)).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(radio(/Deepgram/), { key: "End" });
    expect(radio(/Whisper Small/)).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(radio(/Whisper Small/), { key: "Home" });
    expect(radio(/Deepgram/)).toHaveAttribute("aria-checked", "true");
  });

  it("a provider that needs a key is listed, off, with what to do", async () => {
    await openWith();
    const blocked = screen.getByRole("radio", { name: /OpenAI/ });
    expect(blocked).toBeDisabled();
    expect(blocked).toHaveTextContent("Add an OpenAI key in Settings");
  });

  it("the Them side's provider is passed on so the suggestion can follow it", async () => {
    useConfigStore.setState({ meetingAudioConfig: { you: {}, them: { role: "Them", device_id: "d", is_input_device: false, stt_provider: "deepgram", local_model_id: "nova-3" } } } as never);
    await openWith();
    expect(ipc.listImportProviders).toHaveBeenCalledWith("en-US", "deepgram", "nova-3");
  });

  it("refuses a date in the future and says so, then starts once it is fixed", async () => {
    await openWith();
    const when = screen.getByLabelText("Recorded on");
    fireEvent.change(when, { target: { value: "2999-01-01T10:00" } });
    fireEvent.click(addButton());
    expect(await screen.findByText("The date is in the future.")).toBeInTheDocument();
    expect(ipc.startImport).not.toHaveBeenCalled();
    fireEvent.change(when, { target: { value: "2026-02-10T09:30" } });
    fireEvent.click(addButton());
    await waitFor(() => expect(ipc.startImport).toHaveBeenCalled());
  });

  it("an empty date is refused", async () => {
    await openWith();
    fireEvent.change(screen.getByLabelText("Recorded on"), { target: { value: "" } });
    fireEvent.click(addButton());
    expect(await screen.findByText("Enter the date and time of the recording.")).toBeInTheDocument();
    expect(ipc.startImport).not.toHaveBeenCalled();
  });

  it("starts the import with what was chosen, remembers the provider and closes", async () => {
    await openWith();
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: "  Budget review  " } });
    fireEvent.click(screen.getByRole("radio", { name: /Deepgram/ }));
    fireEvent.click(addButton());
    await waitFor(() => expect(ipc.startImport).toHaveBeenCalledTimes(1));
    expect(ipc.startImport).toHaveBeenCalledWith({
      path: info.path,
      title: "Budget review",
      start_time: "2026-02-10T09:30:00.000Z",
      workspace_id: "acme",
      language: "en-US",
      provider: "deepgram",
      model: "nova-3",
    });
    expect(useConfigStore.getState().importProvider).toEqual({ id: "deepgram", model: "nova-3" });
    expect(toasts.showToast).toHaveBeenCalledWith(expect.stringContaining("meetings list"), "info");
    await waitFor(() => expect(useImportDialog.getState().open).toBe(false));
  });

  it("without a title the title is sent empty so the file's name is used", async () => {
    await openWith();
    fireEvent.click(addButton());
    await waitFor(() => expect(ipc.startImport).toHaveBeenCalled());
    expect(ipc.startImport.mock.calls[0][0]).toMatchObject({ title: null, provider: "whisper_cpp", model: "small", workspace_id: "acme" });
  });

  it("a refusal from the backend stays on screen and the dialog stays open", async () => {
    ipc.startImport.mockRejectedValueOnce("Deepgram: Add a Deepgram key in Settings.");
    await openWith();
    fireEvent.click(addButton());
    expect(await screen.findByText("Deepgram: Add a Deepgram key in Settings.")).toBeInTheDocument();
    expect(useImportDialog.getState().open).toBe(true);
    expect(addButton()).toBeEnabled();
  });

  it("Cancel closes it without starting anything", async () => {
    await openWith();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(useImportDialog.getState().open).toBe(false);
    expect(ipc.startImport).not.toHaveBeenCalled();
  });

  it("opens in the workspace that is open, and a fresh form each time", async () => {
    await openWith();
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: "Something" } });
    await act(async () => useImportDialog.getState().hide());
    await act(async () => useImportDialog.getState().show(info.path));
    await screen.findByText("Budget call.m4a");
    expect(screen.getByLabelText(/Title/)).toHaveValue("");
    expect(useWorkspaceStore.getState().openId).toBe("acme");
  });

  it("with nothing set up it says to add a key or a model", async () => {
    ipc.listImportProviders.mockResolvedValue([noKey]);
    render(<ImportRecordingDialog />);
    await act(async () => useImportDialog.getState().show(info.path));
    expect(await screen.findByText(/Nothing is set up to transcribe a file yet/)).toBeInTheDocument();
    fireEvent.click(addButton());
    expect(await screen.findByText("Pick how to transcribe it.")).toBeInTheDocument();
    expect(ipc.startImport).not.toHaveBeenCalled();
  });
});
