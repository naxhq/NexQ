import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StaleSummaryBanner, TranscriptEditBar, editSummary } from "./TranscriptEditBar";
import type { TranscriptEditing } from "../../hooks/useTranscriptEditing";
import type { TranscriptVersion } from "../../lib/types";

const live: TranscriptVersion = {
  id: "live",
  meeting_id: "m1",
  label: "Live",
  source: "live",
  provider: null,
  model: null,
  language: null,
  created_at: "2026-11-10T11:00:00Z",
  status: "ready",
  is_active: true,
  line_count: 10,
  word_count: 100,
  edited_count: 0,
};

function editing(over: Partial<TranscriptEditing> = {}): TranscriptEditing {
  return {
    rowEditing: { showOriginal: false, onSave: vi.fn(), onHide: vi.fn(), onRestore: vi.fn(), onUnhide: vi.fn() },
    showOriginal: false,
    setShowOriginal: vi.fn(),
    status: null,
    counts: { edited: 0, removed: 0 },
    canUndo: false,
    undo: vi.fn(),
    restoreAll: vi.fn().mockResolvedValue(undefined),
    refreshStatus: vi.fn(),
    ...over,
  };
}

afterEach(() => cleanup());

describe("the strip above a saved transcript", () => {
  it("says how many lines are edited and removed, with the right plurals", () => {
    expect(editSummary({ edited: 1, removed: 0 })).toBe("1 line edited");
    expect(editSummary({ edited: 3, removed: 1 })).toBe("3 lines edited · 1 line removed");
    expect(editSummary({ edited: 0, removed: 2 })).toBe("2 lines removed");
  });

  it("is a labelled group of its own, the transcript editor, with Undo and Versions inside it", () => {
    render(<TranscriptEditBar editing={editing()} versions={[live]} onOpenVersions={() => {}} />);
    const bar = screen.getByRole("group", { name: "Transcript editor" });
    expect(bar).toHaveTextContent("Transcript editor");
    expect(bar.querySelector("svg")).not.toBeNull();
    expect(within(bar).getByRole("button", { name: /Undo/ })).toBeTruthy();
    expect(within(bar).getByRole("button", { name: /Versions/ })).toBeTruthy();
  });

  it("with nothing edited shows only the hint, Undo (off) and Versions", () => {
    render(<TranscriptEditBar editing={editing()} versions={[live]} onOpenVersions={() => {}} />);
    expect(screen.getByText(/original is always kept/)).toBeTruthy();
    expect(screen.queryByRole("switch", { name: "Show original" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Restore all edits" })).toBeNull();
    expect(screen.getByRole("button", { name: /Undo/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Versions/ })).toBeTruthy();
  });

  it("with edits offers Show original and Restore all edits", async () => {
    const e = editing({ counts: { edited: 2, removed: 1 } });
    render(<TranscriptEditBar editing={e} versions={[live]} onOpenVersions={() => {}} />);
    expect(screen.getByRole("status").textContent).toBe("2 lines edited · 1 line removed");
    await userEvent.click(screen.getByRole("switch", { name: "Show original" }));
    expect(e.setShowOriginal).toHaveBeenCalledWith(true);
  });

  it("Restore all edits asks first, saying what goes back; a no changes nothing", async () => {
    const e = editing({ counts: { edited: 2, removed: 1 } });
    render(<TranscriptEditBar editing={e} versions={[live]} onOpenVersions={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Restore all edits" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("2 lines edited · 1 line removed");
    expect(dialog.textContent).toContain("can't be undone");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(e.restoreAll).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Restore all edits" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Restore all edits" }));
    expect(e.restoreAll).toHaveBeenCalledTimes(1);
  });

  it("Undo is a button when there is something to undo", async () => {
    const e = editing({ canUndo: true, counts: { edited: 1, removed: 0 } });
    render(<TranscriptEditBar editing={e} versions={[live]} onOpenVersions={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(e.undo).toHaveBeenCalledTimes(1);
  });

  it("names the version in use, and how many there are", async () => {
    const onOpen = vi.fn();
    render(<TranscriptEditBar editing={editing()} versions={[live, { ...live, id: "b", is_active: false }]} onOpenVersions={onOpen} />);
    const button = screen.getByRole("button", { name: /Versions/ });
    expect(button.textContent).toContain("Live · 2");
    await userEvent.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("is not there for a meeting that cannot be edited and has no versions", () => {
    const { container } = render(<TranscriptEditBar editing={editing({ rowEditing: undefined })} versions={[]} onOpenVersions={() => {}} />);
    expect(container.textContent).toBe("");
  });
});

describe("the stale summary banner", () => {
  it("says the transcript was edited since the summary, and Regenerate runs it only when pressed", async () => {
    const onRegenerate = vi.fn();
    render(<StaleSummaryBanner onRegenerate={onRegenerate} />);
    expect(screen.getByRole("status").textContent).toContain("Transcript edited since this summary");
    expect(onRegenerate).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(onRegenerate).toHaveBeenCalledTimes(1);
  });

  it("cannot be pressed while a summary is being written", () => {
    render(<StaleSummaryBanner onRegenerate={() => {}} busy />);
    expect(screen.getByRole("button", { name: "Regenerate" })).toBeDisabled();
  });
});
