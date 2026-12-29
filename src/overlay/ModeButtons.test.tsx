import { useAIActionsStore } from "../stores/aiActionsStore";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/userAction", () => ({
  runUserAction: vi.fn(() => Promise.resolve()),
  actionLabel: (mode: string) => mode,
}));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/ipc")>()),
  cancelGeneration: vi.fn(() => Promise.resolve()),
  readScreenText: vi.fn(),
  captureScreenUnderCursor: vi.fn(),
  cancelScreenPicker: vi.fn(() => Promise.resolve()),
}));
const platform = vi.hoisted(() => ({ mac: false, hides: true }));
vi.mock("../lib/shortcutLabel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/shortcutLabel")>()),
  isMacPlatform: () => platform.mac,
}));
vi.mock("../lib/stealthSupport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/stealthSupport")>()),
  useStealthSupported: () => platform.hides,
}));
vi.mock("../lib/windows", () => ({ showMeetingOverlay: vi.fn(() => Promise.resolve()) }));

import { ModeButtons } from "./ModeButtons";
import { cancelGeneration, cancelScreenPicker, captureScreenUnderCursor, readScreenText } from "../lib/ipc";
import { runUserAction } from "../lib/userAction";
import { useQuestionStore } from "../stores/questionStore";
import { useStreamStore } from "../stores/streamStore";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useToastStore } from "../stores/toastStore";
import { DEFAULT_IMAGE_QUESTION } from "./sendAsk";
import { DEFAULT_HOTKEYS } from "../lib/hotkeys";

const button = (name: RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;

function automaticAnswerRunning() {
  useStreamStore.getState().startStream("Assist", "m", "p", { requestId: "auto-1" });
  useQuestionStore.getState().setAutoAnswer({
    requestId: "auto-1", segmentId: "line", question: "Why?", early: false, done: Promise.resolve(),
  });
  vi.mocked(cancelGeneration).mockImplementation(async () => useStreamStore.getState().endStream(0));
}

beforeEach(() => {
  vi.mocked(runUserAction).mockClear();
  vi.mocked(cancelGeneration).mockReset().mockImplementation(() => Promise.resolve());
});

afterEach(() => {
  cleanup();
  useStreamStore.getState().resetForMeeting();
  useQuestionStore.getState().clear();
});

describe("ModeButtons Ask box with a pasted image", () => {
  const input = () => screen.getByLabelText("Ask a question") as HTMLTextAreaElement;
  const openAsk = () => fireEvent.click(button(/^Ask/));
  const chips = () => screen.queryByRole("group", { name: "Attached images" });

  async function pasteImage(content = "a") {
    const file = new File([content], "shot.png", { type: "image/png" });
    fireEvent.paste(input(), {
      clipboardData: {
        items: [{ kind: "file", type: "image/png", getAsFile: () => file }],
        getData: () => "",
      },
    });
    await screen.findByRole("group", { name: "Attached images" });
  }

  beforeEach(() => {
    useConfigStore.setState({ llmProvider: "claude_cli" });
    useToastStore.setState({ toasts: [] });
    vi.stubGlobal("createImageBitmap", async () => ({ width: 100, height: 100, close: () => {} }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("a captured screenshot opens the Ask box with the image attached, and sends nothing", async () => {
    const { deliverScreenshot } = await import("../lib/screenCapture");
    render(<ModeButtons />);
    expect(screen.queryByLabelText("Ask a question")).toBeNull();
    act(() => deliverScreenshot(new File(["shot"], "screen.png", { type: "image/png" })));
    await screen.findByRole("group", { name: "Attached images" });
    expect(input()).toBeTruthy();
    expect(vi.mocked(runUserAction)).not.toHaveBeenCalled();
  });

  it("puts the cursor in the Ask box for a screenshot, also when the box was already open", async () => {
    const { deliverScreenshot } = await import("../lib/screenCapture");
    render(<ModeButtons />);
    openAsk();
    // Focus is somewhere else (the user clicked away, or the window was behind).
    input().blur();
    expect(document.activeElement).not.toBe(input());
    act(() => deliverScreenshot(new File(["shot"], "screen.png", { type: "image/png" })));
    await screen.findByRole("group", { name: "Attached images" });
    expect(document.activeElement).toBe(input());
  });

  it("takes a screenshot that arrived before the Ask box existed", async () => {
    const { SCREENSHOT_EVENT, deliverScreenshot } = await import("../lib/screenCapture");
    // Something (e.g. the overlay switching layouts) claimed it while the Ask box was on its way.
    const claim = (e: Event) => e.preventDefault();
    window.addEventListener(SCREENSHOT_EVENT, claim);
    deliverScreenshot(new File(["shot"], "screen.png", { type: "image/png" }));
    window.removeEventListener(SCREENSHOT_EVENT, claim);
    render(<ModeButtons />);
    await screen.findByRole("group", { name: "Attached images" });
    expect(input()).toBeTruthy();
  });

  it("keeps a screenshot taken while the question is on its way, and drops only what was sent", async () => {
    const { deliverScreenshot } = await import("../lib/screenCapture");
    let resolveAnswer!: () => void;
    vi.mocked(runUserAction).mockImplementationOnce(() => new Promise<void>((resolve) => (resolveAnswer = resolve)));
    render(<ModeButtons />);
    openAsk();
    fireEvent.change(input(), { target: { value: "what is this?" } });
    await pasteImage("sent");
    fireEvent.click(button(/^Send question/));
    await waitFor(() => expect(runUserAction).toHaveBeenCalled());
    expect(vi.mocked(runUserAction).mock.calls[0][2]).toMatchObject({ images: [{ media_type: "image/png", data: btoa("sent") }] });

    // A screenshot arrives while the answer is still pending.
    act(() => deliverScreenshot(new File(["shot"], "screen.png", { type: "image/png" })));
    await act(async () => resolveAnswer());

    const group = await screen.findByRole("group", { name: "Attached images" });
    const sources = [...group.querySelectorAll("img")].map((img) => img.getAttribute("src"));
    expect(sources).toEqual([`data:image/png;base64,${btoa("shot")}`]);
  });

  it("says the Ask box opens later while the user's own answer is running, then shows the screenshot with the cursor in it", async () => {
    const { deliverScreenshot } = await import("../lib/screenCapture");
    useStreamStore.getState().startStream("AskQuestion", "m", "p", { requestId: "mine-1" });
    render(<ModeButtons />);
    act(() => deliverScreenshot(new File(["shot"], "screen.png", { type: "image/png" })));
    expect(useToastStore.getState().toasts).toEqual([
      expect.objectContaining({ message: "Screenshot added. Ask opens when this answer finishes.", type: "info" }),
    ]);
    expect(screen.queryByLabelText("Ask a question")).toBeNull();

    act(() => useStreamStore.getState().endStream(0));
    expect(await screen.findByRole("group", { name: "Attached images" })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(input()));
  });

  it("refuses a screenshot when the running Ask request holds every image slot, with no false 'added'", async () => {
    const { deliverScreenshot } = await import("../lib/screenCapture");
    let resolveAnswer!: () => void;
    vi.mocked(runUserAction).mockImplementationOnce(() => new Promise<void>((resolve) => (resolveAnswer = resolve)));
    render(<ModeButtons />);
    openAsk();
    fireEvent.change(input(), { target: { value: "what are these?" } });
    for (const name of ["a", "b", "c"]) await pasteImage(name);
    await waitFor(() => expect(chips()!.querySelectorAll("img")).toHaveLength(3));
    fireEvent.click(button(/^Send question/));
    await waitFor(() => expect(runUserAction).toHaveBeenCalled());

    useToastStore.setState({ toasts: [] });
    act(() => deliverScreenshot(new File(["shot"], "screen.png", { type: "image/png" })));
    const messages = useToastStore.getState().toasts.map((t) => t.message);
    expect(messages).toEqual(["You can attach up to 3 images"]);
    expect(messages.join()).not.toMatch(/Screenshot added/);

    // Once the answer is in, its slots are free again.
    await act(async () => resolveAnswer());
    expect(chips()).toBeNull();
    act(() => deliverScreenshot(new File(["shot2"], "screen.png", { type: "image/png" })));
    expect(await screen.findByRole("group", { name: "Attached images" })).toBeTruthy();
  });

  it("an empty box with an image sends the default question with the image", async () => {
    render(<ModeButtons />);
    openAsk();
    await pasteImage("a");
    fireEvent.click(button(/^Send question/));
    await waitFor(() =>
      expect(runUserAction).toHaveBeenCalledWith("AskQuestion", DEFAULT_IMAGE_QUESTION, expect.objectContaining({
        images: [{ media_type: "image/png", data: btoa("a") }],
      })),
    );
  });

  it("clears the text and the image once the answer came", async () => {
    render(<ModeButtons />);
    openAsk();
    fireEvent.change(input(), { target: { value: "what is this?" } });
    await pasteImage();
    fireEvent.click(button(/^Send question/));
    await waitFor(() => expect(runUserAction).toHaveBeenCalled());
    await act(async () => {});
    openAsk();
    expect(input().value).toBe("");
    expect(chips()).toBeNull();
  });

  it("keeps the typed text and the image when the send fails", async () => {
    vi.mocked(runUserAction).mockRejectedValueOnce("Images work only with Claude (subscription).");
    render(<ModeButtons />);
    openAsk();
    fireEvent.change(input(), { target: { value: "what is this?" } });
    await pasteImage();
    fireEvent.click(button(/^Send question/));
    await waitFor(() =>
      expect(useToastStore.getState().toasts.map((t) => t.message)).toContain(
        "Images work only with Claude (subscription).",
      ),
    );
    openAsk();
    expect(input().value).toBe("what is this?");
    expect(chips()).not.toBeNull();
  });

  it("doesn't show the images of a request that is still running", async () => {
    let finish!: () => void;
    vi.mocked(runUserAction).mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    render(<ModeButtons />);
    openAsk();
    await pasteImage();
    fireEvent.click(button(/^Send question/));
    await waitFor(() => expect(runUserAction).toHaveBeenCalled());
    openAsk();
    expect(chips()).toBeNull();
    await act(async () => finish());
    expect(chips()).toBeNull();
  });

  it("starts each meeting with an empty Ask box", async () => {
    useMeetingStore.setState({ activeMeeting: { id: "m1" } as never });
    render(<ModeButtons />);
    openAsk();
    fireEvent.change(input(), { target: { value: "left over" } });
    await pasteImage();
    act(() => useMeetingStore.setState({ activeMeeting: { id: "m2" } as never }));
    expect(screen.queryByLabelText("Ask a question")).toBeNull();
    openAsk();
    expect(input().value).toBe("");
    expect(chips()).toBeNull();
    act(() => useMeetingStore.setState({ activeMeeting: null }));
  });

  it("keeps keys pressed on a thumbnail's remove button from the meeting shortcuts", async () => {
    render(<ModeButtons />);
    openAsk();
    await pasteImage();
    const onWindowKey = vi.fn();
    window.addEventListener("keydown", onWindowKey);
    fireEvent.keyDown(screen.getByRole("button", { name: "Remove image 1" }), { key: " ", code: "Space" });
    expect(onWindowKey).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("button", { name: "Remove image 1" }), { key: "Escape" });
    expect(screen.queryByLabelText("Ask a question")).toBeNull();
    window.removeEventListener("keydown", onWindowKey);
  });

  it("names the paste shortcut only with Claude (subscription)", () => {
    const { unmount } = render(<ModeButtons />);
    openAsk();
    expect(input().placeholder).toBe("Ask or paste a screenshot");
    unmount();
    useConfigStore.setState({ llmProvider: "openai" });
    render(<ModeButtons />);
    openAsk();
    expect(input().placeholder).toBe("Ask about the meeting…");
  });
});

describe("ModeButtons screen text", () => {
  const openAsk = () => fireEvent.click(button(/^Ask/));

  beforeEach(() => {
    useMeetingStore.setState({ activeMeeting: { id: "ocr-meeting" } as never });
    useToastStore.setState({ toasts: [] });
    vi.mocked(readScreenText).mockReset();
    vi.mocked(cancelScreenPicker).mockClear();
  });

  afterEach(() => useMeetingStore.setState({ activeMeeting: null }));

  const PICKER_HINT = "Drag to select an area · Enter for the whole screen · Esc to cancel";

  it("opens the area picker with its hint line in the user's language", async () => {
    vi.mocked(readScreenText).mockResolvedValue("text");
    render(<ModeButtons />);
    openAsk();
    fireEvent.click(button(/^Read screen text$/));
    await waitFor(() => expect(readScreenText).toHaveBeenCalledWith(PICKER_HINT));
  });

  it("leaves the draft and the toasts alone when the picker is cancelled, and can be used again", async () => {
    vi.mocked(readScreenText).mockResolvedValueOnce(null).mockResolvedValueOnce("second try");
    render(<ModeButtons />);
    openAsk();
    const input = screen.getByLabelText("Ask a question");
    fireEvent.change(input, { target: { value: "My draft" } });
    fireEvent.click(button(/^Read screen text$/));
    await waitFor(() => expect(readScreenText).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button(/^Read screen text$/)).not.toBeDisabled());
    expect(input).toHaveValue("My draft");
    expect(useToastStore.getState().toasts).toEqual([]);
    expect(runUserAction).not.toHaveBeenCalled();

    fireEvent.click(button(/^Read screen text$/));
    await waitFor(() => expect(input).toHaveValue("My draft\n\nsecond try"));
  });

  it("closes an open picker when the Ask box closes under it", async () => {
    vi.mocked(readScreenText).mockImplementation(() => new Promise(() => {}));
    render(<ModeButtons />);
    openAsk();
    fireEvent.click(button(/^Read screen text$/));
    expect(cancelScreenPicker).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByLabelText("Ask a question"), { key: "Escape" });
    await waitFor(() => expect(cancelScreenPicker).toHaveBeenCalledTimes(1));
  });

  it("appends recognized lines once to an editable draft without sending", async () => {
    vi.mocked(readScreenText).mockResolvedValue("first line\nsecond line");
    render(<ModeButtons />);
    openAsk();
    const input = screen.getByLabelText("Ask a question");
    fireEvent.change(input, { target: { value: "Please review" } });
    fireEvent.click(button(/^Read screen text$/));
    await waitFor(() => expect(input).toHaveValue("Please review\n\nfirst line\nsecond line"));
    expect(readScreenText).toHaveBeenCalledTimes(1);
    expect(runUserAction).not.toHaveBeenCalled();
  });

  it("drops a pending capture if the draft closes before OCR completes", async () => {
    let finish!: (text: string) => void;
    vi.mocked(readScreenText).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    render(<ModeButtons />);
    openAsk();
    fireEvent.click(button(/^Read screen text$/));
    fireEvent.keyDown(screen.getByLabelText("Ask a question"), { key: "Escape" });
    openAsk();
    await act(async () => finish("discard me"));
    expect(screen.getByLabelText("Ask a question")).toHaveValue("");
    expect(runUserAction).not.toHaveBeenCalled();
  });

  it("says so when the text was trimmed to fit the draft, and stays quiet when it fit", async () => {
    vi.mocked(readScreenText).mockResolvedValue("x".repeat(1995));
    render(<ModeButtons />);
    openAsk();
    const input = screen.getByLabelText("Ask a question");
    fireEvent.change(input, { target: { value: "Review" } });
    fireEvent.click(button(/^Read screen text$/));
    await waitFor(() => expect((input as HTMLTextAreaElement).value.length).toBe(2000));
    expect(useToastStore.getState().toasts).toEqual([
      expect.objectContaining({ message: "Screen text was trimmed to fit the question box.", type: "info" }),
    ]);

    useToastStore.setState({ toasts: [] });
    vi.mocked(readScreenText).mockResolvedValue("short");
    fireEvent.change(input, { target: { value: "Review" } });
    fireEvent.click(button(/^Read screen text$/));
    await waitFor(() => expect(input).toHaveValue("Review\n\nshort"));
    expect(useToastStore.getState().toasts).toEqual([]);
  });
});

describe("ModeButtons screenshot button", () => {
  const openAsk = () => fireEvent.click(button(/^Ask/));
  const NEED_PROVIDER = "Images work with Claude (subscription) or OpenCode. Choose one in Settings > LLM Providers.";

  beforeEach(() => {
    useMeetingStore.setState({ activeMeeting: { id: "shot-meeting" } as never });
    useToastStore.setState({ toasts: [] });
    vi.mocked(captureScreenUnderCursor).mockReset().mockResolvedValue(new Uint8Array([1]).buffer);
  });

  it.each([
    ["Windows and KDE Plasma 6.6+", false, true, /NexQ's own windows are left out\.$/],
    ["macOS", true, true, /On macOS 14 or later, NexQ's own windows are left out\.$/],
    ["other Linux desktops", false, false, /NexQ's own windows can show in the picture\.$/],
  ])("the hover help says whether NexQ is in the picture: %s", async (_name, mac, hides, text) => {
    Object.assign(platform, { mac, hides });
    useConfigStore.setState({ llmProvider: "claude_cli" });
    render(<ModeButtons />);
    openAsk();
    fireEvent.focus(button(/^Take screenshot$/));
    fireEvent.mouseEnter(button(/^Take screenshot$/));
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  afterEach(() => {
    Object.assign(platform, { mac: false, hides: true });
    useMeetingStore.setState({ activeMeeting: null });
    useConfigStore.setState({ llmProvider: "claude_cli" });
  });

  it("is enabled with a model that reads images, and takes the screenshot", async () => {
    useConfigStore.setState({ llmProvider: "claude_cli" });
    render(<ModeButtons />);
    openAsk();
    const shot = button(/^Take screenshot$/);
    expect(shot).not.toHaveAttribute("aria-disabled");
    fireEvent.click(shot);
    await waitFor(() => expect(captureScreenUnderCursor).toHaveBeenCalledTimes(1));
    expect(captureScreenUnderCursor).toHaveBeenCalledWith("Drag to select an area · Enter for the whole screen · Esc to cancel");
  });

  it("is visibly disabled with a model that can't read images, and the hover says why", async () => {
    useConfigStore.setState({ llmProvider: "openai" });
    render(<ModeButtons />);
    openAsk();
    const shot = button(/^Take screenshot$/);
    expect(shot).toHaveAttribute("aria-disabled", "true");
    // aria-disabled, not disabled: a disabled button gets no hover to explain itself.
    expect(shot).not.toBeDisabled();

    fireEvent.mouseEnter(shot);
    expect(await screen.findByText(NEED_PROVIDER)).toBeInTheDocument();

    // A click captures nothing and gives the same reason.
    fireEvent.click(shot);
    expect(captureScreenUnderCursor).not.toHaveBeenCalled();
    expect(useToastStore.getState().toasts.map((t) => t.message)).toEqual([NEED_PROVIDER]);
  });

  it("gives OpenCode's own reason for a model that can't see images", () => {
    useConfigStore.setState({
      llmProvider: "opencode_cli",
      cliAgentConfigs: { opencode_cli: { fast_model: "text-only" } } as never,
      cliAgentModels: { opencode_cli: [{ value: "text-only", takes_images: false }] } as never,
    });
    render(<ModeButtons />);
    openAsk();
    expect(button(/^Take screenshot$/)).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button(/^Take screenshot$/));
    expect(useToastStore.getState().toasts.map((t) => t.message)).toEqual([
      "This model can't see images. Pick another model in Settings > LLM Providers.",
    ]);
  });

  it("never disables Read screen text", () => {
    useConfigStore.setState({ llmProvider: "openai" });
    render(<ModeButtons />);
    openAsk();
    expect(button(/^Read screen text$/)).not.toBeDisabled();
    expect(button(/^Read screen text$/)).not.toHaveAttribute("aria-disabled");
  });
});

describe("ModeButtons while an answer runs", () => {
  it("another action stops an automatic answer and runs", async () => {
    automaticAnswerRunning();
    render(<ModeButtons />);
    const recap = button(/^Recap/);
    expect(recap.disabled).toBe(false);

    fireEvent.click(recap);
    await waitFor(() => expect(runUserAction).toHaveBeenCalledWith("Recap", undefined, expect.objectContaining({ sources: expect.any(Object) })));
    expect(cancelGeneration).toHaveBeenCalledWith("auto-1");
  });

  it("adjusts both timings without launching Assist or changing the active action", () => {
    const original = useAIActionsStore.getState().configs;
    try {
      render(<ModeButtons />);
      fireEvent.click(button(/^Settings for Assist/));
      fireEvent.change(screen.getByRole("slider", { name: "GigaAM silence" }), { target: { value: "500" } });
      fireEvent.change(screen.getByRole("slider", { name: "Answer delay" }), { target: { value: "300" } });
      fireEvent.click(screen.getByRole("switch"));
      expect(useAIActionsStore.getState().configs.globalDefaults).toMatchObject({
        autoTrigger: !original.globalDefaults.autoTrigger, gigaamSilenceMs: 500, autoAnswerDelayMs: 300,
      });
      expect(runUserAction).not.toHaveBeenCalled();
    } finally {
      useAIActionsStore.setState({ configs: original });
    }
  });

  it("the running action's own button still just stops it", async () => {
    automaticAnswerRunning();
    render(<ModeButtons />);
    fireEvent.click(button(/^Assist/));
    await waitFor(() => expect(cancelGeneration).toHaveBeenCalled());
    expect(runUserAction).not.toHaveBeenCalled();
  });

  it("an answer you asked for keeps the other actions locked", () => {
    useStreamStore.getState().startStream("Assist", "m", "p", { requestId: "yours" });
    render(<ModeButtons />);
    expect(button(/^Recap/).disabled).toBe(true);
    fireEvent.click(button(/^Recap/));
    expect(runUserAction).not.toHaveBeenCalled();
    expect(cancelGeneration).not.toHaveBeenCalled();
  });
});

describe("ModeButtons hints follow the hotkey bindings", () => {
  afterEach(() => {
    useConfigStore.getState().setHotkeys(DEFAULT_HOTKEYS);
  });

  it("shows the default keys, and a rebinding changes the name", () => {
    render(<ModeButtons />);
    expect(button(/^Assist/).getAttribute("aria-label")!).toContain("(Space)");
    expect(button(/^Recap/).getAttribute("aria-label")!).toContain("(4)");
    act(() => useConfigStore.getState().setHotkeys({ ...useConfigStore.getState().hotkeys, mode_assist: "Q" }));
    expect(button(/^Assist/).getAttribute("aria-label")!).toContain("Assist (Q)");
    expect(button(/^Assist/).getAttribute("aria-label")!).not.toContain("Space");
  });
});

describe("ModeButtons with transcript lines picked", () => {
  beforeEach(async () => {
    const { useTranscriptStore } = await import("../stores/transcriptStore");
    useTranscriptStore.getState().clearSegments();
    useTranscriptStore.setState({
      segments: [{ id: "a", text: "A question?", speaker: "Them", speaker_id: "them", timestamp_ms: 1000, is_final: true, confidence: 1 }],
      selectedSegmentIds: ["a"],
    });
  });
  afterEach(async () => {
    const { useTranscriptStore } = await import("../stores/transcriptStore");
    useTranscriptStore.getState().clearSegments();
  });

  it("an Assist click is about those lines, like the Assist key", () => {
    render(<ModeButtons />);
    fireEvent.click(button(/^Assist/));
    expect(vi.mocked(runUserAction).mock.calls[0][2]).toMatchObject({ about: { segmentIds: ["a"], count: 1 } });
    expect(vi.mocked(runUserAction).mock.calls[0][1]).toBeUndefined();
  });

  it("Recap stays about the meeting", () => {
    render(<ModeButtons />);
    fireEvent.click(button(/^Recap/));
    expect(vi.mocked(runUserAction).mock.calls[0][2]?.about).toBeUndefined();
  });

  it("the Ask key leaves the Ask box closed: the selection bar has its own", () => {
    render(<ModeButtons />);
    act(() => { window.dispatchEvent(new Event("nexq:toggle-ask-input")); });
    expect(screen.queryByLabelText("Ask a question")).toBeNull();
  });
});
