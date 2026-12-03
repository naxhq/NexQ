import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

const drag = vi.hoisted(() => ({ handlers: [] as Array<(e: { payload: Record<string, unknown> }) => void> }));
vi.mock("@tauri-apps/api/webview", () => ({
  getCurrentWebview: () => ({
    onDragDropEvent: async (h: (e: { payload: Record<string, unknown> }) => void) => {
      drag.handlers.push(h);
      return () => {
        drag.handlers = drag.handlers.filter((x) => x !== h);
      };
    },
  }),
}));
const toasts = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock("../../stores/toastStore", () => toasts);

import { useImportDialog } from "./importDialogStore";
import { MediaDropLayer } from "./MediaDropLayer";

const send = (payload: Record<string, unknown>) => act(() => drag.handlers.forEach((h) => h({ payload })));
const pos = { x: 1, y: 1 };

beforeEach(() => {
  drag.handlers = [];
  toasts.showToast.mockReset();
  useImportDialog.setState({ open: false, path: null });
});
afterEach(() => cleanup());

describe("dropping a recording on the window", () => {
  it("shows the full-window overlay while audio is dragged over, and removes it on leave", async () => {
    render(<MediaDropLayer />);
    await waitFor(() => expect(drag.handlers.length).toBe(1));
    expect(screen.queryByText("Drop to add a meeting")).toBeNull();
    send({ type: "enter", paths: ["C:\\a\\call.m4a"], position: pos });
    expect(screen.getByText("Drop to add a meeting")).toBeInTheDocument();
    send({ type: "over", position: pos });
    expect(screen.getByText("Drop to add a meeting")).toBeInTheDocument();
    send({ type: "leave" });
    expect(screen.queryByText("Drop to add a meeting")).toBeNull();
  });

  it("a video file counts too", async () => {
    render(<MediaDropLayer />);
    await waitFor(() => expect(drag.handlers.length).toBe(1));
    send({ type: "enter", paths: ["C:\\a\\screen.mp4"], position: pos });
    expect(screen.getByText("Drop to add a meeting")).toBeInTheDocument();
  });

  it("documents get no overlay from this layer and open nothing", async () => {
    render(<MediaDropLayer />);
    await waitFor(() => expect(drag.handlers.length).toBe(1));
    send({ type: "enter", paths: ["C:\\a\\plan.pdf", "C:\\a\\notes.md"], position: pos });
    expect(screen.queryByText("Drop to add a meeting")).toBeNull();
    send({ type: "drop", paths: ["C:\\a\\plan.pdf", "C:\\a\\notes.md"], position: pos });
    expect(useImportDialog.getState().open).toBe(false);
    expect(toasts.showToast).not.toHaveBeenCalled();
  });

  it("dropping a recording opens the dialog on that file and hides the overlay", async () => {
    render(<MediaDropLayer />);
    await waitFor(() => expect(drag.handlers.length).toBe(1));
    send({ type: "enter", paths: ["C:\\a\\call.m4a"], position: pos });
    send({ type: "drop", paths: ["C:\\a\\call.m4a"], position: pos });
    expect(useImportDialog.getState()).toMatchObject({ open: true, path: "C:\\a\\call.m4a" });
    expect(screen.queryByText("Drop to add a meeting")).toBeNull();
  });

  it("a mixed drop sends the recording here and leaves the document for the library", async () => {
    render(<MediaDropLayer />);
    await waitFor(() => expect(drag.handlers.length).toBe(1));
    send({ type: "enter", paths: ["C:\\a\\plan.pdf", "C:\\a\\call.mp3"], position: pos });
    expect(screen.getByText("Drop to add a meeting")).toBeInTheDocument();
    send({ type: "drop", paths: ["C:\\a\\plan.pdf", "C:\\a\\call.mp3"], position: pos });
    expect(useImportDialog.getState().path).toBe("C:\\a\\call.mp3");
  });

  it("several recordings: the first opens and the person is told to add the rest after it", async () => {
    render(<MediaDropLayer />);
    await waitFor(() => expect(drag.handlers.length).toBe(1));
    send({ type: "drop", paths: ["C:\\a\\one.mp3", "C:\\a\\two.mp3"], position: pos });
    expect(useImportDialog.getState().path).toBe("C:\\a\\one.mp3");
    expect(toasts.showToast).toHaveBeenCalledWith(expect.stringContaining("One recording at a time"), "info");
  });

  it("does nothing when turned off", async () => {
    render(<MediaDropLayer enabled={false} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(drag.handlers.length).toBe(0);
  });
});
