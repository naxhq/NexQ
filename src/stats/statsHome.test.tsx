import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));
vi.mock("../workspace/chat/ChatPane", () => ({ ChatPane: () => <div data-testid="chat" /> }));

import { WorkspaceHome } from "../workspace/WorkspaceHome";
import { WorkspaceActionsProvider } from "../workspace/WorkspaceActions";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { useMeetingStore } from "../stores/meetingStore";
import { detailOf, meeting, mockBackend, seedWorkspaces, ws } from "../workspace/testUtils";

const GENERAL = ws({ id: "general", name: "General", is_default: true });
const ACME = ws({ id: "acme", name: "Acme account", sort: 1, meeting_count: 1 });

const report = {
  scope: "acme", period: "month", period_start: "2026-12-01", today: "2026-12-02", meetings: 2, seconds: 5400,
  weeks: Array.from({ length: 12 }, (_, i) => ({ week_start: `2026-09-${String(14 + i).padStart(2, "0")}`, seconds: 0, meetings: 0 })),
  heatmap_from: "2025-12-01", days: [], talk: { you_words: 10, them_words: 10, other_words: 0 }, pace: [], pace_wpm: null,
  follow: { done: 0, open: 0 }, recordings: { count: 0, bytes: 0 },
};

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
  seedWorkspaces([GENERAL, ACME], "acme");
  useMeetingStore.setState({ activeMeeting: null, recentMeetings: [] });
});
afterEach(() => cleanup());

describe("stats on the home", () => {
  const mount = (line: unknown) => {
    mockBackend({
      list_workspaces: [GENERAL, ACME],
      list_workspace_meetings: { meetings: [meeting({ id: "m1", title: "Kickoff", workspace_id: "acme" })], total: 1 },
      get_workspace: detailOf(ACME, []),
      get_stats_line: line,
      get_meeting_stats: report,
    });
    render(
      <WorkspaceActionsProvider>
        <WorkspaceHome starting={false} onStart={() => {}} onOpenMeeting={() => {}} />
      </WorkspaceActionsProvider>,
    );
  };

  it("shows this month under the wave and opens the Stats view, then comes back", async () => {
    mount({ meetings: 2, seconds: 5400, open_items: 4, any: true });
    const open = await screen.findByRole("button", { name: /This month: 2 meetings · 1\.5 h · 4 open action items/ });
    await userEvent.click(open);
    expect(await screen.findByRole("heading", { level: 1, name: "Stats" })).toBeInTheDocument();
    expect(await screen.findByTestId("stats-hours")).toHaveTextContent("1.5 h");
    await userEvent.click(screen.getByRole("button", { name: /Back to Acme account/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Acme account" })).toBeInTheDocument();
    expect(useWorkspaceStore.getState().view).toBe("home");
  });

  it("leaves the header alone when the line cannot be read", async () => {
    mount([]);
    await screen.findByRole("heading", { level: 1, name: "Acme account" });
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole("button", { name: /This month/ })).toBeNull();
  });
});
