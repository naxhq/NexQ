import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));
vi.mock("../workspace/chat/ChatPane", () => ({ ChatPane: () => <div data-testid="chat" /> }));

import { WorkspaceHome } from "../workspace/WorkspaceHome";
import { WorkspaceActionsProvider } from "../workspace/WorkspaceActions";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useConfigStore } from "../stores/configStore";
import { detailOf, meeting, mockBackend, seedWorkspaces, ws } from "../workspace/testUtils";

// The home and the Stats view load on first use and ask the (mocked) backend for the line; findBy polls,
// so a long ceiling costs nothing when it is quick and keeps a loaded machine from failing the wait.
const LOAD = { timeout: 10_000 };

const GENERAL = ws({ id: "general", name: "General", is_default: true });
const ACME = ws({ id: "acme", name: "Acme account", sort: 1, meeting_count: 1 });

const report = {
  scope: "acme", period: "month", period_start: "2026-12-01", today: "2026-12-02", meetings: 2, seconds: 5400,
  weeks: Array.from({ length: 12 }, (_, i) => ({ week_start: `2026-09-${String(14 + i).padStart(2, "0")}`, seconds: 0, meetings: 0 })),
  heatmap_from: "2025-12-01", days: [], talk: { you_words: 10, them_words: 10, other_words: 0 }, pace: [], pace_wpm: null,
  follow: { done: 0, open: 0 }, recordings: { count: 0, bytes: 0 },
  them_pace: [], them_pace_wpm: null, talk_weeks: [],
  turns: { you_turns: 0, them_turns: 0, you_avg_seconds: null, them_avg_seconds: null, longest_you: null },
  when: [], length: { avg_seconds: null, median_seconds: null, longest_seconds: null, longest_meeting_id: null, buckets: { under_15: 0, from_15_to_30: 0, from_30_to_60: 0, over_60: 0 } },
  kinds: { online: 0, in_person: 0, imported: 0 },
};

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
  seedWorkspaces([GENERAL, ACME], "acme");
  useMeetingStore.setState({ activeMeeting: null, recentMeetings: [] });
  useConfigStore.setState({ statsScope: "all", statsPeriod: "month" });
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
    mount({ meetings: 2, seconds: 5400, open_items: 4, any: true, weeks: report.weeks });
    const open = await screen.findByRole("button", { name: /This month: 2 meetings · 1\.5 h · 4 open action items/ }, LOAD);
    await userEvent.click(open);
    expect(await screen.findByRole("heading", { level: 1, name: "Stats" }, LOAD)).toBeInTheDocument();
    expect(await screen.findByTestId("stats-hours", {}, LOAD)).toHaveTextContent("1.5 h");
    await userEvent.click(screen.getByRole("button", { name: /Back to Acme account/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Acme account" }, LOAD)).toBeInTheDocument();
    expect(useWorkspaceStore.getState().view).toBe("home");
  });

  it("leaves the header alone when the line cannot be read", async () => {
    mount([]);
    await screen.findByRole("heading", { level: 1, name: "Acme account" }, LOAD);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole("button", { name: /This month/ })).toBeNull();
  });

  it("puts Stats in the rail, opens it from there and marks it as the current page", async () => {
    mount({ meetings: 2, seconds: 5400, open_items: 4, any: true, weeks: report.weeks });
    const row = await screen.findByRole("button", { name: "Stats" }, LOAD);
    expect(row).not.toHaveAttribute("aria-current");
    await userEvent.click(row);
    expect(await screen.findByRole("heading", { level: 1, name: "Stats" }, LOAD)).toBeInTheDocument();
    expect(useWorkspaceStore.getState().view).toBe("stats");
    expect(screen.getByRole("button", { name: "Stats" })).toHaveAttribute("aria-current", "page");
  });

  it("opens the Stats view from the rail with the scope and period the person left", async () => {
    useConfigStore.setState({ statsScope: "all", statsPeriod: "year" });
    mount({ meetings: 2, seconds: 5400, open_items: 4, any: true, weeks: report.weeks });
    await userEvent.click(await screen.findByRole("button", { name: "Stats" }, LOAD));
    expect(await screen.findByRole("radio", { name: "All workspaces" }, LOAD)).toBeChecked();
    expect(screen.getByRole("radio", { name: "Year" })).toBeChecked();
  });

  it("has a tooltip on the rail row that says what Stats holds", async () => {
    mount({ meetings: 2, seconds: 5400, open_items: 4, any: true, weeks: report.weeks });
    const row = await screen.findByRole("button", { name: "Stats" }, LOAD);
    expect(row.closest("[data-has-tooltip]")).not.toBeNull();
    act(() => row.focus());
    expect(await screen.findByRole("tooltip", {}, LOAD)).toHaveTextContent(/pace for You and Them, when you meet/);
  });

  it("shows one tooltip with the full name and the help when the rail cuts the name, also on keyboard focus", async () => {
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(100);
    try {
      mount({ meetings: 2, seconds: 5400, open_items: 4, any: true, weeks: report.weeks });
      const row = await screen.findByRole("button", { name: "Stats" }, LOAD);
      act(() => row.focus());
      const tips = await screen.findAllByRole("tooltip", {}, LOAD);
      expect(tips).toHaveLength(1);
      expect(tips[0]).toHaveTextContent(/^Stats/);
      expect(tips[0]).toHaveTextContent(/pace for You and Them, when you meet/);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("keeps an icon with the name and the same tooltip when the rail is collapsed", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 700 });
    mount({ meetings: 2, seconds: 5400, open_items: 4, any: true, weeks: report.weeks });
    const icon = await screen.findByRole("button", { name: "Stats" }, LOAD);
    expect(icon.querySelector("svg")).not.toBeNull();
    expect(icon).not.toHaveTextContent("Stats"); // only the icon; the name is in aria-label and the tooltip
    act(() => icon.focus());
    expect(await screen.findByRole("tooltip", {}, LOAD)).toHaveTextContent(/pace for You and Them/);
    await userEvent.click(icon);
    expect(useWorkspaceStore.getState().view).toBe("stats");
  });

  it("shows the stats entry once in the header, as one button with its own help", async () => {
    mount({ meetings: 2, seconds: 5400, open_items: 4, any: true, weeks: report.weeks });
    await screen.findByRole("button", { name: /This month/ }, LOAD);
    const card = screen.getAllByRole("button", { name: /This month/ });
    expect(card).toHaveLength(1);
    expect(card[0].closest("[data-has-tooltip]")).not.toBeNull();
  });
  it("says the meetings once in the header: the count, the hours of this month and the Stats link on one line, not a card of its own", async () => {
    mount({ meetings: 2, seconds: 5400, open_items: 4, any: true, weeks: report.weeks });
    const header = within(await screen.findByRole("banner", {}, LOAD));
    expect(await header.findByText("1.5 h this month", {}, LOAD)).toBeInTheDocument();
    expect(header.getAllByText(/^\d+ meetings?$/)).toHaveLength(1);
    expect(header.getAllByRole("button", { name: /^This month/ })).toHaveLength(1);
  });

  it("keeps Stats apart from the workspaces in the rail: below a rule, not in the list", async () => {
    mount({ meetings: 2, seconds: 5400, open_items: 4, any: true, weeks: report.weeks });
    const row = await screen.findByRole("button", { name: "Stats" }, LOAD);
    const nav = row.closest("nav") as HTMLElement;
    expect(within(nav).getByRole("list")).not.toContainElement(row);
    expect(row.parentElement?.className).toMatch(/border-t/);
  });
});
