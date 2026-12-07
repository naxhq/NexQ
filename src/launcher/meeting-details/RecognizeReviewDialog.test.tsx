import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ get: async () => undefined, set: async () => {}, onKeyChange: async () => () => {} }),
}));
vi.mock("@tauri-apps/api/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tauri-apps/api/core")>()),
  convertFileSrc: (path: string) => `asset://${path}`,
}));

const ipc = vi.hoisted(() => ({
  getRecognizeReview: vi.fn(),
  listPeople: vi.fn(),
  applyRecognizeReview: vi.fn(),
  undoRecognizePeople: vi.fn(),
  getRecordingInfo: vi.fn(),
}));
vi.mock("../../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/ipc")>()),
  getRecognizeReview: (...a: unknown[]) => ipc.getRecognizeReview(...a),
  listPeople: (...a: unknown[]) => ipc.listPeople(...a),
  applyRecognizeReview: (...a: unknown[]) => ipc.applyRecognizeReview(...a),
  undoRecognizePeople: (...a: unknown[]) => ipc.undoRecognizePeople(...a),
  getRecordingInfo: (...a: unknown[]) => ipc.getRecordingInfo(...a),
}));

import { RecognizeReviewDialog } from "./RecognizeReviewDialog";
import { useRecognizeStore } from "../../stores/recognizeStore";
import { useToastStore } from "../../stores/toastStore";
import { BackendError } from "../../lib/backendMessage";
import type { PersonInfo, RecognizeReview, ReviewSpeaker } from "../../lib/types";

const person = (id: string, name: string, over: Partial<PersonInfo> = {}): PersonInfo =>
  ({ id, name, color: "#4a6cf7", is_self: false, suffix: null, meetings: 1, last_heard: null, positive_prints: 1, seconds: 60, ...over }) as PersonInfo;

const PEOPLE = [
  person("p-you", "You", { is_self: true }),
  person("p-lucia", "Lucia Dettori"),
  person("p-marcus", "Marcus Reed"),
  person("p-tom", "Tom Okafor"),
  person("p-elena", "Elena Petrova"),
];

const cand = (id: string, name: string, pct: number) => ({ person_id: id, name, label: name, color: "#111111", score: pct / 100, pct });

function speaker(over: Partial<ReviewSpeaker> & { speaker_id: string }): ReviewSpeaker {
  return { label: "Speaker 1", color: "#4a6cf7", talk_ms: 60_000, person_id: null, status: "none", reason: null, candidates: [], name_matches: [], clip: { start_ms: 1000, end_ms: 5000 }, ...over };
}

// One speaker of every kind, most talk first.
const FULL: RecognizeReview = {
  meeting_id: "m1",
  speakers: [
    speaker({ speaker_id: "you", label: "You", status: "you", person_id: "p-you", talk_ms: 900_000 }),
    speaker({ speaker_id: "them:S1", label: "Speaker 1", status: "clear", talk_ms: 600_000, candidates: [cand("p-marcus", "Marcus Reed", 94)] }),
    speaker({ speaker_id: "them:S2", label: "Speaker 2", status: "close", talk_ms: 500_000, candidates: [cand("p-elena", "Elena Petrova", 84), cand("p-tom", "Tom Okafor", 81)] }),
    speaker({ speaker_id: "them:S3", label: "Marcus Reed", status: "confirmed", person_id: "p-marcus", talk_ms: 400_000, candidates: [cand("p-marcus", "Marcus Reed", 97)] }),
    speaker({ speaker_id: "them:S5", label: "Lucia", status: "none", talk_ms: 350_000, name_matches: [{ person_id: "p-lucia", label: "Lucia Dettori", pct: 60 }] }),
    speaker({ speaker_id: "them:S6", label: "Speaker 6", status: "none", talk_ms: 330_000 }),
    speaker({ speaker_id: "them:S7", label: "Speaker 7", status: "clear", talk_ms: 300_000, candidates: [cand("p-tom", "Tom Okafor", 79)] }),
    speaker({ speaker_id: "them:S8", label: "Speaker 8", status: "clear", talk_ms: 120_000, candidates: [cand("p-tom", "Tom Okafor", 77)] }),
    speaker({ speaker_id: "them:S9", label: "Speaker 9", status: "no_voice", talk_ms: 20_000, clip: null }),
  ],
  same_voice: [{ a: "them:S7", b: "them:S8", score: 0.83 }],
};

const row = (id: string) => screen.getByTestId(`review-row-${id}`);
const saveButton = () => screen.getByRole("button", { name: "Save names" });

async function open(review: RecognizeReview = FULL) {
  ipc.getRecognizeReview.mockResolvedValue(review);
  const view = render(<RecognizeReviewDialog meetingId="m1" />);
  await screen.findByTestId("recognize-review");
  return view;
}

beforeEach(() => {
  ipc.getRecognizeReview.mockReset();
  ipc.listPeople.mockReset().mockResolvedValue(PEOPLE);
  ipc.applyRecognizeReview.mockReset().mockResolvedValue({ undo_id: "u1", renamed: 2, created: 0, learned: 2, merged: 0 });
  ipc.undoRecognizePeople.mockReset().mockResolvedValue(true);
  ipc.getRecordingInfo.mockReset().mockResolvedValue({ path: "C:/rec/m1.wav" });
  useRecognizeStore.setState({ reviewFor: "m1", ready: { m1: true }, changed: null });
  useToastStore.setState({ toasts: [] });
  vi.spyOn(window.HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(window.HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the review, row by row", () => {
  it("is a dialog titled 'Who spoke in this meeting?' with the counts and a row for each speaker", async () => {
    await open();
    expect(screen.getByRole("dialog", { name: "Who spoke in this meeting?" })).toBeInTheDocument();
    expect(screen.getByTestId("review-counts")).toHaveTextContent("Recognized: 5 · New voices: 2 · To check: 1");
    // The confirmed one is in the collapsed group, so it is not a row yet.
    expect(screen.getAllByRole("listitem").map((li) => li.getAttribute("data-status"))).toEqual(["you", "clear", "close", "none", "none", "clear", "clear", "no_voice"]);
  });

  it("clear: the proposed person and the percent, and it is checked", async () => {
    await open();
    const r = within(row("them:S1"));
    expect(r.getByRole("combobox", { name: "Person for Speaker 1" })).toHaveTextContent("Marcus Reed");
    expect(r.getByText("94%")).toBeInTheDocument();
    expect(r.getByRole("checkbox")).toBeChecked();
  });

  it("close: two choice chips with the higher one chosen, and the other can be chosen instead", async () => {
    await open();
    const r = within(row("them:S2"));
    const group = r.getByRole("group", { name: "Which one is Speaker 2?" });
    const elena = within(group).getByRole("button", { name: /Elena Petrova/ });
    const tom = within(group).getByRole("button", { name: /Tom Okafor/ });
    expect(elena).toHaveAttribute("aria-pressed", "true");
    expect(tom).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(tom);
    expect(tom).toHaveAttribute("aria-pressed", "true");
    expect(elena).toHaveAttribute("aria-pressed", "false");
  });

  it("none: 'New voice' with the name in a field, unchecked while the name is a number", async () => {
    await open();
    const r = within(row("them:S6"));
    expect(r.getByText("New voice")).toBeInTheDocument();
    expect(r.getByRole("textbox", { name: "Name for Speaker 6" })).toHaveValue("Speaker 6");
    expect(r.getByRole("checkbox")).not.toBeChecked();
  });

  it("you and no voice only inform: no checkbox, and the no-voice row says why", async () => {
    await open();
    expect(within(row("you")).queryByRole("checkbox")).toBeNull();
    expect(within(row("you")).getByTestId("review-you")).toBeInTheDocument();
    expect(within(row("them:S9")).queryByRole("checkbox")).toBeNull();
    expect(within(row("them:S9")).getByTestId("review-no-voice")).toHaveTextContent("too little clean speech");
  });

  it("confirmed speakers are in a collapsed group that opens on a click, and have no checkbox", async () => {
    await open();
    const toggle = screen.getByRole("button", { name: /Already confirmed \(1\)/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("review-row-them:S3")).toBeNull();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(within(row("them:S3")).getByTestId("review-confirmed")).toHaveTextContent("Marcus Reed");
    expect(within(row("them:S3")).queryByRole("checkbox")).toBeNull();
  });

  it("shows at most two candidates", async () => {
    const three = { ...FULL, speakers: [speaker({ speaker_id: "them:S2", label: "Speaker 2", status: "close", candidates: [cand("p-elena", "Elena Petrova", 84), cand("p-tom", "Tom Okafor", 81), cand("p-marcus", "Marcus Reed", 70)] })], same_voice: [] };
    await open(three);
    const group = within(row("them:S2")).getByRole("group", { name: "Which one is Speaker 2?" });
    expect(within(group).queryByRole("button", { name: /Marcus Reed/ })).toBeNull();
  });

  it("has a play button per voice: disabled without a sample, and it plays the sample from the recording", async () => {
    await open();
    expect(within(row("them:S9")).getByRole("button", { name: "Play a sample of Speaker 9" })).toHaveAttribute("aria-disabled", "true");
    const play = within(row("them:S1")).getByRole("button", { name: "Play a sample of Speaker 1" });
    await waitFor(() => expect(play).not.toHaveAttribute("aria-disabled"));
    await userEvent.click(play);
    expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(within(row("them:S1")).getByRole("button", { name: "Stop the sample of Speaker 1" })).toHaveAttribute("aria-pressed", "true");
  });

  it("the same-voice note offers a merge, and a merged row can be taken back", async () => {
    await open();
    const r = within(row("them:S8"));
    expect(r.getByTestId("review-same-voice")).toHaveTextContent("Speaker 8 and Speaker 7 sound like the same person.");
    expect(within(row("them:S7")).queryByTestId("review-same-voice")).toBeNull();
    await userEvent.click(r.getByRole("button", { name: "Merge into Speaker 7" }));
    expect(r.getByTestId("review-merged")).toHaveTextContent("Merged into Speaker 7");
    await userEvent.click(r.getByRole("button", { name: "Undo merge" }));
    expect(r.queryByTestId("review-merged")).toBeNull();
  });
});

describe("the same-name question", () => {
  it("asks 'There is already a Lucia Dettori. Same person?' for a new voice named like someone, and waits for the answer", async () => {
    await open();
    const r = within(row("them:S5"));
    const asked = r.getByTestId("review-same-name");
    expect(asked).toHaveTextContent("There is already a Lucia Dettori. Same person?");
    // It starts unchecked: nothing is saved before the question is answered.
    expect(r.getByRole("checkbox")).not.toBeChecked();
    await userEvent.click(r.getByRole("checkbox"));
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(saveButton());
    expect(ipc.applyRecognizeReview).not.toHaveBeenCalled();
  });

  it("'Same person' saves the existing person", async () => {
    await open();
    await userEvent.click(within(within(row("them:S5")).getByTestId("review-same-name")).getByRole("button", { name: "Same person" }));
    expect(within(row("them:S5")).getByRole("checkbox")).toBeChecked();
    await userEvent.click(saveButton());
    await waitFor(() => expect(ipc.applyRecognizeReview).toHaveBeenCalledTimes(1));
    const decisions = ipc.applyRecognizeReview.mock.calls[0][1];
    expect(decisions).toContainEqual({ speaker_id: "them:S5", action: "person", person_id: "p-lucia" });
  });

  it("'Different person' saves a new person with that name", async () => {
    await open();
    await userEvent.click(within(within(row("them:S5")).getByTestId("review-same-name")).getByRole("button", { name: "Different person" }));
    await userEvent.click(saveButton());
    await waitFor(() => expect(ipc.applyRecognizeReview).toHaveBeenCalledTimes(1));
    expect(ipc.applyRecognizeReview.mock.calls[0][1]).toContainEqual({ speaker_id: "them:S5", action: "new", name: "Lucia" });
  });

  it("asks again when the name is changed to another that exists, and not for a name nobody has", async () => {
    await open();
    const field = within(row("them:S6")).getByRole("textbox", { name: "Name for Speaker 6" });
    await userEvent.clear(field);
    await userEvent.type(field, "Marcus");
    expect(within(row("them:S6")).getByTestId("review-same-name")).toHaveTextContent("There is already a Marcus Reed. Same person?");
    await userEvent.clear(field);
    await userEvent.type(field, "Ingrid");
    expect(within(row("them:S6")).queryByTestId("review-same-name")).toBeNull();
  });
});

describe("saving", () => {
  it("is focused on Save names, so Enter saves the proposals as they are", async () => {
    await open();
    await waitFor(() => expect(saveButton()).toHaveFocus());
  });

  it("sends one decision per changed row, then closes, tells the Speakers tab, and offers Undo in one toast", async () => {
    const small: RecognizeReview = { meeting_id: "m1", same_voice: [], speakers: [FULL.speakers[1], FULL.speakers[2], FULL.speakers[5]] };
    await open(small);
    await userEvent.click(within(row("them:S2")).getByRole("button", { name: /Tom Okafor/ }));
    const name = within(row("them:S6")).getByRole("textbox", { name: "Name for Speaker 6" });
    await userEvent.clear(name);
    await userEvent.type(name, "Ingrid Larsen");
    expect(screen.getByTestId("review-footer-count")).toHaveTextContent("Selected: 3");
    await userEvent.click(saveButton());

    await waitFor(() => expect(ipc.applyRecognizeReview).toHaveBeenCalledTimes(1));
    expect(ipc.applyRecognizeReview).toHaveBeenCalledWith("m1", [
      { speaker_id: "them:S1", action: "person", person_id: "p-marcus" },
      { speaker_id: "them:S2", action: "person", person_id: "p-tom" },
      { speaker_id: "them:S6", action: "new", name: "Ingrid Larsen" },
    ]);
    await waitFor(() => expect(useRecognizeStore.getState().reviewFor).toBeNull());
    expect(useRecognizeStore.getState().ready["m1"]).toBeUndefined();
    expect(useRecognizeStore.getState().changed?.meetingId).toBe("m1");
    const toasts = useToastStore.getState().toasts;
    expect(toasts).toHaveLength(1);
    expect(toasts[0].message).toBe("Names saved.");
    expect(toasts[0].action?.label).toBe("Undo");
  });

  it("Undo in the toast takes the save back with its undo id, refreshes the speakers and offers the review again", async () => {
    await open({ meeting_id: "m1", same_voice: [], speakers: [FULL.speakers[1]] });
    await userEvent.click(saveButton());
    await waitFor(() => expect(useToastStore.getState().toasts).toHaveLength(1));
    const rev = useRecognizeStore.getState().changed?.rev ?? 0;
    await act(async () => {
      useToastStore.getState().toasts[0].action!.onClick();
    });
    await waitFor(() => expect(ipc.undoRecognizePeople).toHaveBeenCalledWith("m1", "u1"));
    await waitFor(() => expect(useRecognizeStore.getState().changed?.rev).toBeGreaterThan(rev));
    expect(useRecognizeStore.getState().ready["m1"]).toBe(true);
    expect(useToastStore.getState().toasts.some((t) => t.message === "Undid what Recognize people added.")).toBe(true);
  });

  it("a second save in a row offers its own Undo: the toast is replaced, not dropped as a duplicate", async () => {
    ipc.applyRecognizeReview
      .mockResolvedValueOnce({ undo_id: "u1", renamed: 1, created: 0, learned: 1, merged: 0 })
      .mockResolvedValueOnce({ undo_id: "u2", renamed: 1, created: 0, learned: 1, merged: 0 });
    const small: RecognizeReview = { meeting_id: "m1", same_voice: [], speakers: [FULL.speakers[1]] };
    const first = await open(small);
    await userEvent.click(saveButton());
    await waitFor(() => expect(useToastStore.getState().toasts.filter((t) => !t.leaving)).toHaveLength(1));
    first.unmount();
    // The review is opened again (Review results) and saved again within a few seconds.
    useRecognizeStore.setState({ reviewFor: "m1", ready: { m1: true } });
    await open(small);
    await userEvent.click(saveButton());
    await waitFor(() => expect(ipc.applyRecognizeReview).toHaveBeenCalledTimes(2));
    const live = useToastStore.getState().toasts.filter((t) => !t.leaving);
    expect(live).toHaveLength(1);
    await act(async () => {
      live[0].action!.onClick();
    });
    await waitFor(() => expect(ipc.undoRecognizePeople).toHaveBeenCalledWith("m1", "u2"));
  });

  it("says the backend's reason in a toast when Undo is refused (the meeting changed since the save)", async () => {
    ipc.undoRecognizePeople.mockRejectedValue(new BackendError({ code: "speakers.undoStale", params: {}, message: "Can't undo: this meeting changed since you saved." }));
    await open({ meeting_id: "m1", same_voice: [], speakers: [FULL.speakers[1]] });
    await userEvent.click(saveButton());
    await waitFor(() => expect(useToastStore.getState().toasts).toHaveLength(1));
    await act(async () => {
      useToastStore.getState().toasts[0].action!.onClick();
    });
    await waitFor(() => expect(useToastStore.getState().toasts.some((t) => t.type === "error" && t.message === "Can't undo: this meeting changed since you saved.")).toBe(true));
    // Nothing was taken back, so the review is not offered again.
    expect(useRecognizeStore.getState().ready["m1"]).toBeUndefined();
  });

  it("uses the general sentence when Undo fails for another reason", async () => {
    ipc.undoRecognizePeople.mockRejectedValue(new Error("boom"));
    await open({ meeting_id: "m1", same_voice: [], speakers: [FULL.speakers[1]] });
    await userEvent.click(saveButton());
    await waitFor(() => expect(useToastStore.getState().toasts).toHaveLength(1));
    await act(async () => {
      useToastStore.getState().toasts[0].action!.onClick();
    });
    await waitFor(() => expect(useToastStore.getState().toasts.some((t) => t.type === "error" && t.message === "Couldn't undo that.")).toBe(true));
  });

  it("says so, and stays open, when saving fails", async () => {
    ipc.applyRecognizeReview.mockRejectedValue(new Error("disk full"));
    await open({ meeting_id: "m1", same_voice: [], speakers: [FULL.speakers[1]] });
    await userEvent.click(saveButton());
    await waitFor(() => expect(useToastStore.getState().toasts.some((t) => t.type === "error")).toBe(true));
    expect(useRecognizeStore.getState().reviewFor).toBe("m1");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("with nothing to save the button is off and says why, and sends nothing", async () => {
    await open({ meeting_id: "m1", same_voice: [], speakers: [FULL.speakers[0], FULL.speakers[8]] });
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(saveButton());
    expect(ipc.applyRecognizeReview).not.toHaveBeenCalled();
    await userEvent.hover(saveButton());
    expect(await screen.findByText("Nothing is selected to save.")).toBeInTheDocument();
  });

  it("a merged row is saved as a merge into the louder speaker", async () => {
    await open();
    await userEvent.click(within(row("them:S8")).getByRole("button", { name: "Merge into Speaker 7" }));
    await userEvent.click(saveButton());
    await waitFor(() => expect(ipc.applyRecognizeReview).toHaveBeenCalledTimes(1));
    const decisions = ipc.applyRecognizeReview.mock.calls[0][1];
    expect(decisions).toContainEqual({ speaker_id: "them:S8", action: "merge_speaker", into_speaker_id: "them:S7" });
    expect(decisions.filter((d: { speaker_id: string }) => d.speaker_id === "them:S8")).toHaveLength(1);
  });

  it("a person chosen in the list replaces the proposal", async () => {
    await open({ meeting_id: "m1", same_voice: [], speakers: [FULL.speakers[1]] });
    await userEvent.click(within(row("them:S1")).getByRole("combobox", { name: "Person for Speaker 1" }));
    await userEvent.keyboard("elena{Enter}");
    await userEvent.click(saveButton());
    await waitFor(() => expect(ipc.applyRecognizeReview).toHaveBeenCalledTimes(1));
    expect(ipc.applyRecognizeReview.mock.calls[0][1]).toEqual([{ speaker_id: "them:S1", action: "person", person_id: "p-elena" }]);
  });
});

describe("leaving the review", () => {
  it("Skip closes it and saves nothing", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(useRecognizeStore.getState().reviewFor).toBeNull();
    expect(ipc.applyRecognizeReview).not.toHaveBeenCalled();
    // The results can be read again from the Speakers tab.
    expect(useRecognizeStore.getState().ready["m1"]).toBe(true);
  });

  it("Escape closes it, and Escape inside the people list closes only the list", async () => {
    await open();
    await userEvent.click(within(row("them:S1")).getByRole("combobox", { name: "Person for Speaker 1" }));
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(useRecognizeStore.getState().reviewFor).toBe("m1");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(useRecognizeStore.getState().reviewFor).toBeNull());
  });
});

describe("loading", () => {
  it("shows that it is reading the results first", async () => {
    let resolve!: (r: RecognizeReview) => void;
    ipc.getRecognizeReview.mockReturnValue(new Promise<RecognizeReview>((r) => (resolve = r)));
    render(<RecognizeReviewDialog meetingId="m1" />);
    expect(screen.getByRole("status")).toHaveTextContent("Reading the results");
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
    await act(async () => resolve(FULL));
    expect(await screen.findByTestId("recognize-review")).toBeInTheDocument();
  });

  it("says when the results cannot be read and Retry reads them again", async () => {
    ipc.getRecognizeReview.mockRejectedValueOnce(new Error("database is locked"));
    render(<RecognizeReviewDialog meetingId="m1" />);
    expect(await screen.findByTestId("review-error")).toHaveTextContent("Could not read the results.");
    ipc.getRecognizeReview.mockResolvedValue(FULL);
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByTestId("recognize-review")).toBeInTheDocument();
    expect(ipc.getRecognizeReview).toHaveBeenCalledTimes(2);
  });

  it("says there are no voices when the recording has none", async () => {
    await open({ meeting_id: "m1", speakers: [], same_voice: [] });
    expect(screen.getByText("No voices were found in this recording.")).toBeInTheDocument();
    expect(screen.queryByTestId("review-counts")).toBeNull();
  });

  it("works when the list of people cannot be read: the people the voices sounded like are still offered", async () => {
    ipc.listPeople.mockRejectedValue(new Error("offline"));
    await open({ meeting_id: "m1", same_voice: [], speakers: [FULL.speakers[1]] });
    await userEvent.click(within(row("them:S1")).getByRole("combobox", { name: "Person for Speaker 1" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(expect.arrayContaining(["New person", "Marcus Reed"]));
  });
});
