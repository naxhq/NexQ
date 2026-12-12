import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ScreenPicker } from "./ScreenPicker";

const HINT = "Drag to select an area · Enter for the whole screen · Esc to cancel";

function setup(overrides: Partial<React.ComponentProps<typeof ScreenPicker>> = {}) {
  const props = {
    hint: HINT,
    onSelect: vi.fn().mockResolvedValue(true),
    onWhole: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
  const view = render(<ScreenPicker {...props} />);
  return { ...props, ...view, area: screen.getByTestId("screen-picker") };
}

function drag(area: HTMLElement, from: [number, number], to: [number, number], button = 0) {
  fireEvent.mouseDown(area, { clientX: from[0], clientY: from[1], button });
  fireEvent.mouseMove(window, { clientX: to[0], clientY: to[1] });
  fireEvent.mouseUp(window, { clientX: to[0], clientY: to[1], button });
}

beforeEach(() => {
  Object.defineProperty(window, "innerWidth", { value: 1000, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: 600, configurable: true });
  Object.defineProperty(window, "devicePixelRatio", { value: 1.25, configurable: true });
});

describe("ScreenPicker", () => {
  it("shows the hint line it was given", () => {
    setup();
    expect(screen.getByRole("status")).toHaveTextContent(HINT);
  });

  it("sends the dragged rectangle with the page size when the mouse is released", async () => {
    const { area, onSelect } = setup();
    act(() => drag(area, [100, 50], [300, 250]));
    await waitFor(() => expect(onSelect).toHaveBeenCalledTimes(1));
    expect(onSelect).toHaveBeenCalledWith({ x: 100, y: 50, width: 200, height: 200, viewportWidth: 1000, viewportHeight: 600 });
  });

  it("takes a drag made backwards, and keeps it inside the screen", async () => {
    const { area, onSelect } = setup();
    act(() => drag(area, [300, 250], [-50, 20]));
    await waitFor(() => expect(onSelect).toHaveBeenCalled());
    expect(onSelect).toHaveBeenCalledWith({ x: 0, y: 20, width: 300, height: 230, viewportWidth: 1000, viewportHeight: 600 });
  });

  it("shows the size in screen pixels while dragging", () => {
    const { area } = setup();
    fireEvent.mouseDown(area, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.mouseMove(window, { clientX: 300, clientY: 260 });
    // 200 x 160 CSS pixels at 125%.
    expect(screen.getByTestId("size-label")).toHaveTextContent("250 × 200");
    expect(screen.getByTestId("selection")).toBeInTheDocument();
  });

  it("ignores a drag under 8 x 8 and stays open", () => {
    const { area, onSelect, onCancel, onWhole } = setup();
    act(() => drag(area, [100, 100], [105, 106]));
    expect(onSelect).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    expect(onWhole).not.toHaveBeenCalled();
    expect(screen.queryByTestId("selection")).not.toBeInTheDocument();
    // A real drag still works afterwards.
    act(() => drag(area, [100, 100], [200, 200]));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("takes the whole screen on Enter", () => {
    const { onWhole, onSelect } = setup();
    fireEvent.keyDown(window, { key: "Enter" });
    expect(onWhole).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("cancels on Escape", () => {
    const { onCancel, onSelect, onWhole } = setup();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onWhole).not.toHaveBeenCalled();
  });

  it("cancels on a right click and shows no browser menu", () => {
    const { area, onCancel } = setup();
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    area.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("does not start a drag with the right button", () => {
    const { area, onSelect } = setup();
    act(() => drag(area, [100, 100], [300, 300], 2));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.queryByTestId("selection")).not.toBeInTheDocument();
  });

  it("goes back to picking when the backend refuses the area", async () => {
    const onSelect = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { area } = setup({ onSelect });
    act(() => drag(area, [100, 100], [300, 300]));
    await waitFor(() => expect(screen.queryByTestId("selection")).not.toBeInTheDocument());
    act(() => drag(area, [100, 100], [300, 300]));
    await waitFor(() => expect(onSelect).toHaveBeenCalledTimes(2));
  });

  it("takes only one answer: a second drag after the first is ignored", async () => {
    const { area, onSelect } = setup();
    act(() => drag(area, [100, 100], [300, 300]));
    await waitFor(() => expect(onSelect).toHaveBeenCalledTimes(1));
    act(() => drag(area, [10, 10], [500, 500]));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
