import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

import { WorkspaceActionsProvider } from "../workspace/WorkspaceActions";
import { WorkspaceHome } from "../workspace/WorkspaceHome";
import { ContextMenuHost } from "../ui/ContextMenu";
import { closeContextMenu } from "../ui/contextMenuStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useToastStore } from "../stores/toastStore";
import { useMemoryStore } from "./memoryStore";
import { detailOf, meeting, mockBackend, seedWorkspaces, ws } from "../workspace/testUtils";

const GENERAL = ws({ id: "general", name: "General", is_default: true });
const ACME = ws({ id: "acme", name: "Acme account", sort: 1, meeting_count: 2 });

function backend(meetings: ReturnType<typeof meeting>[], extra: Record<string, unknown> = {}) {
  return mockBackend({
    list_workspaces: [GENERAL, ACME],
    list_workspace_meetings: { meetings, total: meetings.length },
    get_workspace: () => detailOf(ACME, [], ""),
    list_memory: [],
    ...extra,
  });
}

function mount() {
  render(
    <WorkspaceActionsProvider>
      <WorkspaceHome starting={false} onStart={vi.fn()} onOpenMeeting={vi.fn()} />
      <ContextMenuHost />
    </WorkspaceActionsProvider>,
  );
}

async function openMenuOf(title: RegExp) {
  const row = await screen.findByRole("button", { name: title });
  act(() => {
    fireEvent(row, createEvent.contextMenu(row, { bubbles: true, cancelable: true, clientX: 30, clientY: 40 }));
  });
  return screen.getByRole("menu");
}

const toasts = () => useToastStore.getState().toasts.map((t) => t.message);

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
  seedWorkspaces([GENERAL, ACME], "acme");
  useMeetingStore.setState({ activeMeeting: null, recentMeetings: [] });
  useMemoryStore.setState({ byWorkspace: {}, loadError: {}, suggest: {} });
  useToastStore.setState({ toasts: [] });
});
afterEach(() => {
  act(() => closeContextMenu());
  cleanup();
});

describe("Suggest memory from the meeting list's right-click menu", () => {
  it("runs the same suggestion job on a past meeting, says it started, and tells how many are waiting", async () => {
    const b = backend([meeting({ id: "m1", title: "Budget talk", workspace_id: "acme" })], {
      suggest_memory: [{ id: "s1", workspace_id: "acme", kind: "fact", title: "t", text: "x", source_meeting: "m1", source_ms: 1, status: "suggested", created_at: 1, updated_at: 1 }],
    });
    mount();
    const menu = await openMenuOf(/Meeting: Budget talk/);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Suggest memory" }));
    await waitFor(() => expect(b.called("suggest_memory")).toHaveLength(1));
    expect(b.called("suggest_memory")[0].args).toMatchObject({ workspaceId: "acme", meetingId: "m1" });
    expect(b.called("suggest_memory")[0].args).not.toHaveProperty("confirmPrivate");
    await waitFor(() => expect(toasts()).toContain("1 suggestion waiting in this workspace's memory"));
    expect(toasts()).toContain("Reading the meeting for things worth remembering");
    // the Memory page reloads what is waiting there
    expect(b.called("list_memory").length).toBeGreaterThan(0);
  });

  it("says when there was nothing new, and why when it failed", async () => {
    const b = backend([meeting({ id: "m1", title: "Budget talk", workspace_id: "acme" })], { suggest_memory: [] });
    mount();
    fireEvent.click(within(await openMenuOf(/Meeting: Budget talk/)).getByRole("menuitem", { name: "Suggest memory" }));
    await waitFor(() => expect(toasts()).toContain("Nothing new to remember was found in this meeting"));
    expect(b.called("suggest_memory")).toHaveLength(1);
    cleanup();
    useToastStore.setState({ toasts: [] });
    useMemoryStore.setState({ suggest: {} });
    backend([meeting({ id: "m1", title: "Budget talk", workspace_id: "acme" })], {
      suggest_memory: () => {
        throw "No AI provider is selected.";
      },
    });
    mount();
    fireEvent.click(within(await openMenuOf(/Meeting: Budget talk/)).getByRole("menuitem", { name: "Suggest memory" }));
    await waitFor(() => expect(toasts()).toContain("Couldn't get suggestions: No AI provider is selected."));
  });

  it("for a meeting kept out of AI asks first, naming the AI, and sends nothing on a no", async () => {
    const b = backend([meeting({ id: "m1", title: "Private talk", workspace_id: "acme", ai_private: true })], { suggest_memory: [] });
    mount();
    fireEvent.click(within(await openMenuOf(/Meeting: Private talk/)).getByRole("menuitem", { name: "Suggest memory" }));
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent("Send this private meeting to AI?");
    expect(b.called("suggest_memory")).toHaveLength(0);
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(b.called("suggest_memory")).toHaveLength(0);
  });

  it("for a meeting kept out of AI sends the person's yes with the request", async () => {
    const b = backend([meeting({ id: "m1", title: "Private talk", workspace_id: "acme", ai_private: true })], { suggest_memory: [] });
    mount();
    fireEvent.click(within(await openMenuOf(/Meeting: Private talk/)).getByRole("menuitem", { name: "Suggest memory" }));
    const ask = await screen.findByRole("alertdialog");
    fireEvent.click(within(ask).getByRole("button", { name: "Send this once" }));
    await waitFor(() => expect(b.called("suggest_memory")[0]?.args).toMatchObject({ workspaceId: "acme", meetingId: "m1", confirmPrivate: true }));
  });

  it("is turned off, with the reason on hover, while another suggestion runs in the workspace", async () => {
    const b = backend([meeting({ id: "m1", title: "Budget talk", workspace_id: "acme" })], { suggest_memory: [] });
    useMemoryStore.setState({ suggest: { acme: { status: "running", meetingId: "other" } } });
    mount();
    const item = within(await openMenuOf(/Meeting: Budget talk/)).getByRole("menuitem", { name: "Suggest memory" });
    expect(item).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(item);
    expect(b.called("suggest_memory")).toHaveLength(0);
  });
});
