import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useMeetingStore } from "../stores/meetingStore";
import { useTranscriptStore } from "../stores/transcriptStore";
import type { Meeting } from "../lib/types";
import { onQuestionDetected } from "../lib/events";
import { useTranscript } from "./useTranscript";

const handlers = vi.hoisted(() => new Map<string, (event: { payload: unknown }) => void>());
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (name, handler) => {
    handlers.set(name, handler);
    return () => handlers.delete(name);
  }),
  emit: vi.fn(async () => {}),
}));
vi.mock("../lib/ipc", async (load) => ({
  ...(await load<typeof import("../lib/ipc")>()),
  getLiveMeetingId: async () => "a",
}));

function activate(id: string) {
  useMeetingStore.getState().setActiveMeeting({ id } as Meeting);
}
function line(id: string, owner: object) {
  const segment = { id, timestamp_ms: 1, speaker: "Them", confidence: 1, is_final: true, text: id };
  handlers.get("transcript_final")!({ payload: { ...owner, segment } });
}
const ids = () => useTranscriptStore.getState().segments.map((s) => s.id);

afterEach(() => {
  useMeetingStore.getState().setActiveMeeting(null);
  useTranscriptStore.getState().clearSegments();
  handlers.clear();
});

it("delivers early speech only to the opening meeting and rejects a late capture on every listener", async () => {
  renderHook(() => useTranscript());
  const question = vi.fn();
  const stop = await onQuestionDetected(question);
  await act(async () => {
    line("unowned", {});
    line("early", { meeting_id: "a", capture_id: 1 });
    line("previous", { meeting_id: "old", capture_id: 8 });
  });
  expect(ids()).toEqual([]);
  act(() => {
    activate("a");
    line("new", { meeting_id: "a", capture_id: 2 });
    line("late", { meeting_id: "a", capture_id: 1 });
    line("invalid", { meeting_id: "a", capture_id: 0 });
    line("web", { meeting_id: "a" });
    for (const capture_id of [1, 2]) {
      handlers.get("question_detected")!({ payload: { meeting_id: "a", capture_id } });
    }
  });
  expect(ids()).toEqual(["early", "new", "web"]);
  expect(question).toHaveBeenCalledTimes(1);
  act(() => {
    activate("b");
    line("retired", { meeting_id: "a", capture_id: 9 });
    line("current", { meeting_id: "b", capture_id: 1 });
  });
  expect(ids()).toEqual(["early", "new", "web", "current"]);
  stop();
});
