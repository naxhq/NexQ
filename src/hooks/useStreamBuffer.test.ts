import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (payload: unknown) => void;
const { handlers, register } = vi.hoisted(() => {
  const handlers: Record<string, Handler> = {};
  const register = (name: string) => (handler: Handler) => {
    handlers[name] = (event) => handler({ meeting_id: "a", ...event as object });
    return Promise.resolve(() => {
      delete handlers[name];
    });
  };
  return { handlers, register };
});

vi.mock("../lib/events", () => ({
  onStreamStart: register("start"),
  onStreamToken: register("token"),
  onStreamEnd: register("end"),
  onStreamSources: register("sources"),
  onStreamActivity: register("activity"),
  onStreamError: register("error"),
  onStreamThinking: register("thinking"),
}));

import { useStreamBuffer } from "./useStreamBuffer";
import { useMeetingStore } from "../stores/meetingStore";
import type { Meeting } from "../lib/types";
import { useStreamStore } from "../stores/streamStore";

const start = (mode: string, request_id: string) =>
  handlers.start({ mode, model: "m", provider: "p", request_id });

describe("useStreamBuffer", () => {
  beforeEach(() => {
    useMeetingStore.getState().setActiveMeeting({ id: "a" } as Meeting);
    useStreamStore.setState({
      isStreaming: false,
      currentContent: "",
      _rawContent: "",
      currentMode: null,
      error: null,
      responseHistory: [],
    });
  });

  it("rejects unowned, foreign and already settled live events even for matching request ids", async () => {
    renderHook(() => useStreamBuffer());
    await waitFor(() => expect(handlers.end).toBeDefined());
    act(() => {
      handlers.start({ mode: "Assist", meeting_id: null, request_id: "none" });
      handlers.start({ mode: "Assist", meeting_id: "b", request_id: "foreign" });
      handlers.end({ request_id: "closed" });
      start("Assist", "closed");
    });
    expect(useStreamStore.getState().isStreaming).toBe(false);
    act(() => {
      start("Assist", "answer");
      handlers.token({ meeting_id: "b", request_id: "answer", token: "wrong" });
      handlers.error({ meeting_id: "b", request_id: "answer", message: "wrong" });
      handlers.end({ meeting_id: "b", request_id: "answer" });
      handlers.token({ request_id: "answer", token: "right" });
      handlers.end({ request_id: "answer", latency_ms: 8 });
      start("Assist", "answer");
    });
    expect(useStreamStore.getState()).toMatchObject({ currentContent: "right", isStreaming: false, error: null });
  });

  it("drops a queued frame and late callbacks when the active meeting changes", async () => {
    renderHook(() => useStreamBuffer());
    await waitFor(() => expect(handlers.end).toBeDefined());
    const old = { ...handlers };
    act(() => {
      start("Assist", "r");
      handlers.token({ request_id: "r", token: "stale" });
      useMeetingStore.getState().setActiveMeeting({ id: "b" } as Meeting);
      useStreamStore.getState().resetForMeeting();
      old.end({ request_id: "r", latency_ms: 20 });
    });
    act(() => old.start({ meeting_id: "b", mode: "Assist", request_id: "r" }));
    expect(useStreamStore.getState()).toMatchObject({ currentContent: "", responseHistory: [], isStreaming: false });
  });

  it("shows only the stream whose start it accepted", async () => {
    renderHook(() => useStreamBuffer());
    await waitFor(() => expect(handlers.end).toBeDefined());

    act(() => {
      start("Assist", "live");
      handlers.token({ token: "Hello", request_id: "live" });
      handlers.token({ token: " leaked", request_id: "someone-else" });
      handlers.end({ total_tokens: 1, latency_ms: 5, request_id: "live" });
    });

    const state = useStreamStore.getState();
    expect(state.isStreaming).toBe(false);
    expect(state.responseHistory[0]?.content).toBe("Hello");
  });

  it("shows thinking until the first words of its own stream", async () => {
    useStreamStore.getState().resetForMeeting();
    renderHook(() => useStreamBuffer());
    await waitFor(() => expect(handlers.thinking).toBeDefined());

    act(() => {
      start("Assist", "live");
      handlers.thinking({ request_id: "someone-else" });
    });
    expect(useStreamStore.getState().phase).toBe("waiting");

    act(() => handlers.thinking({ request_id: "live" }));
    expect(useStreamStore.getState().phase).toBe("thinking");
  });

  it("carries the start details into the store and records the click time per mode", async () => {
    useStreamStore.getState().resetForMeeting();
    renderHook(() => useStreamBuffer());
    await waitFor(() => expect(handlers.end).toBeDefined());

    act(() => {
      useStreamStore.getState().setPending("FollowUp", "r1");
    });
    const clickedAt = useStreamStore.getState().requestStartedAt;
    act(() => {
      handlers.start({
        mode: "FollowUp",
        model: "haiku",
        provider: "Claude CLI",
        request_id: "r1",
        scope_label: "Last 5 min",
        transcript_segments_count: 0,
        session_key: "live:m:fast",
      });
    });

    const state = useStreamStore.getState();
    expect(state.phase).toBe("waiting");
    expect(state.streamMeta).toMatchObject({ scopeLabel: "Last 5 min", newLines: 0, sessionKey: "live:m:fast" });
    expect(state.lastUserRequest.byMode.FollowUp).toBe(clickedAt);
    expect(state.lastUserRequest.anyAt).toBe(clickedAt);
  });

  it("ignores past-meeting generations and their errors", async () => {
    renderHook(() => useStreamBuffer());
    await waitFor(() => expect(handlers.end).toBeDefined());

    act(() => {
      start("MeetingSummary", "past");
      handlers.token({ token: "summary", request_id: "past" });
      handlers.error({ message: "boom", request_id: "past" });
    });

    const state = useStreamStore.getState();
    expect(state.isStreaming).toBe(false);
    expect(state.currentContent).toBe("");
    expect(state.error).toBeNull();
    expect(state.lastUserRequest.byMode.MeetingSummary).toBeUndefined();
  });
});
