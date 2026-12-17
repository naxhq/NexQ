import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TranscriptRow, type RowEditing, type TranscriptRowProps } from "./TranscriptRow";

function props(overrides: Partial<TranscriptRowProps> = {}): TranscriptRowProps {
  return {
    segment: {
      id: "s1",
      text: "We ship on Friday",
      speaker: "Them",
      speaker_id: "them",
      speaker_tag: "S2",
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
    speakerLabel: "Speaker 2",
    speakerColorClass: "",
    transcriptFontSize: 13,
    transcriptTextColor: "#fff",
    translationFontSize: 12,
    translationTextColor: "#fb0",
    canBookmark: false,
    onSeek: vi.fn(),
    onToggleBookmark: vi.fn(),
    ...overrides,
  };
}

describe("TranscriptRow remote speaker name", () => {
  it("renames the speaker on click + Enter without seeking", () => {
    const onRenameSpeaker = vi.fn();
    const onSeek = vi.fn();
    render(<TranscriptRow {...props({ renameKey: "them:S2", onRenameSpeaker, onSeek })} />);

    fireEvent.click(screen.getByRole("button", { name: "Speaker 2" }));
    const input = screen.getByLabelText("Speaker name");
    fireEvent.change(input, { target: { value: "  Erin " } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onRenameSpeaker).toHaveBeenCalledWith("them:S2", "Erin");
    expect(onSeek).not.toHaveBeenCalled();
  });

  it("Escape keeps the name", () => {
    const onRenameSpeaker = vi.fn();
    render(<TranscriptRow {...props({ renameKey: "them:S2", onRenameSpeaker })} />);
    fireEvent.click(screen.getByRole("button", { name: "Speaker 2" }));
    const input = screen.getByLabelText("Speaker name");
    fireEvent.change(input, { target: { value: "Erin" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onRenameSpeaker).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Speaker 2" })).toBeTruthy();
  });

  it("other speakers are plain labels", () => {
    render(<TranscriptRow {...props()} />);
    expect(screen.queryByRole("button", { name: "Speaker 2" })).toBeNull();
    expect(screen.getByText("Speaker 2")).toBeTruthy();
  });
});

function editing(over: Partial<RowEditing> = {}): RowEditing {
  return { showOriginal: false, onSave: vi.fn(), onHide: vi.fn(), onRestore: vi.fn(), onUnhide: vi.fn(), ...over };
}

function row(over: Record<string, unknown>) {
  const base = props().segment;
  return { ...base, ...over } as TranscriptRowProps["segment"];
}

describe("TranscriptRow editing", () => {
  it("has no edit actions in a meeting that cannot be edited", () => {
    render(<TranscriptRow {...props()} />);
    expect(screen.queryByRole("button", { name: "Edit this line" })).toBeNull();
  });

  it("edits a line inline: Enter saves the text, without seeking", () => {
    const e = editing();
    const onSeek = vi.fn();
    render(<TranscriptRow {...props({ editing: e, onSeek })} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit this line" }));
    const box = screen.getByRole("textbox", { name: "Edit this line" });
    expect(box).toHaveFocus();
    fireEvent.change(box, { target: { value: "We ship on Monday" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(e.onSave).toHaveBeenCalledWith(expect.objectContaining({ id: "s1" }), "We ship on Monday");
    expect(onSeek).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("Escape leaves the line as it was, and Shift+Enter is a new line, not a save", () => {
    const e = editing();
    render(<TranscriptRow {...props({ editing: e })} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit this line" }));
    const box = screen.getByRole("textbox", { name: "Edit this line" });
    fireEvent.change(box, { target: { value: "other" } });
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    expect(e.onSave).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Escape" });
    expect(e.onSave).not.toHaveBeenCalled();
    expect(screen.getByText("We ship on Friday")).toBeTruthy();
  });

  it("leaving the box saves what was typed, once", () => {
    const e = editing();
    render(<TranscriptRow {...props({ editing: e })} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit this line" }));
    const box = screen.getByRole("textbox", { name: "Edit this line" });
    fireEvent.change(box, { target: { value: "Changed" } });
    fireEvent.blur(box);
    expect(e.onSave).toHaveBeenCalledTimes(1);
  });

  it("marks an edited line: the changed words are underlined, and the original is in the marker", () => {
    const edited = row({ text: "We ship on Monday", originalText: "We ship on Friday", edited: true });
    const { container } = render(<TranscriptRow {...props({ editing: editing(), segment: edited })} />);
    const marks = container.querySelectorAll("mark[data-edit-kind]");
    expect(Array.from(marks).map((m) => m.textContent)).toEqual(["Monday"]);
    const marker = screen.getByTestId("edited-marker");
    expect(marker.getAttribute("aria-label")).toContain("Original: We ship on Friday");
    // unedited words are plain text
    expect(container.textContent).toContain("We ship on Monday");
  });

  it("Show original reads the line as it was said, with a way to tell it was edited", () => {
    const edited = row({ text: "We ship on Monday", originalText: "We ship on Friday", edited: true });
    render(<TranscriptRow {...props({ editing: editing({ showOriginal: true }), segment: edited })} />);
    expect(screen.getByText("We ship on Friday")).toBeTruthy();
    expect(screen.queryByText("We ship on Monday")).toBeNull();
    expect(screen.getByTestId("edited-marker").getAttribute("aria-label")).toContain("Edited to: We ship on Monday");
    // no editing while looking at the original
    expect(screen.queryByRole("button", { name: "Edit this line" })).toBeNull();
  });

  it("per-line Restore is offered only for an edited line, and puts the original back", () => {
    const e = editing();
    const { rerender } = render(<TranscriptRow {...props({ editing: e })} />);
    expect(screen.queryByRole("button", { name: "Restore the original of this line" })).toBeNull();
    rerender(<TranscriptRow {...props({ editing: e, segment: row({ text: "Edited", originalText: "We ship on Friday", edited: true }) })} />);
    fireEvent.click(screen.getByRole("button", { name: "Restore the original of this line" }));
    expect(e.onRestore).toHaveBeenCalledWith(expect.objectContaining({ id: "s1" }));
  });

  it("removing a line folds it into one line with Restore", () => {
    const e = editing();
    render(<TranscriptRow {...props({ editing: e })} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove this line from the transcript" }));
    expect(e.onHide).toHaveBeenCalledWith(expect.objectContaining({ id: "s1" }));
  });

  it("a removed line shows as '1 line removed · Restore' and none of its words", () => {
    const e = editing();
    render(<TranscriptRow {...props({ editing: e, segment: row({ hidden: true, removed: true }) })} />);
    expect(screen.getByTestId("transcript-row-removed").textContent).toContain("1 line removed");
    expect(screen.queryByText("We ship on Friday")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Restore/ }));
    // bringing a removed line back is not "restore the original": its edits stay
    expect(e.onUnhide).toHaveBeenCalledTimes(1);
    expect(e.onRestore).not.toHaveBeenCalled();
  });

  it("says how many lines were removed when a row held several", () => {
    render(<TranscriptRow {...props({ editing: editing(), segment: row({ removed: true, mergedCount: 3, originalIds: ["a", "b", "c"] }) })} />);
    expect(screen.getByTestId("transcript-row-removed").textContent).toContain("3 lines removed");
  });

  it("Show original shows a removed line, marked as removed", () => {
    render(<TranscriptRow {...props({ editing: editing({ showOriginal: true }), segment: row({ hidden: true, removed: true }) })} />);
    expect(screen.queryByTestId("transcript-row-removed")).toBeNull();
    expect(screen.getByText("We ship on Friday")).toBeTruthy();
    expect(screen.getByText("Removed")).toBeTruthy();
  });
});
