import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import indexCss from "../index.css?raw";
import { HOLD_CAP_MS, MeetingPill, STARTED_PILL_MS } from "./MeetingPill";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 1, 10, 0, 0));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("MeetingPill: Meeting started", () => {
  it("says what started, in which app, as a polite status", () => {
    render(<MeetingPill phase="started" appName="Zoom" onDone={() => {}} />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("Meeting started in Zoom");
    expect(screen.getByText("Meeting started")).toBeInTheDocument();
    expect(screen.getByText("· Zoom")).toBeInTheDocument();
  });

  it("offers Undo and Open", () => {
    const onUndo = vi.fn();
    const onOpen = vi.fn();
    render(<MeetingPill phase="started" appName="Zoom" onUndo={onUndo} onOpen={onOpen} onDone={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("goes away after about 4 seconds", () => {
    const onDone = vi.fn();
    render(<MeetingPill phase="started" appName="Zoom" onDone={onDone} />);
    act(() => vi.advanceTimersByTime(STARTED_PILL_MS - 200));
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(300));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(STARTED_PILL_MS).toBe(4000);
  });

  it("waits while the pointer is on it, then carries on with what was left", () => {
    const onDone = vi.fn();
    render(<MeetingPill phase="started" appName="Zoom" onDone={onDone} />);
    const pill = screen.getByRole("status");
    act(() => vi.advanceTimersByTime(2000));
    fireEvent.mouseEnter(pill);
    act(() => vi.advanceTimersByTime(10_000));
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.mouseLeave(pill);
    act(() => vi.advanceTimersByTime(1900));
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(300));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("waits while a button has the keyboard focus", () => {
    const onDone = vi.fn();
    render(<MeetingPill phase="started" appName="Zoom" onUndo={() => {}} onDone={onDone} />);
    fireEvent.focus(screen.getByRole("button", { name: "Undo" }));
    act(() => vi.advanceTimersByTime(10_000));
    expect(onDone).not.toHaveBeenCalled();
  });

  it("a pointer left on it holds it for a cap, not for ever", () => {
    const onDone = vi.fn();
    render(<MeetingPill phase="started" appName="Zoom" onUndo={() => {}} onDone={onDone} />);
    fireEvent.mouseEnter(screen.getByRole("status"));
    act(() => vi.advanceTimersByTime(HOLD_CAP_MS - 500));
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(500 + STARTED_PILL_MS + 300));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("offers Undo in the meeting's first minute and End after it, which keeps the meeting", () => {
    const onUndo = vi.fn();
    const onEndNow = vi.fn();
    render(<MeetingPill phase="started" appName="Zoom" onUndo={onUndo} onEndNow={onEndNow} onDone={() => {}} />);
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "End" })).toBeNull();
    cleanup();
    // The pill is opened on a meeting that has already run for 59 s: Undo goes at the 60 s mark.
    render(<MeetingPill phase="started" appName="Zoom" meetingAgeMs={59_000} onUndo={onUndo} onEndNow={onEndNow} onDone={() => {}} />);
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1_100));
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "End" }));
    expect(onEndNow).toHaveBeenCalledTimes(1);
    expect(onUndo).not.toHaveBeenCalled();
    cleanup();
    render(<MeetingPill phase="started" appName="Zoom" meetingAgeMs={61_000} onUndo={onUndo} onEndNow={onEndNow} onDone={() => {}} />);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("Escape closes it", () => {
    const onDone = vi.fn();
    render(<MeetingPill phase="started" appName="Zoom" onDone={onDone} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe("MeetingPill: Call ended", () => {
  it("counts down from the time the backend gave, with Keep going and End now", () => {
    const onKeepGoing = vi.fn();
    const onEndNow = vi.fn();
    render(<MeetingPill phase="ending" appName="Zoom" endsInMs={30_000} onKeepGoing={onKeepGoing} onEndNow={onEndNow} onDone={() => {}} />);
    expect(screen.getByText("Call ended")).toBeInTheDocument();
    expect(screen.getByText(/Ending in/)).toHaveTextContent("Ending in 30 s");
    act(() => vi.advanceTimersByTime(12_000));
    expect(screen.getByText(/Ending in/)).toHaveTextContent("Ending in 18 s");
    expect(screen.getByRole("status")).toHaveTextContent("The meeting ends in 18 seconds unless you keep going");

    fireEvent.click(screen.getByRole("button", { name: "Keep going" }));
    fireEvent.click(screen.getByRole("button", { name: "End now" }));
    expect(onKeepGoing).toHaveBeenCalledTimes(1);
    expect(onEndNow).toHaveBeenCalledTimes(1);
  });

  it("does not offer Undo or Open, and stays until answered", () => {
    const onDone = vi.fn();
    render(<MeetingPill phase="ending" appName="Zoom" endsInMs={30_000} onDone={onDone} />);
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open" })).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(29_000));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onDone).not.toHaveBeenCalled();
  });

  it("starts from what is left when it opens late", () => {
    render(<MeetingPill phase="ending" appName="Teams" endsInMs={9_500} onDone={() => {}} />);
    expect(screen.getByText(/Ending in/)).toHaveTextContent("Ending in 10 s");
    act(() => vi.advanceTimersByTime(9_600));
    expect(screen.getByText(/Ending in/)).toHaveTextContent("Ending in 0 s");
  });
});

describe("MeetingPill: Starting", () => {
  it("says it is starting and offers nothing yet", () => {
    render(<MeetingPill phase="starting" appName="Zoom" onDone={() => {}} />);
    expect(screen.getByRole("status")).toHaveTextContent("Starting NexQ for Zoom");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});

describe("the pill's motion", () => {
  const css = indexCss.replace(/\r\n/g, "\n");

  it("settles in with a decelerating curve that never overshoots", () => {
    expect(css).toMatch(/\.island-pill-in \{\s*animation: island-pill-in 420ms cubic-bezier\(0\.22, 1, 0\.36, 1\) both;/);
    // Ends at rest on its final size: nothing past 1 on the last frame (no overshoot keyframe).
    const keyframes = css.match(/@keyframes island-pill-in \{[^}]*\}[^}]*\}/)![0];
    expect(keyframes.match(/\d+% \{/g)).toEqual(["0% {", "100% {"]);
  });

  it("fades, without moving, for people who ask for reduced motion", () => {
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.island-pill-in \{ animation: island-pill-fade 160ms linear both; \}/,
    );
    const fade = css.match(/@keyframes island-pill-fade \{[^}]*\}[^}]*\}/)![0];
    expect(fade).not.toMatch(/transform/);
  });

  it("the pill carries the entering animation and no focus-taking markup", () => {
    render(<MeetingPill phase="started" appName="Zoom" onDone={() => {}} />);
    const pill = screen.getByRole("status");
    expect(pill).toHaveClass("island-pill-in");
    expect(pill).not.toHaveAttribute("tabindex");
  });
});
