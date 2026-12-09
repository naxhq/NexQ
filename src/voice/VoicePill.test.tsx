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
vi.mock("../lib/events", () => ({
  onVoicePillPointerLeft: vi.fn(async (handler: () => void) => {
    pointerLeft = handler;
    return () => {};
  }),
  onVoiceStatus: vi.fn(async (handler: (s: VoiceStatus) => void) => {
    pushStatus = handler;
    return () => {};
  }),
  onVoiceLevel: vi.fn(async () => () => {}),
}));
vi.mock("./useVoiceKeyLabel", () => ({ useVoiceKeyLabel: () => "Ctrl+Alt+D" }));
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
  it("rests as a button that starts dictation, named with its key", async () => {
    await show();
    const button = screen.getByRole("button", { name: "Start dictation (Ctrl+Alt+D)" });
    fireEvent.click(button);
    expect(ipc.voiceToggle).toHaveBeenCalledWith("dictate");
  });

  it("listens with a cancel button beside it, and says how to stop", async () => {
    await show({ phase: "listening", mode: "dictate" });
    expect(screen.getByRole("status")).toHaveTextContent("Listening. Press Ctrl+Alt+D or click to stop.");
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
    expect(screen.getByRole("button", { name: "Start dictation (Ctrl+Alt+D)" })).toBeInTheDocument();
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
    const button = screen.getByRole("button", { name: "Start dictation (Ctrl+Alt+D)" });
    fireEvent.mouseEnter(button.parentElement!);
    expect(screen.getByText("Dictate")).toBeInTheDocument();
    act(() => pointerLeft());
    expect(screen.queryByText("Dictate")).not.toBeInTheDocument();
    fireEvent.mouseMove(button);
    expect(screen.getByText("Dictate")).toBeInTheDocument();
  });

  it("tells the backend which part of its window it covers", async () => {
    await show();
    expect(ipc.setVoicePillHitArea).toHaveBeenCalled();
  });
});
