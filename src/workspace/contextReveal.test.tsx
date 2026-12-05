import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

import { ContextMeter } from "./ContextMeter";
import { resetContextBudgetForTests } from "./useContextReport";
import { resetWorkspaceChatForTests } from "../stores/workspaceChatStore";
import { requestContextCard, useWorkspaceStore } from "../stores/workspaceStore";
import { useMemoryStore } from "../memory/memoryStore";
import { detailOf, mockBackend, seedWorkspaces, ws } from "./testUtils";

const ACME = ws({ id: "acme", name: "Acme", is_default: false, meeting_count: 2 });

let scrollIntoView: ReturnType<typeof vi.fn>;

function calm(reduce: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q.includes("reduce"), media: q, addEventListener: () => {}, removeEventListener: () => {} }));
}

beforeEach(() => {
  localStorage.clear();
  resetWorkspaceChatForTests();
  resetContextBudgetForTests();
  useMemoryStore.setState({ byWorkspace: {}, loadError: {}, suggest: {} });
  seedWorkspaces([ACME], "acme");
  useWorkspaceStore.setState({ details: { acme: detailOf(ACME, [], "") }, contextCardRequest: 0 });
  mockBackend({ list_workspace_chats: [], preview_workspace_context: null, get_context_budget: { depth: "balanced", budget: 60_000, window: 200_000 }, list_memory: [], list_talking_points: [] });
  scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView as never;
  calm(false);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-context-card]")!;

describe("the strip points to the context card", () => {
  it("scrolls the card into view, focuses it and highlights it for a moment", async () => {
    const { container } = render(<ContextMeter workspaceId="acme" />);
    expect(card(container)).not.toHaveAttribute("data-highlighted");
    act(() => requestContextCard());
    await waitFor(() => expect(card(container)).toHaveAttribute("data-highlighted", "true"));
    expect(card(container).className).toContain("ui-context-flash");
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest", behavior: "smooth" });
    expect(card(container)).toHaveFocus();
    // briefly: the highlight goes away again
    await waitFor(() => expect(card(container)).not.toHaveAttribute("data-highlighted"), { timeout: 3000 });
  });

  it("shows a card that mounts right after the request (the sheet opens first)", async () => {
    act(() => requestContextCard());
    const { container } = render(<ContextMeter workspaceId="acme" />);
    await waitFor(() => expect(card(container)).toHaveAttribute("data-highlighted", "true"));
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("ignores an old request: a card that mounts much later was not asked for", () => {
    useWorkspaceStore.setState({ contextCardRequest: Date.now() - 60_000 });
    const { container } = render(<ContextMeter workspaceId="acme" />);
    expect(card(container)).not.toHaveAttribute("data-highlighted");
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("scrolls without animation when the system asks for reduced motion", async () => {
    calm(true);
    const { container } = render(<ContextMeter workspaceId="acme" />);
    act(() => requestContextCard());
    await waitFor(() => expect(card(container)).toHaveAttribute("data-highlighted", "true"));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest", behavior: "auto" });
  });

  it("answers every click, not only the first", async () => {
    const { container } = render(<ContextMeter workspaceId="acme" />);
    act(() => requestContextCard());
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    act(() => requestContextCard());
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(2));
    expect(card(container)).toHaveAttribute("data-highlighted", "true");
  });
});
