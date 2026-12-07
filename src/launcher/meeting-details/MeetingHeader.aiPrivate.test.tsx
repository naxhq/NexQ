import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const setMeetingAiPrivateIpc = vi.hoisted(() => vi.fn());
vi.mock("../../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/ipc")>()),
  setMeetingAiPrivateIpc,
  renameMeeting: vi.fn(),
}));
vi.mock("../../workspace/MoveMeetingMenu", () => ({ MoveMeetingMenu: () => null }));
vi.mock("../../memory/SuggestFromMeeting", () => ({
  useSuggestFromMeeting: () => ({
    suggest: { id: "suggest-memory", label: "Suggest memory", onSelect: () => {} },
    model: { id: "memory-model", label: "Memory model…", onSelect: () => {} },
    running: false,
    dialogs: null,
  }),
}));

import { MeetingHeader } from "./MeetingHeader";
import { setMeetingAiPrivate, isMeetingAiPrivate } from "../../lib/meetingPrivacy";
import { useMeetingStore } from "../../stores/meetingStore";
import { useToastStore } from "../../stores/toastStore";
import type { Meeting } from "../../lib/types";
import type { MeetingStats } from "../../hooks/useMeetingStats";

const meeting = {
  id: "m1",
  title: "Standup",
  start_time: "2026-11-30T14:05:00Z",
  end_time: "2026-11-30T14:35:00Z",
  duration_seconds: 1800,
  transcript: [],
  ai_interactions: [],
  summary: null,
  config_snapshot: null,
} as unknown as Meeting;

const stats = { durationDisplay: "30m", wordCount: 0, wordsPerMinute: 0, speakerBreakdown: [] } as unknown as MeetingStats;

beforeEach(() => {
  useToastStore.setState({ toasts: [] });
  useMeetingStore.setState({ aiPrivateNow: {} });
  setMeetingAiPrivateIpc.mockReset();
});
afterEach(cleanup);

describe("the Keep out of AI switch", () => {
  it("is a switch with one hover help (no extra (i)), reachable by keyboard, never a native title", async () => {
    render(<MeetingHeader meeting={meeting} stats={stats} onBack={() => {}} onTitleChanged={() => {}} />);
    const sw = screen.getByRole("switch", { name: "Keep out of AI" });
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(sw).not.toHaveAttribute("title");
    for (let i = 0; i < 14 && document.activeElement !== sw; i++) await userEvent.tab();
    expect(sw).toHaveFocus();
    expect(screen.queryByRole("button", { name: "About Keep out of AI" })).toBeNull();
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("Keep out of AI");
    expect(tip).toHaveTextContent(/Never sent to AI on its own\. If you start something that needs AI, NexQ asks first\. That covers asking about the meeting.*updating its notes.*Workspace chats, automatic summaries, automatic memory suggestions and other AI apps never use it/);
  });

  it("waits for the end of a live meeting: the switch does nothing and says so", async () => {
    useMeetingStore.setState({ activeMeeting: { id: "m1" } as never });
    render(<MeetingHeader meeting={meeting} stats={stats} onBack={() => {}} onTitleChanged={() => {}} />);
    const sw = screen.getByRole("switch", { name: "Keep out of AI" });
    expect(sw).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(sw);
    expect(setMeetingAiPrivateIpc).not.toHaveBeenCalled();
    expect(sw).toHaveAttribute("aria-checked", "false");
    await userEvent.hover(sw);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("You can keep a meeting out of AI after it ends.");
    useMeetingStore.setState({ activeMeeting: null });
  });

  it("lets a meeting that is already private be turned off even while it is live", async () => {
    setMeetingAiPrivateIpc.mockResolvedValue(undefined);
    useMeetingStore.setState({ activeMeeting: { id: "m1" } as never });
    render(<MeetingHeader meeting={{ ...meeting, ai_private: true } as Meeting} stats={stats} onBack={() => {}} onTitleChanged={() => {}} />);
    fireEvent.click(screen.getByRole("switch", { name: "Keep out of AI" }));
    await waitFor(() => expect(setMeetingAiPrivateIpc).toHaveBeenCalledWith("m1", false));
    useMeetingStore.setState({ activeMeeting: null });
  });

  it("turns it on in the backend, shows it on, and turns it off again", async () => {
    setMeetingAiPrivateIpc.mockResolvedValue(undefined);
    render(<MeetingHeader meeting={meeting} stats={stats} onBack={() => {}} onTitleChanged={() => {}} />);
    fireEvent.click(screen.getByRole("switch", { name: "Keep out of AI" }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Keep out of AI" })).toHaveAttribute("aria-checked", "true"));
    expect(setMeetingAiPrivateIpc).toHaveBeenLastCalledWith("m1", true);
    fireEvent.click(screen.getByRole("switch", { name: "Keep out of AI" }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Keep out of AI" })).toHaveAttribute("aria-checked", "false"));
    expect(setMeetingAiPrivateIpc).toHaveBeenLastCalledWith("m1", false);
  });

  it("starts on for a meeting that was loaded as private", () => {
    render(<MeetingHeader meeting={{ ...meeting, ai_private: true } as Meeting} stats={stats} onBack={() => {}} onTitleChanged={() => {}} />);
    expect(screen.getByRole("switch", { name: "Keep out of AI" })).toHaveAttribute("aria-checked", "true");
  });

  it("stays as it was and says so when the backend refuses", async () => {
    setMeetingAiPrivateIpc.mockRejectedValue(new Error("db locked"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<MeetingHeader meeting={meeting} stats={stats} onBack={() => {}} onTitleChanged={() => {}} />);
    fireEvent.click(screen.getByRole("switch", { name: "Keep out of AI" }));
    await waitFor(() => expect(useToastStore.getState().toasts).toHaveLength(1));
    expect(useToastStore.getState().toasts[0].message).toBe("Couldn't change Keep out of AI: db locked");
    expect(screen.getByRole("switch", { name: "Keep out of AI" })).toHaveAttribute("aria-checked", "false");
  });
});

describe("setMeetingAiPrivate (src/lib/meetingPrivacy.ts)", () => {
  it("saves the choice and shows it in the lists that are open", async () => {
    setMeetingAiPrivateIpc.mockResolvedValue(undefined);
    useMeetingStore.setState({ recentMeetings: [{ id: "m1" } as never] });
    await setMeetingAiPrivate("m1", true);
    expect(setMeetingAiPrivateIpc).toHaveBeenCalledWith("m1", true);
    expect(useMeetingStore.getState().recentMeetings.find((m) => m.id === "m1")?.ai_private).toBe(true);
  });

  it("rejects, and changes nothing, when the backend refuses", async () => {
    setMeetingAiPrivateIpc.mockRejectedValue(new Error("no"));
    useMeetingStore.setState({ recentMeetings: [{ id: "m1" } as never] });
    await expect(setMeetingAiPrivate("m1", true)).rejects.toThrow("no");
    expect(useMeetingStore.getState().recentMeetings.find((m) => m.id === "m1")?.ai_private).toBeUndefined();
  });

  it("reads a list row or a meeting", () => {
    expect(isMeetingAiPrivate({ ai_private: true })).toBe(true);
    expect(isMeetingAiPrivate({})).toBe(false);
    expect(isMeetingAiPrivate(null)).toBe(false);
  });
});
