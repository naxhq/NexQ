import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMeetingShortcuts } from "./useMeetingShortcuts";
import { useMeetingShortcutHints } from "./useMeetingShortcutHints";
import { useMeetingStore } from "../stores/meetingStore";
import { useConfigStore } from "../stores/configStore";
import { useTranscriptStore } from "../stores/transcriptStore";

const actions = () => ({
  addBookmark: vi.fn(),
  toggleStats: vi.fn(),
  toggleBookmarks: vi.fn(),
  toggleMute: vi.fn(),
  closeAllPanels: vi.fn(),
  toggleDevLog: vi.fn(),
});

function press(key: string, mods: Partial<KeyboardEventInit> = {}) {
  window.dispatchEvent(new KeyboardEvent("keydown", { key, ...mods }));
}

describe("useMeetingShortcuts", () => {
  let a: ReturnType<typeof actions>;
  beforeEach(() => {
    useTranscriptStore.getState().clearSegments();
    a = actions();
    useMeetingStore.setState({ isRecording: true });
    renderHook(() => useMeetingShortcuts(a));
  });
  afterEach(() => {
    cleanup();
    useMeetingStore.setState({ isRecording: false });
    vi.restoreAllMocks();
  });

  it("shows only recording shortcuts the current window and focused control can receive", () => {
    const focus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    const { result } = renderHook(() => useMeetingShortcutHints().overlayKey);
    const { container } = render(<textarea />);
    const input = container.querySelector("textarea")!;
    expect(result.current("mute")).toBe("M");
    act(() => input.focus());
    expect(result.current("mute")).toBe("");
    expect(result.current("devLog")).toBe("Ctrl+Shift+L");
    focus.mockReturnValue(false);
    act(() => { window.dispatchEvent(new Event("blur")); });
    expect(result.current("devLog")).toBe("");
    focus.mockReturnValue(true);
    act(() => { window.dispatchEvent(new Event("focus")); });
    expect(result.current("mute")).toBe("");
    act(() => input.blur());
    expect(result.current("mute")).toBe("M");
    hidden.mockReturnValue(true);
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(result.current("stats")).toBe("");
    hidden.mockReturnValue(false);
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(result.current("stats")).toBe("S");
    act(() => useMeetingStore.setState({ isRecording: false }));
    expect(result.current("stats")).toBe("");
    expect(result.current("devLog")).toBe("");
  });

  it("the bare B, S, K, M keys and Escape work", () => {
    press("b");
    press("s");
    press("k");
    press("m");
    press("Escape");
    expect(a.addBookmark).toHaveBeenCalledTimes(1);
    expect(a.toggleStats).toHaveBeenCalledTimes(1);
    expect(a.toggleBookmarks).toHaveBeenCalledTimes(1);
    expect(a.toggleMute).toHaveBeenCalledTimes(1);
    expect(a.closeAllPanels).toHaveBeenCalledTimes(1);
  });

  it("Escape clears transcript selection before closing panels", () => {
    useTranscriptStore.setState({ selectedSegmentIds: ["selected"] });
    press("Escape");
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual([]);
    expect(a.closeAllPanels).not.toHaveBeenCalled();
    press("Escape");
    expect(a.closeAllPanels).toHaveBeenCalledOnce();
  });

  it("a key with a modifier belongs to the action keys, not to the single keys", () => {
    press("k", { ctrlKey: true });
    press("K", { shiftKey: true });
    press("m", { altKey: true });
    press("M", { shiftKey: true });
    press("s", { metaKey: true });
    expect(a.toggleBookmarks).not.toHaveBeenCalled();
    expect(a.toggleMute).not.toHaveBeenCalled();
    expect(a.toggleStats).not.toHaveBeenCalled();
  });

  it("Ctrl+Shift+L opens the dev log; Ctrl+B is the global overlay switch, not a bookmark", () => {
    press("b", { ctrlKey: true });
    press("L", { ctrlKey: true, shiftKey: true, code: "KeyL" });
    expect(a.addBookmark).not.toHaveBeenCalled();
    expect(a.toggleDevLog).toHaveBeenCalledTimes(1);
  });

  it("the dev log follows its key in Settings > Hotkeys, and the old key stops", () => {
    const keys = useConfigStore.getState().appShortcuts;
    useConfigStore.setState({ appShortcuts: { ...keys, devLog: "Ctrl+Alt+J" } });
    try {
      press("L", { ctrlKey: true, shiftKey: true, code: "KeyL" });
      expect(a.toggleDevLog).not.toHaveBeenCalled();
      press("j", { ctrlKey: true, altKey: true, code: "KeyJ" });
      expect(a.toggleDevLog).toHaveBeenCalledTimes(1);
    } finally {
      useConfigStore.setState({ appShortcuts: keys });
    }
  });
});
