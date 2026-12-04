import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

import "../i18n";
import { StatsView } from "./StatsView";
import { StatsInline } from "./StatsInline";
import { dayText, formatHours, formatSpan, isStatsLine, periodLabel, sharePercent, statsCardText, weekdayName } from "./format";
import { heatLevel } from "./charts";
import { paceHeadline, paceRows } from "./PaceChart";
import { gridOf } from "./WhenGrid";
import { weekShares } from "./TalkWeeks";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { mockBackend, seedWorkspaces, ws } from "../workspace/testUtils";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import { expectNoAxeViolations } from "../test/axe";
import type { StatsLine, StatsReport } from "../lib/types";

const t = i18n.getFixedT("en", "stats");
const last = <T,>(list: T[]): T | undefined => list[list.length - 1];
const ACME = ws({ id: "acme", name: "Acme", is_default: false });

const monday = (n: number) => {
  const d = new Date(2026, 8, 14 + n * 7); // 2026-09-14 plus n weeks
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const WEEKS = Array.from({ length: 12 }, (_, i) => ({ week_start: monday(i), seconds: i === 11 ? 18000 : 3600 * (i % 4), meetings: i % 3 }));

function report(over: Partial<StatsReport> = {}): StatsReport {
  return {
    scope: "acme",
    period: "month",
    period_start: "2026-12-01",
    today: "2026-12-02",
    meetings: 14,
    seconds: 40320,
    weeks: WEEKS,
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
    them_pace: [
      { week_start: "2026-11-16", wpm: 120, words: 1500 },
      { week_start: "2026-11-23", wpm: 126, words: 1700 },
      { week_start: "2026-11-30", wpm: 130, words: 1100 },
    ],
    them_pace_wpm: 128,
    talk_weeks: WEEKS.map((w, i) => ({ week_start: w.week_start, you_words: i < 4 ? 0 : 100 + i * 10, them_words: i < 4 ? 0 : 200 })),
    turns: { you_turns: 120, them_turns: 110, you_avg_seconds: 14.2, them_avg_seconds: 22, longest_you: { meeting_id: "m-long", seconds: 130 } },
    when: [
      { weekday: 1, hour: 10, meetings: 3, seconds: 10800 },
      { weekday: 1, hour: 5, meetings: 1, seconds: 1800 },
      { weekday: 3, hour: 22, meetings: 1, seconds: 900 },
      { weekday: 2, hour: 14, meetings: 2, seconds: 5400 },
    ],
    length: { avg_seconds: 2880, median_seconds: 1800, longest_seconds: 5400, longest_meeting_id: "m-big", buckets: { under_15: 2, from_15_to_30: 4, from_30_to_60: 6, over_60: 2 } },
    kinds: { online: 11, in_person: 2, imported: 1 },
    ...over,
  };
}

const line = (over: Partial<StatsLine> = {}): StatsLine => ({ meetings: 14, seconds: 40320, open_items: 9, any: true, weeks: WEEKS, ...over });

beforeEach(() => {
  localStorage.clear();
  seedWorkspaces([ws(), ACME], "acme");
  useMeetingStore.setState({ activeMeeting: null });
  useConfigStore.setState({ statsScope: "acme", statsPeriod: "month" });
});
afterEach(() => cleanup());

describe("stats text", () => {
  it("says hours the short way", () => {
    expect(formatHours(0, t)).toBe("0 h");
    expect(formatHours(40, t)).toBe("1 min");
    expect(formatHours(42 * 60, t)).toBe("42 min");
    expect(formatHours(40320, t)).toBe("11.2 h");
    expect(formatHours(7200, t)).toBe("2 h");
  });

  it("says a stretch of speaking in two units at most", () => {
    expect(formatSpan(14, t)).toBe("14 s");
    expect(formatSpan(60, t)).toBe("1 min");
    expect(formatSpan(130, t)).toBe("2 min 10 s");
    expect(formatSpan(3600, t)).toBe("1 h");
    expect(formatSpan(3900, t)).toBe("1 h 5 min");
    expect(formatSpan(7170, t)).toBe("2 h");
  });

  it("builds the card's sentence", () => {
    expect(statsCardText(line(), t)).toBe("This month: 14 meetings · 11.2 h · 9 open action items");
    expect(statsCardText(line({ meetings: 1, seconds: 1800, open_items: 1 }), t)).toBe("This month: 1 meeting · 30 min · 1 open action item");
    expect(statsCardText(line({ meetings: 3, seconds: 7200, open_items: 0 }), t)).toBe("This month: 3 meetings · 2 h");
    expect(statsCardText(line({ meetings: 0, seconds: 0, open_items: 0 }), t)).toBe("This month: no meetings yet");
  });

  it("names periods, days, weekdays and shares", () => {
    expect(periodLabel("month", "2026-12-01", t)).toMatch(/December 2026/);
    expect(periodLabel("quarter", "2026-10-01", t)).toBe("Q4 2026");
    expect(periodLabel("year", "2026-01-01", t)).toBe("2026");
    expect(dayText("2026-12-01", 0, 0, t)).toMatch(/Dec 1, 2026: no meetings/);
    expect(dayText("2026-12-01", 2, 4200, t)).toMatch(/2 meetings, 1.2 h/);
    expect(weekdayName(0)).toBe("Mon");
    expect(weekdayName(6, "long")).toBe("Sunday");
    expect(sharePercent(38, 62)).toBe(38);
    expect(sharePercent(0, 0)).toBeNull();
    expect(isStatsLine([])).toBe(false);
    expect(isStatsLine({ meetings: 1, seconds: 2, open_items: 0, any: true })).toBe(true);
  });

  it("puts a day in one of five steps by share of the busiest", () => {
    expect([0, 1, 30, 60, 90, 100].map((s) => heatLevel(s, 100))).toEqual([0, 1, 2, 3, 4, 4]);
    expect(heatLevel(50, 0)).toBe(0);
  });

  it("puts the pace of both sides on the weeks either has, and says it in one headline", () => {
    expect(paceHeadline(142, 128, t)).toBe("You 142 · Them 128 words per minute");
    expect(paceHeadline(142, null, t)).toBe("You 142 words per minute");
    expect(paceHeadline(null, 128, t)).toBe("Them 128 words per minute");
    expect(paceHeadline(null, null, t)).toBeNull();
    const rows = paceRows([{ week_start: "2026-11-23", wpm: 140, words: 90 }], [{ week_start: "2026-11-16", wpm: 120, words: 90 }, { week_start: "2026-11-23", wpm: 125, words: 90 }]);
    expect(rows).toEqual([
      { week: "2026-11-16", them: 120 },
      { week: "2026-11-23", you: 140, them: 125 },
    ]);
  });

  it("folds hours into the weekday by hour grid, with Early before 7:00 and Late from 21:00", () => {
    const grid = gridOf([
      { weekday: 0, hour: 3, meetings: 1, seconds: 60 },
      { weekday: 0, hour: 6, meetings: 2, seconds: 120 },
      { weekday: 0, hour: 7, meetings: 1, seconds: 60 },
      { weekday: 0, hour: 20, meetings: 1, seconds: 60 },
      { weekday: 0, hour: 21, meetings: 1, seconds: 60 },
      { weekday: 0, hour: 23, meetings: 1, seconds: 60 },
    ]);
    expect(grid.get("early:0")).toEqual({ meetings: 3, seconds: 180 });
    expect(grid.get("7:0")?.meetings).toBe(1);
    expect(grid.get("20:0")?.meetings).toBe(1);
    expect(grid.get("late:0")).toEqual({ meetings: 2, seconds: 120 });
    expect(weekShares([{ week_start: "2026-11-30", you_words: 30, them_words: 70 }, { week_start: "2026-12-07", you_words: 0, them_words: 0 }]).map((w) => w.share)).toEqual([30, null]);
  });
});

describe("the stats entry on the home", () => {
  const count = <span>14 meetings</span>;

  it("says the hours of this month once, with a sparkline, and a Stats link that opens the Stats view for the workspace", async () => {
    mockBackend({ get_stats_line: line() });
    useConfigStore.setState({ statsScope: "all" });
    render(<StatsInline workspaceId="acme" count={count} />);
    const button = await screen.findByRole("button", { name: /This month: 14 meetings · 11\.2 h · 9 open action items\. See stats/ });
    expect(screen.getByText("11.2 h this month")).toBeInTheDocument();
    expect(screen.getAllByText(/14 meetings/)).toHaveLength(1); // the meetings are said once, by the line
    expect(within(button).getByText("Stats")).toBeInTheDocument();
    expect(button.querySelector("svg[width=\"64\"] path")).not.toBeNull();
    expect(button.querySelector("[role=img]")).toBeNull(); // the sentence says it; the drawing is decoration
    await userEvent.click(button);
    expect(useWorkspaceStore.getState().view).toBe("stats");
    expect(useConfigStore.getState().statsScope).toBe("acme");
  });

  it("asks for the open workspace", async () => {
    const backend = mockBackend({ get_stats_line: line({ meetings: 1, seconds: 60, open_items: 0 }) });
    render(<StatsInline workspaceId="acme" count={count} />);
    await screen.findByRole("button", { name: /This month/ });
    expect(backend.called("get_stats_line")[0].args).toEqual({ scope: "acme" });
  });

  it("copes with an answer from 3.3.0, which has no weeks", async () => {
    mockBackend({ get_stats_line: { meetings: 2, seconds: 600, open_items: 0, any: true } });
    const { container } = render(<StatsInline workspaceId="acme" count={count} />);
    expect(await screen.findByRole("button", { name: /This month: 2 meetings/ })).toBeInTheDocument();
    expect(container.querySelector("svg[width=\"64\"]")).toBeNull();
  });

  it("keeps the count and the Stats link for a workspace with no meetings this month, or when the line cannot be read", async () => {
    mockBackend({ get_stats_line: line({ meetings: 0, seconds: 0, open_items: 0, any: false }) });
    render(<StatsInline workspaceId="acme" count={count} />);
    expect(await screen.findByRole("button", { name: "Open Stats for this workspace" })).toBeInTheDocument();
    expect(screen.queryByText(/this month/)).toBeNull();
    cleanup();
    mockBackend({ get_stats_line: () => { throw new Error("no database"); } });
    render(<StatsInline workspaceId="acme" count={count} />);
    expect(await screen.findByRole("button", { name: "Open Stats for this workspace" })).toBeInTheDocument();
    expect(screen.getByText("14 meetings")).toBeInTheDocument();
    cleanup();
    mockBackend({}); // unknown commands answer []
    render(<StatsInline workspaceId="acme" count={count} />);
    expect(await screen.findByRole("button", { name: "Open Stats for this workspace" })).toBeInTheDocument();
    expect(screen.queryByText(/this month/)).toBeNull();
  });
});

describe("the Stats view", () => {
  const backend = (over: Partial<StatsReport> = {}) =>
    mockBackend({ get_meeting_stats: (a: Record<string, unknown>) => report({ scope: String(a.scope), period: a.period as StatsReport["period"], ...over }) });
  const open = vi.fn();
  const view = () => <StatsView workspace={ACME} onOpenMeeting={open} />;
  beforeEach(() => open.mockReset());

  it("shows hours first, then the year, when, length, kinds, who talked, pace, turns, follow-through and storage", async () => {
    backend();
    render(view());
    expect(await screen.findByTestId("stats-hours")).toHaveTextContent("11.2 h");
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Meeting time by day", "When you meet", "Meeting length", "Kinds of meeting", "Who talked", "Pace", "Turns", "Follow-through", "Recordings on disk"]);
    expect(screen.getByText(/in 14 meetings, December 2026/)).toBeInTheDocument();
    expect(screen.getByText(/2\.3 GB in 41 recordings/)).toBeInTheDocument();
    expect(screen.getByText("You 38%")).toBeInTheDocument();
    expect(screen.getByText("Them 62%")).toBeInTheDocument();
    expect(screen.getByText("7 done")).toBeInTheDocument();
    expect(screen.getByText("3 open")).toBeInTheDocument();
  });

  it("puts You and Them on one pace chart under one headline", async () => {
    backend();
    render(view());
    expect(await screen.findByTestId("pace-headline")).toHaveTextContent("You 145 · Them 128 words per minute");
    expect(screen.getByRole("img", { name: /Speaking pace over time, in words per minute: in the week of Nov 16, You 138, Them 120; in the week of Nov 30, You 151, Them 130\./ })).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Speaking pace, by week" });
    expect(within(table).getAllByRole("row")).toHaveLength(1 + 3);
    expect(within(table).getByRole("columnheader", { name: "Them (words per minute)" })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /Nov 23/ })).toHaveTextContent("146");
    expect(within(table).getByRole("row", { name: /Nov 23/ })).toHaveTextContent("126");
  });

  it("names a pace that only one side has", async () => {
    backend({ them_pace: [], them_pace_wpm: null });
    render(view());
    expect(await screen.findByTestId("pace-headline")).toHaveTextContent("You 145 words per minute");
  });

  it("shows the talk balance over 12 weeks under the split bar", async () => {
    backend();
    render(view());
    await screen.findByTestId("stats-hours");
    const split = screen.getByRole("img", { name: "Share of words: You 38 percent, Them 62 percent." });
    const weeks = screen.getByRole("img", { name: /Your share of the words by week over the last 12 weeks: between 41 and 51 percent, 51 percent in the week of Nov 30\./ });
    expect(split.compareDocumentPosition(weeks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const table = screen.getByRole("table", { name: "Your share of the words, by week" });
    expect(within(table).getAllByRole("row")).toHaveLength(1 + 12);
    expect(within(table).getAllByText("none")).toHaveLength(4); // the first four weeks had no transcript
  });

  it("shows turns, with a link to your longest stretch", async () => {
    backend();
    const user = userEvent.setup();
    render(view());
    await screen.findByTestId("stats-hours");
    const bars = screen.getByRole("list", { name: "Average turn length" });
    expect(within(bars).getByText("14 s on average, 120 turns")).toBeInTheDocument();
    expect(within(bars).getByText("22 s on average, 110 turns")).toBeInTheDocument();
    expect(screen.getByText("Your longest stretch: 2 min 10 s.")).toBeInTheDocument();
    const turns = screen.getByRole("region", { name: "Turns" });
    await user.click(within(turns).getByRole("button", { name: "Open that meeting" }));
    expect(open).toHaveBeenCalledWith("m-long");
  });

  it("shows meeting length and the kinds, with a link to the longest meeting", async () => {
    backend();
    const user = userEvent.setup();
    render(view());
    await screen.findByTestId("stats-hours");
    const length = screen.getByRole("region", { name: "Meeting length" });
    expect(within(length).getByText("48 min")).toBeInTheDocument(); // the average
    expect(within(length).getByText("30 min")).toBeInTheDocument(); // the median
    expect(within(length).getByText("1 h 30 min")).toBeInTheDocument(); // the longest
    const buckets = within(length).getByRole("list", { name: "Meetings by length" });
    expect(within(buckets).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Under 15 min2 meetings", "15 to 30 min4 meetings", "30 to 60 min6 meetings", "Over 60 min2 meetings"]);
    await user.click(within(length).getByRole("button", { name: "Open that meeting" }));
    expect(open).toHaveBeenCalledWith("m-big");
    const kinds = within(screen.getByRole("region", { name: "Kinds of meeting" })).getByRole("list", { name: "Meetings by kind" });
    expect(within(kinds).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Online11 meetings", "In person2 meetings", "Imported1 meeting"]);
  });

  it("starts where the person left off, and remembers what they choose", async () => {
    const b = backend();
    const user = userEvent.setup();
    useConfigStore.setState({ statsScope: "all", statsPeriod: "quarter" });
    render(view());
    await screen.findByTestId("stats-hours");
    expect(b.called("get_meeting_stats")[0].args).toEqual({ scope: "all", period: "quarter" });
    expect(screen.getByRole("radio", { name: "All workspaces" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Quarter" })).toBeChecked();

    await user.click(screen.getByRole("radio", { name: "Year" }));
    await waitFor(() => expect(last(b.called("get_meeting_stats"))?.args).toEqual({ scope: "all", period: "year" }));
    expect(useConfigStore.getState().statsPeriod).toBe("year");
    await user.click(screen.getByRole("radio", { name: /This workspace: Acme/ }));
    await waitFor(() => expect(last(b.called("get_meeting_stats"))?.args).toEqual({ scope: "acme", period: "year" }));
    expect(useConfigStore.getState().statsScope).toBe("acme");
    await user.click(screen.getByRole("radio", { name: "Month" }));
    await waitFor(() => expect(last(b.called("get_meeting_stats"))?.args).toEqual({ scope: "acme", period: "month" }));
  });

  it("gives every chart a text alternative", async () => {
    backend();
    render(view());
    await screen.findByTestId("stats-hours");
    expect(screen.getByRole("img", { name: /Hours in meetings per week over the last 12 weeks: .* in all\. The busiest week began/ })).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: /Meeting time per day over the last year: 3 meetings on 2 days/ })).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: /When meetings start, by weekday and hour: 7 meetings\. The most are on Tuesday, 10:00 to 11:00/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Action items: 7 of 10 done, 3 still open." })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Hours in meetings, by week" })).toBeInTheDocument();
  });

  it("makes the year a keyboard grid: one tab stop, arrows move, the day is spoken and shown", async () => {
    backend();
    const user = userEvent.setup();
    render(view());
    await screen.findByTestId("stats-hours");
    const year = screen.getByRole("grid", { name: /Meeting time per day/ });
    const cells = within(year).getAllByRole("gridcell");
    // 52 full weeks of 7 days, and this week's Monday to Wednesday
    expect(cells).toHaveLength(52 * 7 + 3);
    expect(cells.filter((c) => c.getAttribute("tabindex") === "0")).toHaveLength(1);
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
    expect(today).toHaveAttribute("tabindex", "-1");

    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toHaveAttribute("aria-label", expect.stringMatching(/Nov 30, 2026: 1 meeting, 30 min/));
    await user.keyboard("{ArrowUp}"); // the top row is the edge
    expect(document.activeElement).toHaveAttribute("aria-label", expect.stringMatching(/Nov 30, 2026/));
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toHaveAttribute("aria-label", expect.stringMatching(/Nov 23, 2026/));
    await user.keyboard("{Home}");
    expect(document.activeElement).toHaveAttribute("aria-label", expect.stringMatching(/Dec 1, 2025/));
    await user.keyboard("{End}");
    expect(document.activeElement).toHaveAttribute("aria-label", expect.stringMatching(/Nov 30, 2026/));
  });

  it("makes when you meet a keyboard grid with Early and Late rows", async () => {
    backend();
    const user = userEvent.setup();
    render(view());
    await screen.findByTestId("stats-hours");
    const grid = screen.getByRole("grid", { name: /When meetings start/ });
    const cells = within(grid).getAllByRole("gridcell");
    expect(cells).toHaveLength(16 * 7); // Early, 7:00 to 20:00 (14 hours), Late; seven weekdays
    expect(within(grid).getAllByRole("row")).toHaveLength(16);
    const stops = cells.filter((c) => c.getAttribute("tabindex") === "0");
    expect(stops).toHaveLength(1);
    // Tab lands on the busiest square
    expect(stops[0]).toHaveAttribute("aria-label", "Tuesday, 10:00 to 11:00: 3 meetings, 3 h");

    act(() => stops[0].focus());
    expect(screen.getByTestId("when-tip")).toHaveTextContent("Tuesday, 10:00 to 11:00: 3 meetings, 3 h");
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toHaveAttribute("aria-label", "Tuesday, 11:00 to 12:00: no meetings");
    await user.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}");
    expect(document.activeElement).toHaveAttribute("aria-label", "Tuesday, before 7:00: 1 meeting, 30 min");
    await user.keyboard("{ArrowUp}"); // the top row is the edge
    expect(document.activeElement).toHaveAttribute("aria-label", expect.stringMatching(/^Tuesday, before 7:00/));
    await user.keyboard("{End}");
    expect(document.activeElement).toHaveAttribute("aria-label", "Sunday, before 7:00: no meetings");
    await user.keyboard("{Home}{PageDown}");
    expect(document.activeElement).toHaveAttribute("aria-label", "Monday, 10:00 to 11:00: no meetings");
    await user.keyboard("{PageDown}{PageDown}{PageDown}");
    expect(document.activeElement).toHaveAttribute("aria-label", "Monday, 21:00 or later: no meetings");
    await user.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
    expect(document.activeElement).toHaveAttribute("aria-label", "Thursday, 21:00 or later: 1 meeting, 15 min");
    expect(document.activeElement).toHaveAttribute("tabindex", "0");
    expect(stops[0]).toHaveAttribute("tabindex", "-1");
  });

  it("shows the tip on hover too, and takes it away", async () => {
    backend();
    const user = userEvent.setup();
    render(view());
    await screen.findByTestId("stats-hours");
    const year = screen.getByRole("grid", { name: /Meeting time per day/ });
    const busy = within(year).getAllByRole("gridcell").find((c) => /Dec 1, 2026/.test(c.getAttribute("aria-label") ?? ""))!;
    await user.hover(busy);
    expect(screen.getByTestId("heatmap-tip")).toHaveTextContent(/Dec 1, 2026: 2 meetings/);
    await user.unhover(busy);
    expect(screen.queryByTestId("heatmap-tip")).toBeNull();
  });

  it("uses the speaker palette and theme tokens, not fixed colors, and tells the sides apart by shape too", async () => {
    backend();
    const { container } = render(view());
    await screen.findByTestId("stats-hours");
    const fills = [...container.querySelectorAll("svg rect, svg path, svg circle, svg line")].map((n) => n.getAttribute("fill") ?? n.getAttribute("stroke") ?? "");
    expect(fills.some((f) => f.includes("--speaker-user"))).toBe(true);
    expect(fills.some((f) => f.includes("--speaker-interviewer"))).toBe(true);
    expect(fills.every((f) => f === "" || f === "none" || f.startsWith("hsl(var(--"))).toBe(true);
    expect(container.querySelector("title")).toBeNull(); // no native tooltips
    expect(container.querySelector("[title]")).toBeNull();
    // the dashed line and square points are Them's
    expect(container.querySelector("path[stroke-dasharray]")?.getAttribute("stroke")).toContain("--speaker-interviewer");
  });

  it("says what is missing instead of drawing nothing", async () => {
    backend({
      meetings: 0, seconds: 0, talk: { you_words: 0, them_words: 0, other_words: 0 }, pace: [], pace_wpm: null, them_pace: [], them_pace_wpm: null, talk_weeks: [], when: [],
      follow: { done: 0, open: 0 }, recordings: { count: 0, bytes: 0 }, days: [], weeks: report().weeks.map((w) => ({ ...w, seconds: 0, meetings: 0 })),
      turns: { you_turns: 0, them_turns: 0, you_avg_seconds: null, them_avg_seconds: null, longest_you: null },
      length: { avg_seconds: null, median_seconds: null, longest_seconds: null, longest_meeting_id: null, buckets: { under_15: 0, from_15_to_30: 0, from_30_to_60: 0, over_60: 0 } },
      kinds: { online: 0, in_person: 0, imported: 0 },
    });
    render(view());
    expect(await screen.findByText(/No meetings in this period/)).toBeInTheDocument();
    expect(screen.getByTestId("stats-hours")).toHaveTextContent("0 h");
    expect(screen.queryByText("Who talked")).toBeNull();
    expect(screen.queryByText("When you meet")).toBeNull();
    expect(screen.getByText("No recordings kept.")).toBeInTheDocument();
  });

  it("explains each missing figure inside a busy period", async () => {
    backend({
      pace: [], pace_wpm: null, them_pace: [], them_pace_wpm: null, follow: { done: 0, open: 0 }, talk: { you_words: 0, them_words: 0, other_words: 0 }, talk_weeks: [],
      turns: { you_turns: 0, them_turns: 0, you_avg_seconds: null, them_avg_seconds: null, longest_you: null },
      length: { avg_seconds: null, median_seconds: null, longest_seconds: null, longest_meeting_id: null, buckets: { under_15: 0, from_15_to_30: 0, from_30_to_60: 0, over_60: 0 } },
    });
    render(view());
    expect(await screen.findByText(/Not enough speech in this period yet/)).toBeInTheDocument();
    expect(screen.getByText("No action items in this period.")).toBeInTheDocument();
    expect(screen.getByText("No transcript to measure in this period.")).toBeInTheDocument();
    expect(screen.getByText("No turns to measure in this period.")).toBeInTheDocument();
    expect(screen.getByText("No meeting in this period has a length on record.")).toBeInTheDocument();
  });

  it("reads a report from 3.3.0, which has none of the new figures, without breaking", async () => {
    const old: Partial<StatsReport> = report();
    for (const k of ["them_pace", "them_pace_wpm", "talk_weeks", "turns", "when", "length", "kinds"] as const) delete old[k];
    mockBackend({ get_meeting_stats: old });
    render(view());
    expect(await screen.findByTestId("stats-hours")).toHaveTextContent("11.2 h");
    expect(screen.getByTestId("pace-headline")).toHaveTextContent("You 145 words per minute");
    expect(screen.getByText("No turns to measure in this period.")).toBeInTheDocument();
  });

  it("links the storage line to the retention settings", async () => {
    backend();
    const openSettings = vi.fn();
    useMeetingStore.setState({ openSettings } as never);
    const user = userEvent.setup();
    render(view());
    await user.click(await screen.findByRole("button", { name: "Change how long recordings are kept" }));
    expect(openSettings).toHaveBeenCalledWith("general");
  });

  it("goes back to the home and shows an error plainly", async () => {
    mockBackend({ get_meeting_stats: () => { throw new Error("The meetings file is busy"); } });
    const user = userEvent.setup();
    useWorkspaceStore.setState({ view: "stats" });
    render(view());
    expect(await screen.findByRole("alert")).toHaveTextContent("The meetings file is busy");
    await user.click(screen.getByRole("button", { name: /Back to Acme/ }));
    expect(useWorkspaceStore.getState().view).toBe("home");
  });

  it("has hover help on every control, and a how-it's-counted note for every section", async () => {
    backend();
    const { container } = render(view());
    await screen.findByTestId("stats-hours");
    expectHelpOnEveryControl(container, { allow: [/^Back to /] });
    const sections = screen.getAllByRole("region");
    expect(sections.length).toBeGreaterThanOrEqual(9);
    for (const s of sections) expect(within(s).getByRole("button", { name: /^About / })).toBeInTheDocument();
  });

  it("passes the automated accessibility check", async () => {
    backend();
    const { container } = render(view());
    await screen.findByTestId("stats-hours");
    await expectNoAxeViolations(container);
  });

  it("passes the automated accessibility check with nothing to show", async () => {
    backend({ meetings: 0, seconds: 0, days: [], pace: [], pace_wpm: null, them_pace: [], them_pace_wpm: null });
    const { container } = render(view());
    await screen.findByTestId("stats-hours");
    await expectNoAxeViolations(container);
  });
});
