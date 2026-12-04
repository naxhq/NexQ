import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Segmented, SettingRow, TruncatedText } from "./index";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** jsdom has no layout: say how wide the text is and how wide its box is. */
function layout(scrollWidth: number, clientWidth: number) {
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(scrollWidth);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(clientWidth);
}

describe("TruncatedText", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  });

  it("is a truncating box that keeps the width the caller gives it", () => {
    render(<TruncatedText text="A long meeting title" className="min-w-0" />);
    const el = screen.getByText("A long meeting title");
    expect(el.className).toContain("truncate");
    expect(el.className).toContain("min-w-0");
  });

  it("keeps the app's own size class next to a text colour (the classes are not merged)", () => {
    render(<TruncatedText text="Model" className="text-meta text-muted-foreground" />);
    const el = screen.getByText("Model");
    expect(el.className).toContain("text-meta");
    expect(el.className).toContain("text-muted-foreground");
  });

  it("draws the element it is told to and keeps the props it is given", () => {
    render(<TruncatedText as="h2" text="Title" aria-label="Meeting" data-x="1" />);
    const h2 = screen.getByRole("heading", { level: 2 });
    expect(h2).toHaveAttribute("data-x", "1");
    expect(h2).toHaveAttribute("aria-label", "Meeting");
  });

  it("clamps to the lines it is given", () => {
    render(<TruncatedText text="Two lines" lines={2} />);
    expect(screen.getByText("Two lines").className).toContain("line-clamp-2");
  });

  it("has no hover tip when the text fits", () => {
    layout(100, 100);
    render(<TruncatedText text="Fits" />);
    fireEvent.mouseEnter(screen.getByText("Fits"));
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("shows the full text in a hover tip when the text is cut", () => {
    layout(300, 100);
    render(<TruncatedText text="A much longer title than the box can hold" />);
    fireEvent.mouseEnter(screen.getByText("A much longer title than the box can hold"));
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole("tooltip")).toHaveTextContent("A much longer title than the box can hold");
  });
});

describe("TruncatedText with styled content and help", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  });

  it("draws its children and still says the plain text in the tip when cut", () => {
    layout(300, 100);
    render(
      <TruncatedText text="Next: Weekly sync at 10:00">
        <span>Next: </span>
        <b>Weekly sync</b>
      </TruncatedText>,
    );
    const el = screen.getByText("Weekly sync").parentElement as HTMLElement;
    fireEvent.mouseEnter(el);
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Next: Weekly sync at 10:00");
  });

  it("shows its own help even when the text fits, and adds the full text when it is cut", () => {
    layout(100, 100);
    const { unmount } = render(<TruncatedText text="Short" tip="Click to use this model" />);
    fireEvent.mouseEnter(screen.getByText("Short"));
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Click to use this model");
    expect(screen.getByRole("tooltip")).not.toHaveTextContent("Short");
    unmount();
    layout(300, 100);
    render(<TruncatedText text="A very long model name" tip="Click to use this model" />);
    fireEvent.mouseEnter(screen.getByText("A very long model name"));
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole("tooltip")).toHaveTextContent("A very long model nameClick to use this model");
  });

  it("hands the drawn element to innerRef", () => {
    layout(100, 100);
    const ref = { current: null as HTMLElement | null };
    render(<TruncatedText as="button" text="Rename" innerRef={ref} />);
    expect(ref.current).toBe(screen.getByRole("button", { name: "Rename" }));
  });

  it("tells the caller whether the text is cut", () => {
    layout(300, 100);
    const seen = vi.fn();
    render(<TruncatedText text="A much longer title than the box can hold" onCutChange={seen} />);
    expect(seen).toHaveBeenLastCalledWith(true);
    cleanup();
    vi.restoreAllMocks();
    layout(100, 100);
    const fits = vi.fn();
    render(<TruncatedText text="Fits" onCutChange={fits} />);
    expect(fits).toHaveBeenLastCalledWith(false);
  });

  it("draws no tip of its own when it is bare (the caller's tip says the text)", () => {
    layout(300, 100);
    const seen = vi.fn();
    render(<TruncatedText bare text="A much longer title than the box can hold" onCutChange={seen} />);
    fireEvent.mouseEnter(screen.getByText("A much longer title than the box can hold"));
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(screen.getByText("A much longer title than the box can hold").className).toContain("truncate");
    expect(seen).toHaveBeenLastCalledWith(true);
  });
});

describe("Layouts that must not run out of their box", () => {
  it("Segmented wraps its options instead of overflowing", () => {
    render(
      <Segmented
        label="Mode"
        value="a"
        onChange={() => {}}
        options={[
          { value: "a", label: "First option" },
          { value: "b", label: "Second option" },
        ]}
      />,
    );
    const group = screen.getByRole("radiogroup");
    expect(group.className).toContain("flex-wrap");
    expect(group.className).toContain("max-w-full");
    expect(group.className).not.toContain("shrink-0");
  });

  it("an inline SettingRow lets the control drop under the text", () => {
    const { container } = render(
      <SettingRow label="Theme" help={{ body: "Pick one." }}>
        <button type="button">Control</button>
      </SettingRow>,
    );
    expect(container.innerHTML).toContain("flex-wrap");
    expect(container.innerHTML).toContain("min-w-[12rem]");
  });
});
