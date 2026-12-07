import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ToastContainer } from "./Toast";
import { useToastStore } from "../stores/toastStore";

afterEach(() => {
  useToastStore.setState({ toasts: [] });
});

describe("a toast with a button", () => {
  it("shows a second link and runs only the one that was pressed, once", () => {
    vi.useFakeTimers();
    const first = vi.fn();
    const second = vi.fn();
    render(<ToastContainer />);
    act(() => {
      useToastStore.getState().addToast("Learned Lucia (new).", "success", { label: "View People", onClick: first, secondary: { label: "Undo", onClick: second } });
    });
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "View People" }));
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("runs the action and closes the toast", () => {
    vi.useFakeTimers();
    const onClick = vi.fn();
    render(<ToastContainer />);
    act(() => {
      useToastStore.getState().setStickyToast("k", "Needs setup", "warning", { label: "Open STT settings", onClick });
    });
    fireEvent.click(screen.getByRole("button", { name: "Open STT settings" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.queryByText("Needs setup")).toBeNull();
    vi.useRealTimers();
  });

  it("runs the action once, however often the button is pressed while the toast leaves", () => {
    vi.useFakeTimers();
    const onClick = vi.fn();
    render(<ToastContainer />);
    act(() => {
      useToastStore.getState().setStickyToast("k", "Summary couldn't be written", "warning", { label: "Try again", onClick });
    });
    const button = screen.getByRole("button", { name: "Try again" });
    fireEvent.click(button);
    fireEvent.click(button);
    act(() => {
      vi.advanceTimersByTime(100); // still playing its exit animation
    });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("does not run the action of a toast that was replaced and is leaving", () => {
    vi.useFakeTimers();
    const first = vi.fn();
    const second = vi.fn();
    render(<ToastContainer />);
    act(() => {
      useToastStore.getState().setStickyToast("k", "Failed once", "warning", { label: "Try again", onClick: first });
    });
    act(() => {
      useToastStore.getState().setStickyToast("k", "Failed twice", "warning", { label: "Try again", onClick: second });
    });
    const buttons = screen.getAllByRole("button", { name: "Try again" });
    for (const b of buttons) fireEvent.click(b);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
