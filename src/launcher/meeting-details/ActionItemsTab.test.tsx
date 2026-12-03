import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActionItem, Meeting } from "../../lib/types";
import type { ActionItemsExtractionState } from "../../hooks/useActionItemsExtraction";

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));

import { ActionItemsTab } from "./ActionItemsTab";

const items: ActionItem[] = [
  { id: "a1", text: "Email the client", timestamp_ms: 0, completed: false },
  { id: "a2", text: "Book the room", timestamp_ms: 1000, completed: true },
];

const meeting = (action_items: ActionItem[]) =>
  ({
    id: "m1",
    title: "Weekly",
    start_time: new Date(0).toISOString(),
    transcript: [{ id: "t1", text: "hello", speaker: "You", timestamp_ms: 0 }],
    action_items,
    speakers: [],
  }) as unknown as Meeting;

const extraction = (): ActionItemsExtractionState => ({
  isExtracting: false,
  error: null,
  extract: vi.fn(async () => {}),
  cancel: vi.fn(),
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ActionItemsTab re-extract", () => {
  it("asks in the app's dialog, never the browser's, before replacing items", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm");
    const ex = extraction();
    render(<ActionItemsTab meeting={meeting(items)} extraction={ex} onItemsUpdated={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /Re-extract/i }));

    expect(confirm).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("This will replace 2 existing action items.");
    expect(ex.extract).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Replace" }));
    expect(ex.extract).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("keeps the items and does not extract when the dialog is cancelled", async () => {
    const user = userEvent.setup();
    const ex = extraction();
    render(<ActionItemsTab meeting={meeting(items)} extraction={ex} onItemsUpdated={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /Re-extract/i }));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(ex.extract).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText("Email the client")).toBeInTheDocument();
  });
});
