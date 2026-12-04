import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));
const ipc = vi.hoisted(() => ({ listImportProviders: vi.fn(), startRetranscribe: vi.fn() }));
vi.mock("../../lib/ipc", () => ipc);
vi.mock("../../stores/toastStore", () => ({ showToast: vi.fn() }));

import { RetranscribeDialog } from "./RetranscribeDialog";
import type { ImportProviderOption, RetranscribeInfo } from "../../lib/types";

const option = (id: string, model: string | null, over: Partial<ImportProviderOption> = {}): ImportProviderOption => ({
  id,
  model,
  label: id === "deepgram" ? "Deepgram (nova-3)" : id === "groq_whisper" ? "Groq (whisper-large-v3-turbo)" : "whisper.cpp (large-v3)",
  detail: id === "deepgram" ? "Fast, tells speakers apart" : "On this PC",
  local: id !== "deepgram" && id !== "groq_whisper",
  uploads: id === "deepgram" || id === "groq_whisper",
  diarizes: id === "deepgram",
  available: true,
  unavailable_reason: null,
  is_default: id === "whisper_cpp",
  ...over,
});
const OPTIONS = [option("whisper_cpp", "large-v3"), option("deepgram", "nova-3")];
const SPLIT: RetranscribeInfo = { available: true, reason: null, layout: "split", running_job: null };
const MIXED: RetranscribeInfo = { available: true, reason: null, layout: "mixed", running_job: null };

function mount(info: RetranscribeInfo | null, over: Partial<React.ComponentProps<typeof RetranscribeDialog>> = {}) {
  const props = { open: true, onClose: vi.fn(), meetingId: "m1", info, onStarted: vi.fn(), ...over };
  render(<RetranscribeDialog {...props} />);
  return props;
}

beforeEach(() => {
  ipc.listImportProviders.mockResolvedValue(OPTIONS);
  ipc.startRetranscribe.mockResolvedValue({});
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Transcribe again", () => {
  it("starts on the suggested provider and uses it for both sides of a recording that kept them apart", async () => {
    const props = mount(SPLIT);
    await screen.findByRole("radio", { name: /whisper\.cpp/ });
    await waitFor(() => expect(screen.getByRole("radio", { name: /whisper\.cpp/ })).toHaveAttribute("aria-checked", "true"));
    await userEvent.click(screen.getByRole("button", { name: "Transcribe again" }));
    await waitFor(() => expect(ipc.startRetranscribe).toHaveBeenCalledTimes(1));
    expect(ipc.startRetranscribe.mock.calls[0][0]).toMatchObject({ meeting_id: "m1", you_provider: "whisper_cpp", you_model: "large-v3", them_provider: "whisper_cpp", them_model: "large-v3" });
    expect(props.onStarted).toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalled();
  });

  it("lets the microphone have its own provider", async () => {
    mount(SPLIT);
    await screen.findByRole("radio", { name: /Deepgram/ });
    await userEvent.click(screen.getByRole("switch", { name: /another provider for my microphone/ }));
    const mic = screen.getByRole("radiogroup", { name: "Transcribe my microphone with" });
    await userEvent.click(within(mic).getByRole("radio", { name: /Deepgram/ }));
    await userEvent.click(screen.getByRole("button", { name: "Transcribe again" }));
    await waitFor(() => expect(ipc.startRetranscribe).toHaveBeenCalled());
    expect(ipc.startRetranscribe.mock.calls[0][0]).toMatchObject({ you_provider: "deepgram", them_provider: "whisper_cpp" });
  });

  it("an older recording has one track: no second provider, and it says how the speakers are found", async () => {
    mount(MIXED);
    await screen.findByRole("radio", { name: /whisper\.cpp/ });
    expect(screen.queryByRole("switch", { name: /my microphone/ })).toBeNull();
    expect(screen.getByText(/overlaps most in time/)).toBeTruthy();
  });

  it("says the audio is sent away when a cloud provider is picked, and that it stays here otherwise", async () => {
    mount(SPLIT);
    await screen.findByRole("radio", { name: /Deepgram/ });
    expect(screen.getByText(/stays on this PC/)).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: /Deepgram/ }));
    expect(screen.getByText(/Your audio is sent to Deepgram to be transcribed/)).toBeTruthy();
  });

  it("cannot be started when the recording is gone, and says why", async () => {
    mount({ available: false, reason: "The recording of this meeting is gone, so it can not be transcribed again.", layout: "mixed", running_job: null });
    await screen.findByRole("radio", { name: /whisper\.cpp/ });
    expect(screen.getByRole("alert").textContent).toContain("is gone");
    expect(screen.getByRole("button", { name: "Transcribe again" })).toBeDisabled();
  });

  it("shows what the app said when it could not be started, and stays open", async () => {
    ipc.startRetranscribe.mockRejectedValue("Add a Deepgram key in Settings first.");
    const props = mount(SPLIT);
    await screen.findByRole("radio", { name: /whisper\.cpp/ });
    await userEvent.click(screen.getByRole("button", { name: "Transcribe again" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Add a Deepgram key");
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it("names every cloud service when the two sides use different ones", async () => {
    ipc.listImportProviders.mockResolvedValue([...OPTIONS, option("groq_whisper", "whisper-large-v3-turbo")]);
    mount(SPLIT);
    await screen.findByRole("radio", { name: /Groq/ });
    await userEvent.click(screen.getByRole("switch", { name: /another provider for my microphone/ }));
    await userEvent.click(within(screen.getByRole("radiogroup", { name: "Transcribe the other people with" })).getByRole("radio", { name: /Deepgram/ }));
    await userEvent.click(within(screen.getByRole("radiogroup", { name: "Transcribe my microphone with" })).getByRole("radio", { name: /Groq/ }));
    expect(screen.getByText(/Your audio is sent to Deepgram and Groq to be transcribed/)).toBeTruthy();
  });

  it("names a service once when both sides use it", async () => {
    mount(SPLIT);
    await screen.findByRole("radio", { name: /Deepgram/ });
    await userEvent.click(screen.getByRole("radio", { name: /Deepgram/ }));
    await userEvent.click(screen.getByRole("switch", { name: /another provider for my microphone/ }));
    await userEvent.click(within(screen.getByRole("radiogroup", { name: "Transcribe my microphone with" })).getByRole("radio", { name: /Deepgram/ }));
    expect(screen.getByText(/Your audio is sent to Deepgram to be transcribed/)).toBeTruthy();
  });
});

describe("Transcribe again for a meeting kept out of AI", () => {
  async function pickDeepgram() {
    await screen.findByRole("radio", { name: /Deepgram/ });
    await userEvent.click(screen.getByRole("radio", { name: /Deepgram/ }));
  }

  it("asks first before the recording goes to a cloud service, and starts only on a yes", async () => {
    const props = mount(MIXED, { aiPrivate: true });
    await pickDeepgram();
    await userEvent.click(screen.getByRole("button", { name: "Transcribe again" }));
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent("Send this private recording to a cloud service?");
    expect(ask).toHaveTextContent("uploaded to Deepgram");
    expect(ipc.startRetranscribe).not.toHaveBeenCalled();
    await userEvent.click(within(ask).getByRole("button", { name: "Upload and transcribe" }));
    await waitFor(() => expect(ipc.startRetranscribe).toHaveBeenCalledTimes(1));
    expect(ipc.startRetranscribe.mock.calls[0][0]).toMatchObject({ them_provider: "deepgram", confirm_private: true });
    expect(props.onStarted).toHaveBeenCalled();
  });

  it("keeps the dialog and its choices when the answer is no", async () => {
    const props = mount(MIXED, { aiPrivate: true });
    await pickDeepgram();
    await userEvent.click(screen.getByRole("button", { name: "Transcribe again" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(ipc.startRetranscribe).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(await screen.findByRole("radio", { name: /Deepgram/ })).toHaveAttribute("aria-checked", "true");
  });

  it("asks nothing for a model on this PC, and sends no yes the backend would not need", async () => {
    mount(MIXED, { aiPrivate: true });
    await screen.findByRole("radio", { name: /whisper\.cpp/ });
    await waitFor(() => expect(screen.getByRole("radio", { name: /whisper\.cpp/ })).toHaveAttribute("aria-checked", "true"));
    await userEvent.click(screen.getByRole("button", { name: "Transcribe again" }));
    await waitFor(() => expect(ipc.startRetranscribe).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(ipc.startRetranscribe.mock.calls[0][0]).not.toHaveProperty("confirm_private");
  });

  it("asks nothing for a meeting that is not private, even with a cloud service", async () => {
    mount(MIXED);
    await pickDeepgram();
    await userEvent.click(screen.getByRole("button", { name: "Transcribe again" }));
    await waitFor(() => expect(ipc.startRetranscribe).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(ipc.startRetranscribe.mock.calls[0][0]).not.toHaveProperty("confirm_private");
  });
});

describe("the provider list with the keyboard", () => {
  beforeEach(() => {
    ipc.listImportProviders.mockResolvedValue([
      option("whisper_cpp", "large-v3"),
      option("groq_whisper", "whisper-large-v3-turbo", { available: false, unavailable_reason: "Add a Groq key in Settings" }),
      option("deepgram", "nova-3"),
    ]);
  });

  it("has one tab stop, the chosen provider", async () => {
    mount(SPLIT);
    const local = await screen.findByRole("radio", { name: /whisper\.cpp/ });
    await waitFor(() => expect(local).toHaveAttribute("aria-checked", "true"));
    expect(local).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("radio", { name: /Deepgram/ })).toHaveAttribute("tabindex", "-1");
  });

  it("the arrows move the choice and the focus, skip a provider that is not available, and wrap round", async () => {
    mount(SPLIT);
    const local = await screen.findByRole("radio", { name: /whisper\.cpp/ });
    await waitFor(() => expect(local).toHaveAttribute("aria-checked", "true"));
    local.focus();
    await userEvent.keyboard("{ArrowDown}");
    const deepgram = screen.getByRole("radio", { name: /Deepgram/ });
    expect(deepgram).toHaveAttribute("aria-checked", "true");
    expect(deepgram).toHaveFocus();
    expect(screen.getByRole("radio", { name: /Groq/ })).toHaveAttribute("aria-checked", "false");
    await userEvent.keyboard("{ArrowDown}");
    expect(local).toHaveFocus();
    expect(local).toHaveAttribute("aria-checked", "true");
    await userEvent.keyboard("{ArrowUp}");
    expect(deepgram).toHaveFocus();
  });

  it("Home and End go to the first and the last provider that can be used", async () => {
    mount(SPLIT);
    const local = await screen.findByRole("radio", { name: /whisper\.cpp/ });
    await waitFor(() => expect(local).toHaveAttribute("aria-checked", "true"));
    local.focus();
    await userEvent.keyboard("{End}");
    expect(screen.getByRole("radio", { name: /Deepgram/ })).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(local).toHaveFocus();
    expect(local).toHaveAttribute("aria-checked", "true");
  });
});
