import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const suggestMeetingTitle = vi.hoisted(() => vi.fn(async () => "A title"));
vi.mock("../lib/ipc", () => ({ suggestMeetingTitle }));

import { useLiveMeetingTitle } from "./useLiveMeetingTitle";
import { useMeetingStore } from "../stores/meetingStore";
import { useTranscriptStore } from "../stores/transcriptStore";
import { useConfigStore } from "../stores/configStore";
import type { Meeting, TranscriptSegment } from "../lib/types";

const words = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
const segment: TranscriptSegment = { id: "s1", text: words, speaker: "User", timestamp_ms: 0, is_final: true, confidence: 1 };

function startMeeting(config: Record<string, unknown>) {
  useConfigStore.setState({ aiTitles: true, llmModel: "m", customLlmBaseUrl: "", ...config } as never);
  useTranscriptStore.setState({ segments: [segment] } as never);
  useMeetingStore.setState({
    activeMeeting: { id: "m1", title: "Call" } as Meeting,
    elapsedMs: 4 * 60_000,
  });
}

async function runChecks() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(16_000);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  suggestMeetingTitle.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  useMeetingStore.setState({ activeMeeting: null, elapsedMs: 0 });
});

describe("useLiveMeetingTitle", () => {
  it("asks for a provisional title with a cloud provider", async () => {
    startMeeting({ llmProvider: "openai" });
    renderHook(() => useLiveMeetingTitle());
    await runChecks();
    expect(suggestMeetingTitle).toHaveBeenCalledTimes(1);
  });

  it("asks with a CLI provider that has no model name", async () => {
    startMeeting({ llmProvider: "claude_cli", llmModel: "" });
    renderHook(() => useLiveMeetingTitle());
    await runChecks();
    expect(suggestMeetingTitle).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["ollama", ""],
    ["lm_studio", ""],
    ["custom", "http://localhost:8080/v1"],
    ["custom", "http://127.0.0.1:1234/v1"],
  ])("skips the local provider %s %s during the meeting", async (llmProvider, customLlmBaseUrl) => {
    startMeeting({ llmProvider, customLlmBaseUrl });
    renderHook(() => useLiveMeetingTitle());
    await runChecks();
    expect(suggestMeetingTitle).not.toHaveBeenCalled();
  });

  it("treats a custom endpoint on another host as a cloud one", async () => {
    startMeeting({ llmProvider: "custom", customLlmBaseUrl: "https://api.example.com/v1" });
    renderHook(() => useLiveMeetingTitle());
    await runChecks();
    expect(suggestMeetingTitle).toHaveBeenCalledTimes(1);
  });

  it("does nothing when disabled (not the launcher window)", async () => {
    startMeeting({ llmProvider: "openai" });
    renderHook(() => useLiveMeetingTitle(false));
    await runChecks();
    expect(suggestMeetingTitle).not.toHaveBeenCalled();
  });
});
