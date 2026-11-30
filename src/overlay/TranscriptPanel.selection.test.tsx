import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TranscriptPanel } from "./TranscriptPanel";
import { useTranscriptStore } from "../stores/transcriptStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useToastStore } from "../stores/toastStore";
import * as autoAnswer from "../lib/autoAnswer";
import indexCss from "../index.css?raw";
import type { Meeting, TranscriptSegment } from "../lib/types";

vi.mock("../hooks/useAudioLevel", () => ({ useAudioLevel: () => ({ micLevel: 0, systemLevel: 0 }) }));
vi.mock("./NoTranscriptBanner", () => ({ NoTranscriptBanner: () => null }));
vi.mock("./SpeakerNamingBanner", () => ({ SpeakerNamingBanner: () => null }));

const segment = (id: string, text: string, timestamp_ms: number): TranscriptSegment => ({
  id, text, speaker: "Them", speaker_id: "them", timestamp_ms, is_final: true, confidence: 1,
});
const ids = () => useTranscriptStore.getState().selectedSegmentIds;
const click = (text: string, mods = {}) => fireEvent.click(screen.getByText(text), mods);
const circle = (n = 0) => screen.getAllByRole("checkbox", { name: /^Select line by/ })[n];
const bubble = (text: string) => screen.getByText(text).closest("[data-segment-ids]")!;

let run: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  run = vi.spyOn(autoAnswer, "runYourAction").mockResolvedValue();
  useTranscriptStore.getState().clearSegments();
  useTranscriptStore.setState({ autoScroll: false, searchQuery: "", segments: [
    segment("a", "First question?", 1000),
    segment("b", "Second question?", 10000),
    segment("c", "Third question?", 20000),
  ] });
  useToastStore.setState({ toasts: [] });
  useMeetingStore.setState({ activeMeeting: { id: "m" } as Meeting, isRecording: false });
});
afterEach(() => {
  cleanup();
  run.mockRestore();
});

describe("a plain click leaves the text alone", () => {
  it("does not pick on a click, a drag or a highlighted word", () => {
    render(<TranscriptPanel />);
    click("First question?");
    expect(ids()).toEqual([]);
    const selection = vi.spyOn(window, "getSelection").mockReturnValue({ toString: () => "First", removeAllRanges: () => {} } as unknown as Selection);
    click("First question?");
    expect(ids()).toEqual([]);
    selection.mockRestore();
    // a plain press is not stopped: the browser keeps selecting text
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 });
    fireEvent(screen.getByText("First question?"), down);
    expect(down.defaultPrevented).toBe(false);
  });

  it("shows no bar and no reserved row while nothing is picked", () => {
    const { container } = render(<TranscriptPanel />);
    expect(screen.queryByRole("group", { name: "Selected transcript lines" })).toBeNull();
    expect(container.querySelector("[data-scroll-container]")!.className).toContain("pb-8");
  });
});

describe("the select circle", () => {
  it("is a keyboard-focusable checkbox per final line, named by speaker and time", () => {
    render(<TranscriptPanel />);
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    const first = circle(0);
    expect(first.tagName).toBe("BUTTON");
    expect(first.getAttribute("aria-checked")).toBe("false");
    expect(first.getAttribute("aria-label")).toMatch(/^Select line by .+ at \d+:\d{2}$/);
    expect(first.tabIndex).toBeGreaterThanOrEqual(0);
  });

  it("toggles its line, and the line says so", () => {
    render(<TranscriptPanel />);
    fireEvent.click(circle(0));
    expect(ids()).toEqual(["a"]);
    expect(circle(0).getAttribute("aria-checked")).toBe("true");
    expect(bubble("First question?").getAttribute("data-selected")).toBe("true");
    fireEvent.click(circle(1));
    expect(ids()).toEqual(["a", "b"]);
    fireEvent.click(circle(0));
    expect(ids()).toEqual(["b"]);
  });

  it("does not take focus on a mouse press, so the Assist key still reaches the meeting", () => {
    render(<TranscriptPanel />);
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 });
    fireEvent(circle(0), down);
    expect(down.defaultPrevented).toBe(true);
  });

  it("is not offered on a line still being transcribed", () => {
    useTranscriptStore.setState({ segments: [
      segment("a", "Done.", 1000),
      { ...segment("b", "Still talking", 9000), is_final: false },
    ] });
    render(<TranscriptPanel />);
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  });

  it("shows on every line once something is picked", () => {
    render(<TranscriptPanel />);
    const faint = (n: number) => circle(n).firstElementChild!.className;
    expect(faint(1)).toContain("opacity-0");
    fireEvent.click(circle(0));
    expect(faint(1)).toContain("opacity-70");
  });
});

describe("Ctrl/Cmd-click and Shift-click on a bubble", () => {
  it("toggles with Ctrl or Cmd, and picks a range with Shift", () => {
    render(<TranscriptPanel />);
    click("First question?", { ctrlKey: true });
    click("Third question?", { ctrlKey: true });
    expect(ids()).toEqual(["a", "c"]);
    click("First question?", { metaKey: true });
    expect(ids()).toEqual(["c"]);
    fireEvent.click(circle(0));
    click("Third question?", { shiftKey: true });
    expect(ids()).toEqual(["a", "b", "c"]);
    click("Second question?", { shiftKey: true });
    expect(ids()).toEqual(["a", "b"]);
  });

  it("Ctrl+Shift adds a range to what is picked", () => {
    render(<TranscriptPanel />);
    fireEvent.click(circle(0));
    click("Third question?", { ctrlKey: true, shiftKey: true });
    expect(ids()).toEqual(["a", "b", "c"]);
  });

  it("stops the browser extending a text range on a Shift or Ctrl press", () => {
    render(<TranscriptPanel />);
    for (const mods of [{ shiftKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, ...mods });
      fireEvent(screen.getByText("Third question?"), down);
      expect(down.defaultPrevented).toBe(true);
    }
  });

  it("leaves nested controls alone", () => {
    render(<TranscriptPanel />);
    fireEvent.click(screen.getAllByRole("button", { name: /Bookmark this line/ })[0], { ctrlKey: true });
    expect(ids()).toEqual([]);
  });
});

describe("a double-click asks about one line at once", () => {
  it("picks that line alone and runs Assist on it", () => {
    render(<TranscriptPanel />);
    fireEvent.click(circle(2));
    fireEvent.doubleClick(screen.getByText("Second question?"));
    expect(run).toHaveBeenCalledWith("Assist", undefined, undefined, { segmentIds: ["b"], count: 1 });
    // the request took the lines over
    expect(ids()).toEqual([]);
  });

  it("is left to Ctrl/Shift toggling and to the controls inside the line", () => {
    render(<TranscriptPanel />);
    fireEvent.doubleClick(screen.getByText("Second question?"), { ctrlKey: true });
    fireEvent.doubleClick(screen.getAllByRole("button", { name: /Bookmark this line/ })[1]);
    expect(run).not.toHaveBeenCalled();
  });

  it("puts the lines back when the request cannot start", async () => {
    run.mockRejectedValueOnce("Generation already in progress");
    render(<TranscriptPanel />);
    fireEvent.doubleClick(screen.getByText("Second question?"));
    await act(async () => {});
    expect(ids()).toEqual(["b"]);
    expect(useToastStore.getState().toasts.some((t) => t.message === "Generation already in progress")).toBe(true);
  });
});

describe("merged bubbles and arriving speech", () => {
  it("picks all lines of a merged bubble and does not absorb new speech into it", () => {
    useTranscriptStore.setState({ segments: [segment("a", "First", 1000), segment("b", "Second", 2000)] });
    render(<TranscriptPanel />);
    click("First Second", { ctrlKey: true });
    expect(ids()).toEqual(["a", "b"]);
    act(() => useTranscriptStore.getState().appendSegment(segment("c", "Later", 2500)));
    expect(ids()).toEqual(["a", "b"]);
    expect(bubble("Later").getAttribute("data-selected")).toBe("false");
    expect(bubble("First Second").getAttribute("data-selected")).toBe("true");
  });

  it("keeps the selection while new lines arrive and drops a line that is removed", () => {
    render(<TranscriptPanel />);
    fireEvent.click(circle(0));
    fireEvent.click(circle(1));
    act(() => useTranscriptStore.getState().appendSegment(segment("d", "Fourth question?", 40000)));
    expect(ids()).toEqual(["a", "b"]);
    act(() => useTranscriptStore.setState((s) => ({ segments: s.segments.filter((x) => x.id !== "a") })));
    expect(ids()).toEqual(["b"]);
    expect(screen.getByRole("status").textContent).toBe("1 selected line");
    act(() => useTranscriptStore.getState().clearSegments());
    expect(ids()).toEqual([]);
  });

  it("clears when the meeting changes and when the transcript goes away", () => {
    const { unmount } = render(<TranscriptPanel />);
    fireEvent.click(circle(0));
    act(() => useMeetingStore.setState({ activeMeeting: { id: "next" } as Meeting }));
    expect(ids()).toEqual([]);
    fireEvent.click(circle(0));
    unmount();
    expect(ids()).toEqual([]);
  });
});

describe("the limits", () => {
  const many = (n: number, text = "line") =>
    Array.from({ length: n }, (_, i) => segment(`s${i}`, `${text} ${i}`, i * 10_000));

  it("refuses a 41st line with a message, and keeps the 40", () => {
    useTranscriptStore.setState({ segments: many(41) });
    render(<TranscriptPanel />);
    click("line 0", { ctrlKey: true });
    click("line 39", { shiftKey: true });
    expect(ids()).toHaveLength(40);
    click("line 40", { ctrlKey: true });
    expect(ids()).toHaveLength(40);
    expect(useToastStore.getState().toasts.some((t) => /up to 40 transcript lines/i.test(t.message))).toBe(true);
    // taking one out makes room again
    fireEvent.click(circle(0));
    click("line 40", { ctrlKey: true });
    expect(ids()).toHaveLength(40);
    expect(ids()).toContain("s40");
  });

  it("refuses text beyond what a request carries", () => {
    const long = "w".repeat(5000);
    useTranscriptStore.setState({ segments: [segment("a", long, 1000), segment("b", long + "!", 10000)] });
    render(<TranscriptPanel />);
    fireEvent.click(circle(0));
    fireEvent.click(circle(1));
    expect(ids()).toEqual(["a"]);
    expect(useToastStore.getState().toasts.some((t) => /more text than one request/i.test(t.message))).toBe(true);
  });
});

describe("the action bar", () => {
  const bar = () => screen.getByRole("group", { name: "Selected transcript lines" });

  it("appears with the count once lines are picked, and goes with Clear", () => {
    render(<TranscriptPanel />);
    fireEvent.click(circle(0));
    fireEvent.click(circle(2));
    expect(within(bar()).getByText("2 selected")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("2 selected lines");
    fireEvent.click(within(bar()).getByRole("button", { name: "Clear selection" }));
    expect(ids()).toEqual([]);
    expect(screen.queryByRole("group", { name: "Selected transcript lines" })).toBeNull();
  });

  it("sits at the bottom of the transcript, inside it, and leaves room under the last line", () => {
    const { container } = render(<TranscriptPanel />);
    fireEvent.click(circle(0));
    const scroll = container.querySelector("[data-scroll-container]")!;
    expect(bar().parentElement!.parentElement).toBe(scroll.parentElement);
    expect(scroll.className).toContain("pb-20");
  });

  it("Assist, Say and F/U ask about the picked lines by id", () => {
    render(<TranscriptPanel />);
    fireEvent.click(circle(0));
    fireEvent.click(circle(1));
    fireEvent.click(within(bar()).getByRole("button", { name: /^Assist/ }));
    expect(run).toHaveBeenLastCalledWith("Assist", undefined, undefined, { segmentIds: ["a", "b"], count: 2 });
    expect(ids()).toEqual([]);
    fireEvent.click(circle(2));
    fireEvent.click(within(bar()).getByRole("button", { name: /^Say/ }));
    expect(run).toHaveBeenLastCalledWith("WhatToSay", undefined, undefined, { segmentIds: ["c"], count: 1 });
    fireEvent.click(circle(2));
    fireEvent.click(within(bar()).getByRole("button", { name: /^F\/U/ }));
    expect(run).toHaveBeenLastCalledWith("FollowUp", undefined, undefined, { segmentIds: ["c"], count: 1 });
  });

  it("Ask sends what you typed, together with the lines, and Escape closes the box first", () => {
    render(<TranscriptPanel />);
    fireEvent.click(circle(1));
    fireEvent.click(within(bar()).getByRole("button", { name: /question about the selected lines/ }));
    const input = screen.getByRole("textbox", { name: "Ask about the selected lines" });
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: "  Is that realistic?  " } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Ask about the selected lines" })).toBeNull();
    expect(ids()).toEqual(["b"]);
    fireEvent.click(within(bar()).getByRole("button", { name: /question about the selected lines/ }));
    const again = screen.getByRole("textbox", { name: "Ask about the selected lines" });
    fireEvent.change(again, { target: { value: "Is that realistic?" } });
    fireEvent.keyDown(again, { key: "Enter" });
    expect(run).toHaveBeenCalledWith("AskQuestion", "Is that realistic?", undefined, { segmentIds: ["b"], count: 1 });
    expect(ids()).toEqual([]);
  });

  it("the Ask key opens the bar's box, not a second one", () => {
    render(<TranscriptPanel />);
    fireEvent.click(circle(0));
    act(() => { window.dispatchEvent(new Event("nexq:toggle-ask-input")); });
    expect(screen.getByRole("textbox", { name: "Ask about the selected lines" })).toBeTruthy();
  });

  it("names the actions with their keys, like the assistant's buttons", () => {
    render(<TranscriptPanel />);
    fireEvent.click(circle(0));
    expect(within(bar()).getByRole("button", { name: /^Assist \(.+\), about the selected lines$/ })).toBeTruthy();
  });
});

describe("motion", () => {
  it("the bar and the reveal pulse stand still for reduced motion", () => {
    const css = indexCss.replace(/\r\n/g, "\n");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.selection-bar-enter \{ animation: none; \}/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.transcript-line-flash \{ animation: none;/);
  });
});
