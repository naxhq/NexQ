import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ToastContainer } from "./Toast";
import { useToastStore } from "../stores/toastStore";

afterEach(() => {
  useToastStore.setState({ toasts: [] });
});

describe("a toast with a button", () => {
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
});
