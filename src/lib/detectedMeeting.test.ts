import { describe, expect, it, vi } from "vitest";
import { autoStartRequest, tooLateToUndo, undoDetectedMeeting, UNDO_WINDOW_MS, type UndoDeps } from "./detectedMeeting";
import type { MeetingPromptInfo } from "./types";

const info = (title: string | null = null): MeetingPromptInfo => ({
  meeting: { app: "teams", app_name: "Microsoft Teams", title },
  auto_dismiss_secs: 60,
  default_scenario: "interview",
});

describe("autoStartRequest", () => {
  const at = new Date(2026, 11, 1, 9, 30);

  it("names the meeting after the call, or the app when it shows none", () => {
    expect(autoStartRequest(info("Weekly sync"), { default_scenario: null }, at).title).toBe("Weekly sync — Meeting 2026-12-01 09:30");
    expect(autoStartRequest(info(), { default_scenario: null }, at).title).toBe("Microsoft Teams — Meeting 2026-12-01 09:30");
    expect(autoStartRequest(info("  "), { default_scenario: null }, at).title).toBe("Microsoft Teams — Meeting 2026-12-01 09:30");
  });

  it("uses the workspace's scenario, else Start as", () => {
    expect(autoStartRequest(info(), { default_scenario: "webinar" }, at).scenario).toBe("webinar");
    expect(autoStartRequest(info(), { default_scenario: null }, at).scenario).toBe("interview");
  });

  it("carries the call, so the meeting can end with it", () => {
    expect(autoStartRequest(info("Standup"), { default_scenario: null }, at).detected).toEqual(info("Standup").meeting);
  });
});

describe("undoDetectedMeeting", () => {
  const deps = (over: Partial<UndoDeps> = {}): UndoDeps => ({
    activeMeetingId: () => "m1",
    startedAtMs: () => 1_000_000,
    now: () => 1_000_000 + 5_000,
    discard: vi.fn(),
    restore: vi.fn(),
    endMeeting: vi.fn().mockResolvedValue(true),
    deleteMeeting: vi.fn().mockResolvedValue(undefined),
    refresh: vi.fn(),
    ...over,
  });

  it("keeps the after-meeting steps off it, ends it, deletes it and refreshes the list, in that order", async () => {
    const order: string[] = [];
    const d = deps({
      discard: () => void order.push("discard"),
      endMeeting: async () => {
        order.push("end");
        return true;
      },
      deleteMeeting: async () => void order.push("delete"),
      refresh: () => void order.push("refresh"),
    });
    expect(await undoDetectedMeeting("m1", d)).toBe(true);
    expect(order).toEqual(["discard", "end", "delete", "refresh"]);
  });

  it("never deletes a meeting that did not end cleanly, and lets its after-meeting steps go again", async () => {
    const d = deps({ endMeeting: vi.fn().mockResolvedValue(false) });
    expect(await undoDetectedMeeting("m1", d)).toBe(false);
    expect(d.deleteMeeting).not.toHaveBeenCalled();
    expect(d.restore).toHaveBeenCalledWith("m1");
  });

  it("lets the after-meeting steps go again when ending the meeting throws", async () => {
    const d = deps({ endMeeting: vi.fn().mockRejectedValue(new Error("window gone")) });
    await expect(undoDetectedMeeting("m1", d)).rejects.toThrow("window gone");
    expect(d.deleteMeeting).not.toHaveBeenCalled();
    expect(d.restore).toHaveBeenCalledWith("m1");
  });

  it("lets the after-meeting steps go again when deleting the meeting fails (it is kept)", async () => {
    const d = deps({ deleteMeeting: vi.fn().mockRejectedValue(new Error("disk busy")) });
    await expect(undoDetectedMeeting("m1", d)).rejects.toThrow("disk busy");
    expect(d.refresh).not.toHaveBeenCalled();
    expect(d.restore).toHaveBeenCalledWith("m1");
  });

  it("keeps the after-meeting steps off a meeting that was deleted", async () => {
    const d = deps();
    expect(await undoDetectedMeeting("m1", d)).toBe(true);
    expect(d.restore).not.toHaveBeenCalled();
  });

  it("leaves a different meeting alone (the pill is about an older one)", async () => {
    const d = deps({ activeMeetingId: () => "m2" });
    expect(await undoDetectedMeeting("m1", d)).toBe(false);
    expect(d.endMeeting).not.toHaveBeenCalled();
    expect(d.discard).not.toHaveBeenCalled();
    expect(d.deleteMeeting).not.toHaveBeenCalled();
  });

  it("only undoes a meeting in its first minute, and keeps a longer one untouched", async () => {
    const at = (age: number) => deps({ now: () => 1_000_000 + age });
    expect(await undoDetectedMeeting("m1", at(UNDO_WINDOW_MS))).toBe(true);
    const late = at(UNDO_WINDOW_MS + 1);
    expect(await undoDetectedMeeting("m1", late)).toBe(false);
    expect(late.discard).not.toHaveBeenCalled();
    expect(late.endMeeting).not.toHaveBeenCalled();
    expect(late.deleteMeeting).not.toHaveBeenCalled();
    const unknown = deps({ startedAtMs: () => null });
    expect(await undoDetectedMeeting("m1", unknown)).toBe(false);
    expect(unknown.deleteMeeting).not.toHaveBeenCalled();
  });

  it("does nothing when no meeting is running", async () => {
    const d = deps({ activeMeetingId: () => null });
    expect(await undoDetectedMeeting("m1", d)).toBe(false);
    expect(d.endMeeting).not.toHaveBeenCalled();
  });
});

describe("tooLateToUndo", () => {
  const at = (age: number, active: string | null = "m1", started: number | null = 1_000_000) => ({
    activeMeetingId: () => active,
    startedAtMs: () => started,
    now: () => 1_000_000 + age,
  });

  it("is true only for the running meeting past the Undo window", () => {
    expect(tooLateToUndo("m1", at(UNDO_WINDOW_MS + 1))).toBe(true);
    expect(tooLateToUndo("m1", at(UNDO_WINDOW_MS))).toBe(false);
    expect(tooLateToUndo("m1", at(UNDO_WINDOW_MS + 1, "m2"))).toBe(false);
    expect(tooLateToUndo("m1", at(UNDO_WINDOW_MS + 1, null))).toBe(false);
    expect(tooLateToUndo("m1", at(UNDO_WINDOW_MS + 1, "m1", null))).toBe(false);
  });
});
