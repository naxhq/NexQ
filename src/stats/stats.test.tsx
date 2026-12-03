import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

import { StatsView } from "./StatsView";
import { StatsLine } from "./StatsLine";
import { dayText, formatHours, isStatsLine, periodLabel, sharePercent, statsLineText } from "./format";
import { heatLevel } from "./charts";
import { useMeetingStore } from "../stores/meetingStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { mockBackend, seedWorkspaces, ws } from "../workspace/testUtils";
import type { StatsReport } from "../lib/types";

const last = <T,>(list: T[]): T | undefined => list[list.length - 1];
const ACME = ws({ id: "acme", name: "Acme", is_default: false });

const monday = (n: number) => {
  const d = new Date(2026, 8, 14 + n * 7); // 2026-09-14 plus n weeks
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function report(over: Partial<StatsReport> = {}): StatsReport {
  return {
    scope: "acme",
    period: "month",
    period_start: "2026-12-01",
    today: "2026-12-02",
    meetings: 14,
    seconds: 40320,
    weeks: Array.from({ length: 12 }, (_, i) => ({ week_start: monday(i), seconds: i === 11 ? 18000 : 3600 * (i % 4), meetings: i % 3 })),
    heatmap_from: "2025-12-01",
    days: [
      { date: "2026-12-01", seconds: 7200, meetings: 2 },
      { date: "2026-11-30", seconds: 1800, meetings: 1 },
    ],
    talk: { you_words: 3800, them_words: 6200, other_words: 0 },
    pace: [
      { week_start: "2026-11-16", wpm: 138, words: 900 },
      { week_start: "2026-11-23", wpm: 146, words: 1200 },
      { week_start: "2026-11-30", wpm: 151, words: 800 },
    ],
    pace_wpm: 145,
    follow: { done: 7, open: 3 },
    recordings: { count: 41, bytes: 2.3 * 1024 ** 3 },
    them_pace: [],
    them_pace_wpm: null,
    talk_weeks: [],
    turns: { you_turns: 0, them_turns: 0, you_avg_seconds: null, them_avg_seconds: null, longest_you: null },
    when: [],
    length: { avg_seconds: null, median_seconds: null, longest_seconds: null, longest_meeting_id: null, buckets: { under_15: 0, from_15_to_30: 0, from_30_to_60: 0, over_60: 0 } },
    kinds: { online: 0, in_person: 0, imported: 0 },
    ...over,
  };
}

beforeEach(() => {
  localStorage.clear();
  seedWorkspaces([ws(), ACME], "acme");
  useMeetingStore.setState({ activeMeeting: null });
});
afterEach(() => cleanup());

describe("stats text", () => {
  it("says hours the short way", () => {
    expect(formatHours(0)).toBe("0 h");
    expect(formatHours(40)).toBe("1 min");
    expect(formatHours(42 * 60)).toBe("42 min");
    expect(formatHours(40320)).toBe("11.2 h");
    expect(formatHours(7200)).toBe("2 h");
  });

  it("builds the quiet line", () => {
    expect(statsLineText({ meetings: 14, seconds: 40320, open_items: 9, any: true })).toBe("This month: 14 meetings · 11.2 h · 9 open action items");
    expect(statsLineText({ meetings: 1, seconds: 1800, open_items: 1, any: true })).toBe("This month: 1 meeting · 30 min · 1 open action item");
    expect(statsLineText({ meetings: 3, seconds: 7200, open_items: 0, any: true })).toBe("This month: 3 meetings · 2 h");
    expect(statsLineText({ meetings: 0, seconds: 0, open_items: 0, any: true })).toBe("This month: no meetings yet");
  });

  it("names periods, days and shares", () => {
    expect(periodLabel("month", "2026-12-01")).toMatch(/December 2026/);
    expect(periodLabel("quarter", "2026-10-01")).toBe("Q4 2026");
    expect(periodLabel("year", "2026-01-01")).toBe("2026");
    expect(dayText("2026-12-01", 0, 0)).toMatch(/Dec 1, 2026: no meetings/);
    expect(dayText("2026-12-01", 2, 4200)).toMatch(/2 meetings, 1.2 h/);
    expect(sharePercent(38, 62)).toBe(38);
    expect(sharePercent(0, 0)).toBeNull();
    expect(isStatsLine([])).toBe(false);
    expect(isStatsLine({ meetings: 1, seconds: 2, open_items: 0, any: true })).toBe(true);
  });

  it("puts a day in one of five steps by share of the busiest", () => {
    expect([0, 1, 30, 60, 90, 100].map((s) => heatLevel(s, 100))).toEqual([0, 1, 2, 3, 4, 4]);
    expect(heatLevel(50, 0)).toBe(0);
  });
});

describe("the quiet line on the home", () => {
  it("shows this month and opens the Stats view", async () => {
    mockBackend({ get_stats_line: { meetings: 14, seconds: 40320, open_items: 9, any: true } });
    render(<StatsLine workspaceId="acme" />);
    const button = await screen.findByRole("button", { name: /This month: 14 meetings · 11\.2 h · 9 open action items/ });
    await userEvent.click(button);
    expect(useWorkspaceStore.getState().view).toBe("stats");
  });

  it("asks for the open workspace", async () => {
    const backend = mockBackend({ get_stats_line: { meetings: 1, seconds: 60, open_items: 0, any: true } });
    render(<StatsLine workspaceId="acme" />);
    await screen.findByRole("button");
    expect(backend.called("get_stats_line")[0].args).toEqual({ scope: "acme" });
  });

  it("is not there for a workspace with no meetings, or when it cannot be read", async () => {
    mockBackend({ get_stats_line: { meetings: 0, seconds: 0, open_items: 0, any: false } });
    const { container } = render(<StatsLine workspaceId="acme" />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    cleanup();
    mockBackend({ get_stats_line: () => { throw new Error("no database"); } });
    const second = render(<StatsLine workspaceId="acme" />);
    await new Promise((r) => setTimeout(r, 20));
    expect(second.container).toBeEmptyDOMElement();
    cleanup();
    mockBackend({}); // unknown commands answer []
    const third = render(<StatsLine workspaceId="acme" />);
    await new Promise((r) => setTimeout(r, 20));
    expect(third.container).toBeEmptyDOMElement();
  });
});

describe("the Stats view", () => {
  const backend = (over: Partial<StatsReport> = {}) =>
    mockBackend({ get_meeting_stats: (a: Record<string, unknown>) => report({ scope: String(a.scope), period: a.period as StatsReport["period"], ...over }) });

  it("shows hours first, then when, who talked, pace, follow-through and storage", async () => {
    backend();
    render(<StatsView workspace={ACME} />);
    expect(await screen.findByTestId("stats-hours")).toHaveTextContent("11.2 h");
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["When", "Who talked", "Your pace", "Follow-through", "Recordings on disk"]);
    expect(screen.getByText(/in 14 meetings, December 2026/)).toBeInTheDocument();
    expect(screen.getByText(/2\.3 GB in 41 recordings/)).toBeInTheDocument();
    expect(screen.getByText("You 38%")).toBeInTheDocument();
    expect(screen.getByText("Them 62%")).toBeInTheDocument();
    expect(screen.getByText("7 done")).toBeInTheDocument();
    expect(screen.getByText("3 open")).toBeInTheDocument();
    expect(screen.getByText("words per minute")).toBeInTheDocument();
  });

  it("starts on this workspace and this month, and switches scope and period", async () => {
    const b = backend();
    const user = userEvent.setup();
    render(<StatsView workspace={ACME} />);
    await screen.findByTestId("stats-hours");
    expect(b.called("get_meeting_stats")[0].args).toEqual({ scope: "acme", period: "month" });

    await user.click(screen.getByRole("radio", { name: "Quarter" }));
    await waitFor(() => expect(last(b.called("get_meeting_stats"))?.args).toEqual({ scope: "acme", period: "quarter" }));
    await user.click(screen.getByRole("radio", { name: "Year" }));
    await waitFor(() => expect(last(b.called("get_meeting_stats"))?.args).toEqual({ scope: "acme", period: "year" }));
    await user.click(screen.getByRole("radio", { name: "All workspaces" }));
    await waitFor(() => expect(last(b.called("get_meeting_stats"))?.args).toEqual({ scope: "all", period: "year" }));
    expect(screen.getByRole("radio", { name: "All workspaces" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: /This workspace: Acme/ }));
    await waitFor(() => expect(last(b.called("get_meeting_stats"))?.args).toEqual({ scope: "acme", period: "year" }));
  });

  it("gives every chart a text alternative", async () => {
    backend();
    render(<StatsView workspace={ACME} />);
    await screen.findByTestId("stats-hours");
    expect(screen.getByRole("img", { name: /Hours in meetings per week over the last 12 weeks: .* in all\. The busiest week began/ })).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: /Meeting time per day over the last year: 3 meetings on 2 days/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Share of words: You 38 percent, Them 62 percent." })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Your speaking pace over time: from about 138 words per minute .* to about 151/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Action items: 7 of 10 done, 3 still open." })).toBeInTheDocument();
    // and a table for the ones with a series
    expect(screen.getByRole("table", { name: "Hours in meetings, by week" })).toBeInTheDocument();
    const pace = screen.getByRole("table", { name: "Your speaking pace, by week" });
    expect(within(pace).getAllByRole("row")).toHaveLength(1 + 3);
  });

  it("makes the heatmap a keyboard grid: one tab stop, arrows move, the day is spoken and shown", async () => {
    backend();
    const user = userEvent.setup();
    render(<StatsView workspace={ACME} />);
    await screen.findByTestId("stats-hours");
    const cells = screen.getAllByRole("gridcell");
    // 52 full weeks of 7 days, and this week's Monday to Wednesday
    expect(cells).toHaveLength(52 * 7 + 3);
    expect(cells.filter((c) => c.getAttribute("tabindex") === "0")).toHaveLength(1);
    // the cells are in row order (all Mondays, then all Tuesdays...): find a day by what it says
    const today = cells.find((c) => /Dec 2, 2026/.test(c.getAttribute("aria-label") ?? ""))!;
    expect(today).toHaveAttribute("tabindex", "0");
    expect(today).toHaveAttribute("aria-label", expect.stringMatching(/Dec 2, 2026: no meetings/));

    act(() => today.focus());
    expect(today).toHaveFocus();
    expect(screen.getByTestId("heatmap-tip")).toHaveTextContent(/Dec 2, 2026: no meetings/);

    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toHaveAttribute("aria-label", expect.stringMatching(/Dec 1, 2026: 2 meetings, 2 h/));
    expect(document.activeElement).toHaveAttribute("data-level", "4");
    expect(screen.getByTestId("heatmap-tip")).toHaveTextContent(/2 meetings, 2 h/);
    expect(document.activeElement).toHaveAttribute("tabindex", "0");
    expect(today).toHaveAttribute("tabindex", "-1");

    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toHaveAttribute("aria-label", expect.stringMatching(/Nov 30, 2026: 1 meeting, 30 min/));
    await user.keyboard("{ArrowUp}"); // the top row is the edge
    expect(document.activeElement).toHaveAttribute("aria-label", expect.stringMatching(/Nov 30, 2026/));
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toHaveAttribute("aria-label", expect.stringMatching(/Nov 23, 2026/));
    await user.keyboard("{ArrowDown}{ArrowRight}");
    expect(document.activeElement).toHaveAttribute("aria-label", expect.stringMatching(/Dec 1, 2026/));
    await user.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}"); // the edge again
    expect(document.activeElement).toHaveAttribute("aria-label", expect.stringMatching(/Dec 1, 2026|Dec 2, 2026/));
    await user.keyboard("{Home}");
    expect(document.activeElement).toHaveAttribute("aria-label", expect.stringMatching(/Dec 2, 2025/));
    await user.keyboard("{End}");
    expect(document.activeElement).toHaveAttribute("aria-label", expect.stringMatching(/Dec 1, 2026/));
  });

  it("shows the tip on hover too, and takes it away", async () => {
    backend();
    const user = userEvent.setup();
    render(<StatsView workspace={ACME} />);
    await screen.findByTestId("stats-hours");
    const cells = screen.getAllByRole("gridcell");
    const busy = cells.find((c) => /Dec 1, 2026/.test(c.getAttribute("aria-label") ?? ""))!;
    await user.hover(busy);
    expect(screen.getByTestId("heatmap-tip")).toHaveTextContent(/Dec 1, 2026: 2 meetings/);
    await user.unhover(busy);
    expect(screen.queryByTestId("heatmap-tip")).toBeNull();
  });

  it("uses the speaker palette and theme tokens, not fixed colors", async () => {
    backend();
    const { container } = render(<StatsView workspace={ACME} />);
    await screen.findByTestId("stats-hours");
    const fills = [...container.querySelectorAll("svg rect, svg path, svg circle")].map((n) => n.getAttribute("fill") ?? n.getAttribute("stroke") ?? "");
    expect(fills.some((f) => f.includes("--speaker-user"))).toBe(true);
    expect(fills.some((f) => f.includes("--speaker-interviewer"))).toBe(true);
    expect(fills.every((f) => f === "" || f === "none" || f.startsWith("hsl(var(--"))).toBe(true);
    expect(container.querySelector("title")).toBeNull(); // no native tooltips
  });

  it("says what is missing instead of drawing nothing", async () => {
    backend({ meetings: 0, seconds: 0, talk: { you_words: 0, them_words: 0, other_words: 0 }, pace: [], pace_wpm: null, follow: { done: 0, open: 0 }, recordings: { count: 0, bytes: 0 }, days: [], weeks: report().weeks.map((w) => ({ ...w, seconds: 0, meetings: 0 })) });
    render(<StatsView workspace={ACME} />);
    expect(await screen.findByText(/No meetings in this period/)).toBeInTheDocument();
    expect(screen.getByTestId("stats-hours")).toHaveTextContent("0 h");
    expect(screen.queryByText("Who talked")).toBeNull();
    expect(screen.getByText("No recordings kept.")).toBeInTheDocument();
  });

  it("explains a missing pace and missing action items inside a busy period", async () => {
    backend({ pace: [], pace_wpm: null, follow: { done: 0, open: 0 }, talk: { you_words: 0, them_words: 0, other_words: 0 } });
    render(<StatsView workspace={ACME} />);
    expect(await screen.findByText(/Not enough of your speech in this period yet/)).toBeInTheDocument();
    expect(screen.getByText("No action items in this period.")).toBeInTheDocument();
    expect(screen.getByText("No transcript to measure in this period.")).toBeInTheDocument();
  });

  it("links the storage line to the retention settings", async () => {
    backend();
    const open = vi.fn();
    useMeetingStore.setState({ openSettings: open } as never);
    const user = userEvent.setup();
    render(<StatsView workspace={ACME} />);
    await user.click(await screen.findByRole("button", { name: "Change how long recordings are kept" }));
    expect(open).toHaveBeenCalledWith("general");
  });

  it("goes back to the home and shows an error plainly", async () => {
    mockBackend({ get_meeting_stats: () => { throw new Error("The meetings file is busy"); } });
    const user = userEvent.setup();
    useWorkspaceStore.setState({ view: "stats" });
    render(<StatsView workspace={ACME} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("The meetings file is busy");
    await user.click(screen.getByRole("button", { name: /Back to Acme/ }));
    expect(useWorkspaceStore.getState().view).toBe("home");
  });
});
