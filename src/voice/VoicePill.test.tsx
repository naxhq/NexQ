import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VoiceStatus } from "../lib/types";

const ipc = vi.hoisted(() => ({
  getVoiceStatus: vi.fn(),
  setVoicePillHitArea: vi.fn(),
  voiceCancel: vi.fn(),
  voiceToggle: vi.fn(),
}));
vi.mock("../lib/ipc", () => ipc);

let pushStatus: (s: VoiceStatus) => void = () => {};
let pointerLeft: () => void = () => {};
let pointerEntered: () => void = () => {};
vi.mock("../lib/events", () => ({
  onVoicePillPointerLeft: vi.fn(async (handler: () => void) => {
    pointerLeft = handler;
    return () => {};
  }),
  onVoicePillPointerEntered: vi.fn(async (handler: () => void) => {
    pointerEntered = handler;
    return () => {};
  }),
  onVoiceStatus: vi.fn(async (handler: (s: VoiceStatus) => void) => {
    pushStatus = handler;
    return () => {};
  }),
  onVoiceLevel: vi.fn(async () => () => {}),
}));
vi.mock("./useVoiceKeyLabel", () => ({ useVoiceKeyLabel: () => "Ctrl+Alt+Shift+D" }));
vi.mock("./cues", () => ({ playCue: vi.fn() }));
vi.mock("./openSettings", () => ({ openSettingsInLauncher: vi.fn(async () => {}) }));
vi.mock("../stores/voiceStore", async () => {
  const { create } = await import("zustand");
  const useVoiceStore = create(() => ({ settings: { sounds: false, pill_position: "bottom_center" }, load: async () => {} }));
  return { useVoiceStore };
});

import { VoicePill } from "./VoicePill";
import { useVoiceStore } from "../stores/voiceStore";
import { openSettingsInLauncher } from "./openSettings";

beforeEach(() => {
  Object.values(ipc).forEach((fn) => fn.mockReset().mockResolvedValue(undefined));
  ipc.getVoiceStatus.mockResolvedValue({ phase: "idle" });
});
afterEach(cleanup);

async function show(status?: VoiceStatus) {
  render(<VoicePill />);
  await act(async () => {});
  if (status) act(() => pushStatus(status));
}

describe("the dictation pill", () => {
  it("tells the backend where it is again when it moves to another corner", async () => {
    // jsdom lays nothing out: give every element a box.
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 10, top: 20, right: 50, bottom: 60, width: 40, height: 40, x: 10, y: 20, toJSON: () => ({}) } as DOMRect);
    await show();
    ipc.setVoicePillHitArea.mockClear();
    act(() => useVoiceStore.setState({ settings: { sounds: false, pill_position: "top_left" } } as never));
    expect(ipc.setVoicePillHitArea).toHaveBeenCalled();
    act(() => useVoiceStore.setState({ settings: { sounds: false, pill_position: "bottom_center" } } as never));
    rect.mockRestore();
  });

  it("rests as a button that starts dictation, named with its key", async () => {
    await show();
    const button = screen.getByRole("button", { name: "Start dictation (Ctrl+Alt+Shift+D)" });
    fireEvent.click(button);
    expect(ipc.voiceToggle).toHaveBeenCalledWith("dictate");
  });

  it("listens with a cancel button beside it, and says how to stop", async () => {
    await show({ phase: "listening", mode: "dictate" });
    expect(screen.getByRole("status")).toHaveTextContent("Listening. Press Ctrl+Alt+Shift+D or click to stop.");
    fireEvent.click(screen.getByRole("button", { name: "Cancel dictation" }));
    expect(ipc.voiceCancel).toHaveBeenCalled();
  });

  it("says the text was pasted", async () => {
    await show({ phase: "done", mode: "dictate", delivered: "typed", block: null, words: 4 });
    expect(screen.getByRole("button", { name: "Pasted" })).toBeInTheDocument();
  });

  it("sends the person to the setup when the desktop wouldn't let it paste", async () => {
    await show({ phase: "done", mode: "dictate", delivered: "copied", block: "waylandDenied", words: 4 });
    fireEvent.click(screen.getByRole("button", { name: "Copied. Set up pasting in Settings" }));
    expect(openSettingsInLauncher).toHaveBeenCalledWith("voice");
  });

  it("ignores a voice question (it has its own window)", async () => {
    await show({ phase: "listening", mode: "ask" });
    expect(screen.getByRole("button", { name: "Start dictation (Ctrl+Alt+Shift+D)" })).toBeInTheDocument();
  });

  it("sits against the edges of the chosen position, its cancel button on the inner side", async () => {
    useVoiceStore.setState({ settings: { sounds: false, pill_position: "top_right" } } as never);
    await show({ phase: "listening", mode: "dictate" });
    const pill = screen.getByRole("button", { name: /Listening/ }).parentElement!;
    expect(pill.style.top).toBe("12px");
    expect(pill.style.right).toBe("12px");
    expect(pill.style.bottom).toBe("");
    expect(screen.getByRole("button", { name: "Cancel dictation" }).className).toContain("right-full");
    useVoiceStore.setState({ settings: { sounds: false, pill_position: "bottom_center" } } as never);
  });

  it("shrinks back when the window says the pointer left, though the page saw no leave", async () => {
    await show();
    const button = screen.getByRole("button", { name: "Start dictation (Ctrl+Alt+Shift+D)" });
    fireEvent.mouseEnter(button.parentElement!);
    expect(screen.getByText("Dictate")).toBeInTheDocument();
    act(() => pointerLeft());
    expect(screen.queryByText("Dictate")).not.toBeInTheDocument();
    fireEvent.mouseMove(button);
    expect(screen.getByText("Dictate")).toBeInTheDocument();
  });

  it("opens when the window says the pointer came on, though the page saw no move (macOS)", async () => {
    await show();
    expect(screen.queryByText("Dictate")).not.toBeInTheDocument();
    act(() => pointerEntered());
    expect(screen.getByText("Dictate")).toBeInTheDocument();
    act(() => pointerLeft());
    expect(screen.queryByText("Dictate")).not.toBeInTheDocument();
  });

  it("ignores a queued duplicate mousemove at the same point right after pointer-left", async () => {
    await show();
    const button = screen.getByRole("button", { name: "Start dictation (Ctrl+Alt+Shift+D)" });
    fireEvent.mouseMove(button.parentElement!, { clientX: 180, clientY: 36 });
    expect(screen.getByText("Dictate")).toBeInTheDocument();
    act(() => pointerLeft());
    expect(screen.queryByText("Dictate")).not.toBeInTheDocument();
    // Buffered move at the exact pre-leave coordinate does not re-open the pill.
    fireEvent.mouseMove(button.parentElement!, { clientX: 180, clientY: 36 });
    expect(screen.queryByText("Dictate")).not.toBeInTheDocument();
    // Moving to a fresh coordinate on the pill does expand again.
    fireEvent.mouseMove(button.parentElement!, { clientX: 190, clientY: 36 });
    expect(screen.getByText("Dictate")).toBeInTheDocument();
  });

  it("updates the hit area again once the pill finishes shrinking back to 40 px", async () => {
    let boxWidth = 188;
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const w = this.tagName === "SPAN" || this.classList.contains("voice-pill") ? boxWidth : 0;
      return { left: 368 - w, top: 24, right: 368, bottom: 64, width: w, height: 40, x: 368 - w, y: 24, toJSON: () => ({}) } as DOMRect;
    });
    await show();
    const button = screen.getByRole("button", { name: "Start dictation (Ctrl+Alt+Shift+D)" });
    fireEvent.mouseEnter(button.parentElement!);
    expect(ipc.setVoicePillHitArea).toHaveBeenLastCalledWith({ x: 177, y: 21, width: 194, height: 46 });

    ipc.setVoicePillHitArea.mockClear();
    boxWidth = 40;
    fireEvent.mouseLeave(button.parentElement!);
    // Before transitionend, simulated box may already read either old or new; after transitionend it must hold 40px + slack.
    const ev = new Event("transitionend", { bubbles: true }) as TransitionEvent;
    Object.defineProperty(ev, "propertyName", { value: "width" });
    act(() => {
      button.dispatchEvent(ev);
    });
    expect(ipc.setVoicePillHitArea).toHaveBeenLastCalledWith({ x: 325, y: 21, width: 46, height: 46 });
    rect.mockRestore();
  });

  it("tells the backend which part of its window it covers, once it is laid out", async () => {
    await show();
    // not laid out (jsdom draws nothing): nothing to report
    expect(ipc.setVoicePillHitArea).not.toHaveBeenCalled();
    cleanup();
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 10, top: 20, right: 50, bottom: 60, width: 40, height: 40, x: 10, y: 20, toJSON: () => ({}) } as DOMRect);
    await show();
    expect(ipc.setVoicePillHitArea).toHaveBeenCalledWith({ x: 7, y: 17, width: 46, height: 46 });
    rect.mockRestore();
  });
});
