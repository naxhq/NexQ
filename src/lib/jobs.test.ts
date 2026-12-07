import { beforeEach, describe, expect, it, vi } from "vitest";
const invokeMock = vi.hoisted(() => vi.fn().mockResolvedValue(true));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invokeMock(...args) }));

import type { JobView } from "./types";
import { jobTitle, onJobReported, resetHandledJobs, speakersFoundToast, type JobDoneDeps } from "./jobs";
import type { SpeakersFound } from "./types";

function job(over: Partial<JobView> = {}): JobView {
  return {
    id: "j1",
    kind: "import",
    meeting_id: "m1",
    status: "done",
    progress: 1,
    provider: "deepgram",
    error: null,
    created_at: "2026-02-10T10:00:00Z",
    updated_at: "2026-02-10T10:05:00Z",
    phase: null,
    waiting: null,
    title: "Budget call",
    local: false,
    workspace_id: "general",
    ...over,
  };
}

function deps(): JobDoneDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    refresh: vi.fn(() => void calls.push("refresh")),
    toast: vi.fn((m: string) => void calls.push(`toast:${m}`)),
    postMeeting: vi.fn(async (id: string) => void calls.push(`post:${id}`)),
  };
}

beforeEach(() => resetHandledJobs());

describe("what a job is called", () => {
  it("is its title, and Recording when the backend found neither a title nor a file name", () => {
    expect(jobTitle(job())).toBe("Budget call");
    expect(jobTitle(job({ title: "  " }))).toBe("Recording");
  });
});

describe("what the launcher does when a job reports in", () => {
  it("a finished import refreshes the lists, says so and runs the after-meeting steps for the new meeting", async () => {
    const d = deps();
    expect(await onJobReported(job(), d)).toBe(true);
    expect(d.calls).toEqual(["refresh", 'toast:Added "Budget call" as a meeting', "post:m1"]);
  });

  it("a job that is not finished does nothing", async () => {
    const d = deps();
    for (const status of ["queued", "running", "failed", "interrupted", "cancelled"] as const) {
      expect(await onJobReported(job({ status, meeting_id: null }), d)).toBe(false);
    }
    expect(d.calls).toEqual([]);
  });

  it("a transcript made again says it is ready, once, and runs none of the after-meeting steps", async () => {
    const d = deps();
    const again = job({ id: "r1", kind: "retranscribe", title: "Budget call" });
    expect(await onJobReported(again, d)).toBe(true);
    expect(d.toast).toHaveBeenCalledWith(expect.stringContaining('A new transcript of "Budget call" is ready'));
    expect(d.postMeeting).not.toHaveBeenCalled();
    expect(d.refresh).not.toHaveBeenCalled();
    expect(await onJobReported(again, d)).toBe(false);
  });

  it("a transcript made again that is not done says nothing", async () => {
    const d = deps();
    expect(await onJobReported(job({ kind: "retranscribe", status: "running" }), d)).toBe(false);
    expect(await onJobReported(job({ kind: "retranscribe", status: "failed" }), d)).toBe(false);
    expect(d.calls).toEqual([]);
  });

  it("a done job without a meeting does nothing", async () => {
    const d = deps();
    expect(await onJobReported(job({ meeting_id: null }), d)).toBe(false);
  });

  it("hearing the same finished job twice runs the steps once", async () => {
    const d = deps();
    expect(await onJobReported(job(), d)).toBe(true);
    expect(await onJobReported(job(), d)).toBe(false);
    expect(d.postMeeting).toHaveBeenCalledTimes(1);
    // A different job is its own.
    expect(await onJobReported(job({ id: "j2", meeting_id: "m2" }), d)).toBe(true);
    expect(d.postMeeting).toHaveBeenCalledTimes(2);
  });

  it("the after-meeting steps failing does not undo the import", async () => {
    const d = deps();
    d.postMeeting = vi.fn(async () => {
      throw new Error("no model");
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await onJobReported(job(), d)).toBe(true);
    expect(d.refresh).toHaveBeenCalled();
  });
});

describe("speakersFoundToast", () => {
  const found = (over: Partial<SpeakersFound>): SpeakersFound => ({ meeting_id: "m1", title: "Budget call", kind: "new_version", speakers: 2, lines: 9, version_id: "v2", active: true, ...over });

  it("says once that speakers were found, naming the meeting", () => {
    const toast = vi.fn();
    speakersFoundToast(found({}), toast);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0][0]).toContain("Budget call");
    expect(toast.mock.calls[0][0]).toContain("earlier transcript is kept");
  });

  it("says where the new transcript is when it is not the one in use", () => {
    const toast = vi.fn();
    speakersFoundToast(found({ active: false }), toast);
    expect(toast.mock.calls[0][0]).toContain("under Versions in the meeting");
  });

  it("stays quiet when nothing was made (the meeting says what happened)", () => {
    const toast = vi.fn();
    for (const kind of ["voices", "single_speaker", "nothing_to_change"] as const) speakersFoundToast(found({ kind }), toast);
    expect(toast).not.toHaveBeenCalled();
  });
});

describe("speakersFoundToast for Recognize people", () => {
  const recognized = (over: Partial<SpeakersFound>): SpeakersFound => ({
    meeting_id: "m1", title: "Budget call", kind: "voices", speakers: 2, lines: 0, version_id: null, active: false, recognize: true, recognized: 0, suggested: 0,
    people: [], self_updated: false, self_known: false, unheard: 0, undo: null, ...over,
  });
  const person = (name: string, kind: NonNullable<SpeakersFound["people"]>[number]["kind"]) => ({ person_id: name.toLowerCase(), name, kind });

  it("says who was learned and that your own voice was updated, with a View People action that opens the People settings", () => {
    const toast = vi.fn();
    const view = vi.fn();
    speakersFoundToast(recognized({ people: [person("Lucia", "new")], self_updated: true }), toast, view);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0][0]).toBe('"Budget call": Learned Lucia (new). Updated your voice.');
    expect(toast.mock.calls[0][1]).toMatchObject({ label: "View People" });
    toast.mock.calls[0][1].onClick();
    expect(view).toHaveBeenCalledTimes(1);
  });

  it("names people that were updated, recognized or already known, in one list", () => {
    const toast = vi.fn();
    speakersFoundToast(
      recognized({ people: [person("Ana", "updated"), person("Bo", "updated"), person("Cy", "matched"), person("Di", "known")], self_known: true }),
      toast,
      vi.fn(),
    );
    expect(toast.mock.calls[0][0]).toBe('"Budget call": Updated Ana and Bo. Recognized Cy. Already up to date: Di and your voice.');
  });

  it("says when a name needs a choice or only a suggestion was made", () => {
    const toast = vi.fn();
    speakersFoundToast(recognized({ people: [person("Ana", "ambiguous"), person("Mia", "suggested")] }), toast, vi.fn());
    expect(toast.mock.calls[0][0]).toContain("Possible match: Mia. Check the Speakers tab.");
    expect(toast.mock.calls[0][0]).toContain("Not sure which Ana you mean");
  });

  it("says why nothing was learned: too little speech, or nothing named", () => {
    const toast = vi.fn();
    speakersFoundToast(recognized({ unheard: 1 }), toast, vi.fn());
    expect(toast.mock.calls[0][0]).toBe('Nothing learned in "Budget call": the speakers you named have too little speech to learn from.');
    speakersFoundToast(recognized({}), toast, vi.fn());
    expect(toast.mock.calls[1][0]).toContain("no speaker has a name yet");
  });

  it("adds a note when some of the named speakers had too little speech", () => {
    const toast = vi.fn();
    speakersFoundToast(recognized({ people: [person("Lucia", "new")], unheard: 1 }), toast, vi.fn());
    expect(toast.mock.calls[0][0]).toContain("Some speakers you named have too little speech");
  });

  it("offers Undo only when the run added something, and takes it back", async () => {
    const toast = vi.fn();
    speakersFoundToast(recognized({ people: [person("Lucia", "known")] }), toast, vi.fn());
    expect(toast.mock.calls[0][1].secondary).toBeUndefined();

    const undo = { created_people: ["p1"], added_prints: [4, 5] };
    speakersFoundToast(recognized({ people: [person("Lucia", "new")], undo }), toast, vi.fn());
    const action = toast.mock.calls[1][1];
    expect(action.secondary).toMatchObject({ label: "Undo" });
    action.secondary.onClick();
    await vi.waitFor(() => expect(invokeMock).toHaveBeenCalledWith("undo_recognize_people", { meetingId: "m1", createdPeople: ["p1"], addedPrints: [4, 5] }));
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith("Undid what Recognize people added."));
  });

  it("says when there was nothing left to undo, and shows a failed undo as an error", async () => {
    const toast = vi.fn();
    const undo = { created_people: ["p1"], added_prints: [4] };
    speakersFoundToast(recognized({ people: [person("Lucia", "new")], undo }), toast, vi.fn());
    invokeMock.mockResolvedValueOnce(false);
    toast.mock.calls[0][1].secondary.onClick();
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith("Nothing left to undo."));

    invokeMock.mockRejectedValueOnce(new Error("db"));
    toast.mock.calls[0][1].secondary.onClick();
    const { useToastStore } = await import("../stores/toastStore");
    await vi.waitFor(() => expect(useToastStore.getState().toasts.some((t) => t.type === "error" && t.message === "Couldn't undo that.")).toBe(true));
  });

  it("does not add the Find speakers message when Recognize people also made a new transcript", () => {
    const toast = vi.fn();
    speakersFoundToast(recognized({ kind: "new_version", active: true }), toast, vi.fn());
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0][0]).not.toContain("earlier transcript");
  });
});
