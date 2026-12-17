import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { TranscriptRow, type RowEditing, type RowSpeakerTools, type TranscriptRowProps } from "./TranscriptRow";

const PEOPLE = [
  { key: "them:S1", name: "Speaker 1", color: "#111111", count: 4 },
  { key: "them:S2", name: "Erin", color: "#222222", count: 3 },
  { key: "them:S3", name: "Speaker 3", color: "#333333", count: 2 },
];

function tools(over: Partial<RowSpeakerTools> = {}): RowSpeakerTools {
  return {
    people: () => PEOPLE,
    canGive: (r) => r.speaker !== "User",
    personOf: () => "them:S1",
    countOf: (key) => (key === null ? 7 : 4),
    moveRow: vi.fn(),
    moveAll: vi.fn(),
    ...over,
  };
}

function editing(speakers?: RowSpeakerTools, over: Partial<RowEditing> = {}): RowEditing {
  return { showOriginal: false, onSave: vi.fn(), onHide: vi.fn(), onRestore: vi.fn(), onUnhide: vi.fn(), speakers, ...over };
}

function baseProps(over: Partial<TranscriptRowProps> = {}): TranscriptRowProps {
  return {
    segment: {
      id: "s1",
      text: "We ship on Friday",
      speaker: "Them",
      speaker_id: "them",
      speaker_tag: "S1",
      timestamp_ms: 1,
      is_final: true,
      confidence: 1,
      mergedCount: 1,
      originalIds: ["s1"],
      originalText: "We ship on Friday",
      edited: false,
      moved: false,
      removed: false,
    },
    index: 0,
    isActive: false,
    isSelected: false,
    isBookmarked: false,
    searchQuery: "",
    isSearchMatch: false,
    timestampLabel: "0:01",
    speakerLabel: "Speaker 1",
    speakerColorClass: "",
    transcriptFontSize: 13,
    transcriptTextColor: "#fff",
    translationFontSize: 12,
    translationTextColor: "#fb0",
    canBookmark: false,
    onSeek: vi.fn(),
    onToggleBookmark: vi.fn(),
    ...over,
  };
}

/** The row with its popover state kept like the transcript view keeps it. */
function Host({ over }: { over: Partial<TranscriptRowProps> }) {
  const [open, setOpen] = useState(false);
  return <TranscriptRow {...baseProps({ ...over, speakerPickerOpen: open, onSpeakerPicker: (_id, o) => setOpen(o) })} />;
}

const openPicker = () => fireEvent.click(screen.getByRole("button", { name: /Change who said this line/ }));

describe("who said this line, in a saved meeting", () => {
  it("makes the speaker label a button that lists the other people of the meeting", () => {
    const onSeek = vi.fn();
    render(<Host over={{ editing: editing(tools()), onSeek }} />);
    openPicker();
    const box = screen.getByTestId("past-line-speaker-popover");
    expect(within(box).getByRole("button", { name: "Erin" })).toBeTruthy();
    expect(within(box).getByRole("button", { name: "Speaker 3" })).toBeTruthy();
    // not the person it is under now
    expect(within(box).queryByRole("button", { name: "Speaker 1" })).toBeNull();
    expect(onSeek).not.toHaveBeenCalled();
  });

  it("only this line: asks, then gives just this row", () => {
    const t = tools();
    render(<Host over={{ editing: editing(t) }} />);
    openPicker();
    fireEvent.click(screen.getByRole("button", { name: "Erin" }));
    expect(screen.getByText("Give to Erin:")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Only this line" }));
    expect(t.moveRow).toHaveBeenCalledWith(expect.objectContaining({ id: "s1" }), "them:S2");
    expect(t.moveAll).not.toHaveBeenCalled();
    expect(screen.queryByTestId("past-line-speaker-popover")).toBeNull();
  });

  it("all lines of the speaker: shows how many, and gives them all", () => {
    const t = tools();
    render(<Host over={{ editing: editing(t) }} />);
    openPicker();
    fireEvent.click(screen.getByRole("button", { name: "Erin" }));
    fireEvent.click(screen.getByRole("button", { name: "All lines of Speaker 1 (4)" }));
    expect(t.moveAll).toHaveBeenCalledWith("them:S1", "them:S2");
    expect(t.moveRow).not.toHaveBeenCalled();
  });

  it("a line with no speaker offers all lines without a speaker, with their number", () => {
    const t = tools({ personOf: () => null });
    render(<Host over={{ editing: editing(t), speakerLabel: "Them" }} />);
    openPicker();
    fireEvent.click(screen.getByRole("button", { name: "Erin" }));
    fireEvent.click(screen.getByRole("button", { name: "All lines without a speaker (7)" }));
    expect(t.moveAll).toHaveBeenCalledWith(null, "them:S2");
  });

  it("does not ask when the line is all that the speaker has", () => {
    const t = tools({ countOf: () => 1 });
    render(<Host over={{ editing: editing(t) }} />);
    openPicker();
    fireEvent.click(screen.getByRole("button", { name: "Erin" }));
    expect(t.moveRow).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("past-line-speaker-popover")).toBeNull();
  });

  it("Back returns to the list with the focus on the person picked", () => {
    render(<Host over={{ editing: editing(tools()) }} />);
    openPicker();
    fireEvent.click(screen.getByRole("button", { name: "Erin" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("button", { name: "Erin" })).toHaveFocus();
  });

  it("every control has hover help", () => {
    render(<Host over={{ editing: editing(tools()) }} />);
    expect(screen.getByRole("button", { name: /Change who said this line/ }).hasAttribute("data-has-tooltip")).toBe(true);
    openPicker();
    expect(screen.getByRole("button", { name: "Erin" }).hasAttribute("data-has-tooltip")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Erin" }));
    for (const name of ["Only this line", "All lines of Speaker 1 (4)", "Back"]) {
      expect(screen.getByRole("button", { name }).hasAttribute("data-has-tooltip")).toBe(true);
    }
  });

  it("is not offered for a line of You", () => {
    const you = { ...baseProps().segment, speaker: "User", speaker_id: "you", speaker_tag: undefined } as TranscriptRowProps["segment"];
    render(<Host over={{ editing: editing(tools()), segment: you, speakerLabel: "You" }} />);
    expect(screen.queryByRole("button", { name: /Change who said this line/ })).toBeNull();
    expect(screen.getByText("You")).toBeTruthy();
  });

  it("is not offered while the original is shown, in a meeting that cannot be edited, or for a removed line", () => {
    const { unmount } = render(<Host over={{ editing: editing(tools(), { showOriginal: true }) }} />);
    expect(screen.queryByRole("button", { name: /Change who said this line/ })).toBeNull();
    unmount();
    const none = render(<Host over={{}} />);
    expect(screen.queryByRole("button", { name: /Change who said this line/ })).toBeNull();
    none.unmount();
    const removed = { ...baseProps().segment, removed: true } as TranscriptRowProps["segment"];
    render(<Host over={{ editing: editing(tools()), segment: removed }} />);
    expect(screen.queryByRole("button", { name: /Change who said this line/ })).toBeNull();
  });

  it("keeps renaming the person, from the popover", () => {
    const onRenameSpeaker = vi.fn();
    render(<Host over={{ editing: editing(tools()), renameKey: "them:S1", onRenameSpeaker }} />);
    openPicker();
    fireEvent.click(screen.getByRole("button", { name: "Rename Speaker 1" }));
    const input = screen.getByLabelText("Speaker name");
    fireEvent.change(input, { target: { value: "Dana" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRenameSpeaker).toHaveBeenCalledWith("them:S1", "Dana");
  });

  it("shows Restore for a line that was only given to another person", () => {
    const e = editing(tools());
    const moved = { ...baseProps().segment, moved: true } as TranscriptRowProps["segment"];
    render(<Host over={{ editing: e, segment: moved }} />);
    fireEvent.click(screen.getByRole("button", { name: "Restore the original of this line" }));
    expect(e.onRestore).toHaveBeenCalled();
  });

  it("marks a line given to another person, and the mark says who it was saved under", () => {
    const moved = { ...baseProps().segment, moved: true } as TranscriptRowProps["segment"];
    const { rerender } = render(<Host over={{ editing: editing(tools()), segment: moved, savedSpeakerLabel: "Speaker 2" }} />);
    expect(screen.getByTestId("edited-marker").getAttribute("aria-label")).toContain("Saved under Speaker 2");
    // not while the original is shown, and not for a line that was not given away
    rerender(<Host over={{ editing: editing(tools(), { showOriginal: true }), segment: moved, savedSpeakerLabel: "Speaker 2" }} />);
    expect(screen.queryByTestId("edited-marker")).toBeNull();
    rerender(<Host over={{ editing: editing(tools()), savedSpeakerLabel: "Speaker 2" }} />);
    expect(screen.queryByTestId("edited-marker")).toBeNull();
  });

  it("shows no speaker button when the meeting has nobody else to give the line to", () => {
    render(<Host over={{ editing: editing(tools({ canGive: () => false })) }} />);
    expect(screen.queryByRole("button", { name: /Change who said this line/ })).toBeNull();
    // the label stays a plain name (renamable by the usual box)
    expect(screen.getByText("Speaker 1")).toBeTruthy();
  });

  it("opens from the row's menu through the open flag, and a click inside never seeks", () => {
    const onSeek = vi.fn();
    const e = editing(tools());
    const { rerender } = render(<TranscriptRow {...baseProps({ editing: e, onSeek })} />);
    rerender(<TranscriptRow {...baseProps({ editing: e, onSeek, speakerPickerOpen: true, onSpeakerPicker: vi.fn() })} />);
    fireEvent.click(screen.getByTestId("past-line-speaker-popover"));
    expect(onSeek).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Erin" })).toBeTruthy();
  });
});
