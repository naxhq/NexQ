import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PersonCandidate, PersonResolution } from "../../lib/types";

const ipc = vi.hoisted(() => ({
  resolve: vi.fn(),
  people: vi.fn(),
  rename: vi.fn(async (..._a: unknown[]) => {}),
  renameAs: vi.fn(async (..._a: unknown[]) => ({ person_id: null, created: false, needs_choice: false })),
  recognizeInfo: vi.fn(),
  startRecognize: vi.fn(),
}));
vi.mock("../../lib/ipc", () => ({
  resolvePersonForName: (...a: unknown[]) => ipc.resolve(...a),
  getMeetingPeople: (...a: unknown[]) => ipc.people(...a),
  renameSpeaker: (...a: unknown[]) => ipc.rename(...a),
  renameSpeakerAs: (...a: unknown[]) => ipc.renameAs(...a),
  getRecognizeInfo: (...a: unknown[]) => ipc.recognizeInfo(...a),
  startRecognizePeople: (...a: unknown[]) => ipc.startRecognize(...a),
}));

import { useJobStore } from "../../stores/jobStore";
import { useToastStore } from "../../stores/toastStore";
import { planRename, renameFromTranscript, saveRename } from "./speakerRename";

const candidate = (over: Partial<PersonCandidate> = {}): PersonCandidate => ({
  person_id: "p1", name: "Jill", color: "#4a6cf7", similarity: 0.8, last_meeting_title: "Sync", last_meeting_date: "2026-03-01T10:00:00Z", meetings: 2, ...over,
});

const resolution = (over: Partial<PersonResolution>): PersonResolution => ({ enabled: true, has_print: true, can_learn: true, candidates: [], auto_link: null, ...over });

function toasts() {
  return useToastStore.getState().toasts;
}

beforeEach(() => {
  useToastStore.setState({ toasts: [] });
  for (const fn of [ipc.resolve, ipc.people, ipc.rename, ipc.renameAs, ipc.recognizeInfo, ipc.startRecognize]) fn.mockReset();
  ipc.recognizeInfo.mockResolvedValue({ available: true, reason: null, mode: "recognize", running_job: null });
  ipc.startRecognize.mockResolvedValue({ id: "j1", kind: "speakers", meeting_id: "m1", status: "queued", progress: 0, recognize: true });
  useJobStore.setState({ jobs: {}, loaded: true });
  ipc.rename.mockResolvedValue(undefined);
  ipc.renameAs.mockResolvedValue({ person_id: null, created: false, needs_choice: false });
  ipc.people.mockResolvedValue([]);
});

describe("planRename: what a name typed for a speaker needs", () => {
  it("asks which person when several share the name, before anything is saved", async () => {
    ipc.resolve.mockResolvedValue(resolution({ candidates: [candidate(), candidate({ person_id: "p2" })] }));
    const plan = await planRename("m1", "them:S1", "Jill");
    expect(plan.kind).toBe("choose");
    await saveRename("m1", "them:S1", "Jill", plan);
    expect(ipc.rename).not.toHaveBeenCalled();
    expect(ipc.renameAs).not.toHaveBeenCalled();
  });

  it("saves the name and asks to remember a new voice, or to update the one it recognizes", async () => {
    ipc.resolve.mockResolvedValue(resolution({}));
    const remember = await planRename("m1", "them:S1", "Jill");
    expect(remember).toEqual({ kind: "learn", learn: { kind: "remember", name: "Jill" } });
    await saveRename("m1", "them:S1", "Jill", remember);
    expect(ipc.renameAs).toHaveBeenCalledWith("m1", "them:S1", "Jill", { kind: "skip" });

    ipc.resolve.mockResolvedValue(resolution({ candidates: [candidate()], auto_link: "p1" }));
    expect(await planRename("m1", "them:S1", "Jill")).toEqual({ kind: "learn", learn: { kind: "update", name: "Jill", personId: "p1" } });
  });

  it("asks nothing for a speaker that is already that person, and finds the voice when there is none", async () => {
    ipc.resolve.mockResolvedValue(resolution({}));
    expect(await planRename("m1", "them:S1", "Jill", "jill")).toEqual({ kind: "plain", find: null });
    ipc.resolve.mockResolvedValue(resolution({ has_print: false }));
    expect(await planRename("m1", "them:S1", "Jill")).toEqual({ kind: "plain", find: { kind: "find", name: "Jill", waiting: false, missed: false } });
  });

  it("asks nothing for the name a speaker was renamed away from: the backend links the person back", async () => {
    ipc.resolve.mockResolvedValue(resolution({ candidates: [candidate()], auto_link: "p1", restores: true }));
    const plan = await planRename("m1", "them:S1", "Jill");
    expect(plan).toEqual({ kind: "plain", find: null });
    await saveRename("m1", "them:S1", "Jill", plan);
    expect(ipc.rename).toHaveBeenCalledWith("m1", "them:S1", "Jill");
    expect(ipc.renameAs).not.toHaveBeenCalled();
  });

  it("is a plain rename with speaker memory off or outside the app", async () => {
    ipc.resolve.mockResolvedValue(resolution({ enabled: false }));
    expect(await planRename("m1", "them:S1", "Jill")).toEqual({ kind: "plain", find: null });
    ipc.resolve.mockRejectedValue(new Error("no app"));
    const plan = await planRename("m1", "them:S1", "Jill");
    expect(plan).toEqual({ kind: "plain", find: null });
    await saveRename("m1", "them:S1", "Jill", plan);
    expect(ipc.rename).toHaveBeenCalledWith("m1", "them:S1", "Jill");
  });
});

describe("a name typed in the Transcript tab asks the same questions as the Speakers tab", () => {
  it("saves the name and offers to remember the voice, which is learned only when the person says so", async () => {
    ipc.resolve.mockResolvedValue(resolution({}));
    await renameFromTranscript("m1", "them:S1", "Jill", vi.fn());
    expect(ipc.renameAs).toHaveBeenCalledTimes(1);
    expect(ipc.renameAs).toHaveBeenLastCalledWith("m1", "them:S1", "Jill", { kind: "skip" });
    const [toast] = toasts();
    expect(toast.message).toBe("Remember Jill's voice?");
    expect(toast.action?.label).toBe("Remember");
    toast.action?.onClick();
    expect(ipc.renameAs).toHaveBeenLastCalledWith("m1", "them:S1", "Jill", { kind: "new" });
  });

  it("offers to update a person it recognizes", async () => {
    ipc.resolve.mockResolvedValue(resolution({ candidates: [candidate()], auto_link: "p1" }));
    await renameFromTranscript("m1", "them:S1", "Jill", vi.fn());
    const [toast] = toasts();
    expect(toast.message).toBe("Update Jill's voice with this meeting?");
    toast.action?.onClick();
    expect(ipc.renameAs).toHaveBeenLastCalledWith("m1", "them:S1", "Jill", { kind: "person", person_id: "p1" });
  });

  it("saves a name several people share and sends the choice to the Speakers tab", async () => {
    ipc.resolve.mockResolvedValue(resolution({ candidates: [candidate(), candidate({ person_id: "p2" })] }));
    const open = vi.fn();
    await renameFromTranscript("m1", "them:S1", "Jill", open);
    expect(ipc.renameAs).toHaveBeenCalledWith("m1", "them:S1", "Jill", { kind: "skip" });
    const [toast] = toasts();
    expect(toast.message).toContain("Several people are named Jill");
    toast.action?.onClick();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("does not ask again for a speaker already linked to a person of that name", async () => {
    ipc.people.mockResolvedValue([{ speaker_id: "them:S1", person: { id: "p1", name: "Jill", color: "#fff", is_self: false }, suggested: null, match_score: null, pending: [] }]);
    ipc.resolve.mockResolvedValue(resolution({}));
    await renameFromTranscript("m1", "them:S1", "jill", vi.fn());
    expect(ipc.rename).toHaveBeenCalledWith("m1", "them:S1", "jill");
    expect(toasts()).toHaveLength(0);
  });

  it("is a plain save with no question without speaker memory", async () => {
    ipc.resolve.mockResolvedValue(resolution({ enabled: false }));
    await renameFromTranscript("m1", "them:S1", "Jill", vi.fn());
    expect(ipc.rename).toHaveBeenCalledWith("m1", "them:S1", "Jill");
    expect(toasts()).toHaveLength(0);
  });

  it("offers 'Find this voice' for a speaker with no voice in the meeting, which starts the same job as the Speakers tab", async () => {
    ipc.resolve.mockResolvedValue(resolution({ has_print: false }));
    await renameFromTranscript("m1", "them:S1", "Jill", vi.fn());
    expect(ipc.rename).toHaveBeenCalledWith("m1", "them:S1", "Jill");
    const [toast] = toasts();
    expect(toast.message).toBe("NexQ has no voice for this speaker in this meeting yet.");
    expect(toast.action?.label).toBe("Find this voice");
    expect(ipc.startRecognize).not.toHaveBeenCalled();
    toast.action?.onClick();
    await vi.waitFor(() => expect(ipc.startRecognize).toHaveBeenCalledWith("m1"));
    await vi.waitFor(() => expect(Object.keys(useJobStore.getState().jobs)).toContain("j1"));
  });

  it("says why instead when the voice cannot be looked for (no model, no recording, a live meeting)", async () => {
    ipc.resolve.mockResolvedValue(resolution({ has_print: false }));
    ipc.recognizeInfo.mockResolvedValue({ available: false, reason: "This meeting has no recording, so its speakers can not be found.", reason_code: "speakers.noRecording", mode: "recognize", running_job: null });
    await renameFromTranscript("m1", "them:S1", "Jill", vi.fn());
    const [toast] = toasts();
    expect(toast.message).toContain("NexQ has no voice for this speaker in this meeting yet.");
    expect(toast.message).toContain("no recording");
    expect(toast.action).toBeUndefined();
    expect(ipc.startRecognize).not.toHaveBeenCalled();
  });

  it("offers nothing to find for a placeholder name or with speaker memory off", async () => {
    ipc.resolve.mockResolvedValue(resolution({ has_print: false, can_learn: false }));
    await renameFromTranscript("m1", "them:S1", "Speaker 4", vi.fn());
    ipc.resolve.mockResolvedValue(resolution({ enabled: false, has_print: false }));
    await renameFromTranscript("m1", "them:S1", "Jill", vi.fn());
    expect(toasts()).toHaveLength(0);
  });
});
