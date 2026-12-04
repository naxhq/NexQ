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
