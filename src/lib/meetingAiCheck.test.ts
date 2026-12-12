import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  check: vi.fn<() => Promise<"ready" | "skipped">>(),
  emitted: [] as Array<Record<string, unknown>>,
}));

vi.mock("./ipc", () => ({ checkMeetingAi: () => hoisted.check() }));
vi.mock("./events", () => ({
  emitMeetingAiCheck: async (event: Record<string, unknown>) => { hoisted.emitted.push(event); },
}));

import i18n from "../i18n";
import { BackendError } from "./backendMessage";
import {
  MEETING_AI_CHECK_KEY,
  SLOW_AFTER_MS,
  clearMeetingAiCheck,
  runMeetingAiCheck,
  showMeetingAiCheck,
} from "./meetingAiCheck";
import { useConfigStore } from "../stores/configStore";
import { useToastStore } from "../stores/toastStore";

const open = () => true;
const shown = () => useToastStore.getState().toasts.filter((t) => t.key === MEETING_AI_CHECK_KEY && !t.leaving);

beforeEach(() => {
  hoisted.check.mockReset();
  hoisted.emitted.length = 0;
  useConfigStore.setState({ llmProvider: "ollama", llmModel: "qwen3:0.6b" });
  useToastStore.setState({ toasts: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("runMeetingAiCheck", () => {
  it("does nothing when no AI is set up", async () => {
    useConfigStore.setState({ llmProvider: "ollama", llmModel: "" });
    await runMeetingAiCheck("m1", open);
    expect(hoisted.check).not.toHaveBeenCalled();
    expect(hoisted.emitted).toEqual([]);
  });

  it("checks a CLI agent, which picks its own model", async () => {
    useConfigStore.setState({ llmProvider: "claude_cli", llmModel: "" });
    hoisted.check.mockResolvedValue("ready");
    await runMeetingAiCheck("m1", open);
    expect(hoisted.check).toHaveBeenCalledTimes(1);
  });

  it("shows nothing when the AI answers", async () => {
    hoisted.check.mockResolvedValue("ready");
    await runMeetingAiCheck("m1", open);
    for (const event of hoisted.emitted) showMeetingAiCheck(event as never, () => {});
    expect(hoisted.emitted).toEqual([{ meetingId: "m1", status: "ready" }]);
    expect(shown()).toEqual([]);
  });

  it("says nothing when the backend skipped the check", async () => {
    hoisted.check.mockResolvedValue("skipped");
    await runMeetingAiCheck("m1", open);
    expect(hoisted.emitted).toEqual([]);
  });

  it("reports a failure with the AI's own error", async () => {
    hoisted.check.mockRejectedValue(new BackendError({
      code: "ai.connectionFailed",
      params: { reason: "connection refused" },
      message: "Couldn't connect to the AI provider: connection refused",
    }));
    await runMeetingAiCheck("m1", open);
    expect(hoisted.emitted).toHaveLength(1);
    expect(hoisted.emitted[0]).toMatchObject({ meetingId: "m1", status: "failed" });
    expect(String(hoisted.emitted[0].reason)).toContain("connection refused");
  });

  it("reports a wait that ran out as slow, not broken", async () => {
    hoisted.check.mockRejectedValue(new BackendError({ code: "ai.meetingCheckSlow", params: {}, message: "The AI took too long to answer." }));
    await runMeetingAiCheck("m1", open);
    expect(hoisted.emitted).toEqual([{ meetingId: "m1", status: "slow" }]);
  });

  it("says the AI is slow to load while the check keeps running, then clears it", async () => {
    vi.useFakeTimers();
    let finish!: (value: "ready") => void;
    hoisted.check.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const done = runMeetingAiCheck("m1", open);
    expect(hoisted.emitted).toEqual([]);
    await vi.advanceTimersByTimeAsync(SLOW_AFTER_MS + 1);
    expect(hoisted.emitted).toEqual([{ meetingId: "m1", status: "slow" }]);
    finish("ready");
    await done;
    expect(hoisted.emitted[hoisted.emitted.length - 1]).toEqual({ meetingId: "m1", status: "ready" });
  });

  it("drops a result that arrives after the meeting ended", async () => {
    let isOpen = true;
    hoisted.check.mockImplementation(async () => { isOpen = false; throw new Error("provider unreachable"); });
    await runMeetingAiCheck("m1", () => isOpen);
    expect(hoisted.emitted).toEqual([]);
  });

  it("drops the slow notice of a meeting that ended while it waited", async () => {
    vi.useFakeTimers();
    let isOpen = true;
    hoisted.check.mockReturnValue(new Promise(() => {}));
    void runMeetingAiCheck("m1", () => isOpen);
    isOpen = false;
    await vi.advanceTimersByTimeAsync(SLOW_AFTER_MS + 1);
    expect(hoisted.emitted).toEqual([]);
  });
});

describe("showMeetingAiCheck", () => {
  it("shows one dismissible warning with a way to fix it, however many times it fails", () => {
    const openSettings = vi.fn();
    showMeetingAiCheck({ meetingId: "m1", status: "failed", reason: "Couldn't connect to Ollama." }, openSettings);
    showMeetingAiCheck({ meetingId: "m2", status: "failed", reason: "Couldn't connect to Ollama." }, openSettings);
    const toasts = shown();
    expect(toasts).toHaveLength(1);
    expect(toasts[0].type).toBe("warning");
    expect(toasts[0].sticky).toBe(true);
    expect(toasts[0].message).toContain("Couldn't connect to Ollama.");
    expect(toasts[0].action?.label).toBe(i18n.t("app:meeting.openAiSettings"));
    toasts[0].action?.onClick();
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it("shows a slow load as information that goes by itself", () => {
    showMeetingAiCheck({ meetingId: "m1", status: "slow" }, () => {});
    const [toast] = shown();
    expect(toast.type).toBe("info");
    expect(toast.sticky).toBeFalsy();
  });

  it("clears the notice when the AI answers later", () => {
    showMeetingAiCheck({ meetingId: "m1", status: "failed", reason: "x" }, () => {});
    expect(shown()).toHaveLength(1);
    showMeetingAiCheck({ meetingId: "m2", status: "ready" }, () => {});
    expect(shown()).toEqual([]);

    showMeetingAiCheck({ meetingId: "m1", status: "failed", reason: "x" }, () => {});
    clearMeetingAiCheck();
    expect(shown()).toEqual([]);
  });
});
