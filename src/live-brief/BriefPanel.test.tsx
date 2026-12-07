import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { BriefSheet } from "../lib/types";
import { bs } from "../live-notes/testing";

const hits = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("../lib/ipc", () => ({
  getAutomaticModel: async () => null,
  cliAgentStatus: async () => null,
  getApiKey: async () => null,
  getLLMProviders: async () => [],
  listModels: async () => [],
  cliAgentModels: async () => [],
  searchWorkspace: async () => hits.list,
}));

import { BriefPanel, briefStatusWords } from "./BriefPanel";
import { WORKSPACE_OPEN_EVENT } from "./openSource";
import { Age, formatAge } from "./Age";
import { DEFAULT_BRIEF_SETTINGS, useLiveBriefStore } from "../stores/liveBriefStore";
import { useMeetingStore } from "../stores/meetingStore";

const calls = vi.hoisted(() => [] as string[]);

const sheet = (over: Partial<BriefSheet> = {}): BriefSheet => ({
  now: "Pricing for the Berlin launch",
  takeaway: "The Berlin plan is 40k.",
  topic_id: 2,
  facts: [
    { text: "The Berlin plan was set at 40k in March.", source: "Launch notes", passage_id: 7, sources: [{ kind: "transcript", ref_id: "m-old", sub_ref: null, title: "Launch notes", start_ms: 5000 }] },
    { text: "Support is covered by Omar.", source: "Weekly sync, 3 Mar", passage_id: 9 },
  ],
  earlier: ["Hiring timeline", "Venue options"],
  generated_at: Date.now() - 12_000,
  ...over,
});

function seed(over: Record<string, unknown> = {}) {
  const spy = (name: string) => vi.fn(async () => void calls.push(name));
  useLiveBriefStore.setState({
    meetingId: "m1",
    sheet: sheet(),
    history: [],
    pinned: [],
    hidden: false,
    hiddenSince: null,
    run: bs("waiting", undefined, { tokens_used: 1000, cap: 60000 }),
    settings: { ...DEFAULT_BRIEF_SETTINGS },
    workspaceEnabled: true,
    error: null,
    watchSettings: async () => () => {},
    attach: async () => () => {},
    refresh: spy("refresh") as never,
    pause: spy("pause") as never,
    resume: spy("resume") as never,
    keepGoing: spy("keep_going") as never,
    turnOn: spy("turn_on") as never,
    turnOff: spy("turn_off") as never,
    ...over,
  });
}

beforeEach(() => {
  calls.length = 0;
  hits.list = [];
  useMeetingStore.setState({ activeMeeting: { id: "m1", title: "Sync", workspace_id: "w1" } as never });
});
afterEach(() => vi.useRealTimers());

describe("BriefPanel", () => {
  it("shows the topic under Now discussing, the current card with its takeaway and facts, and the age", () => {
    seed();
    render(<BriefPanel />);
    expect(screen.getByText("Brief: Waiting for speech")).toBeInTheDocument();
    expect(screen.getByText("Now discussing")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Pricing for the Berlin launch" })).toBeInTheDocument();
    const card = screen.getByTestId("topic-card");
    expect(within(card).getByText("The Berlin plan is 40k.")).toBeInTheDocument();
    expect(within(within(card).getByRole("list", { name: "Facts about this topic" })).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Open source: Launch notes" })).toBeInTheDocument();
    expect(screen.getByText("12 s ago")).toBeInTheDocument();
    // no topic is over yet, and the old "earlier points" fold is gone
    expect(screen.queryByText("Earlier topics")).toBeNull();
    expect(screen.queryByText(/Earlier points/)).toBeNull();
    expect(screen.getByText(/Answers use this brief/)).toBeInTheDocument();
  });

  it("before any topic, says calmly that the brief fills in as the meeting goes", () => {
    seed({ sheet: null });
    render(<BriefPanel />);
    expect(screen.getByRole("heading", { name: "Nothing to show yet" })).toBeInTheDocument();
    expect(screen.getByText("The brief fills in as the meeting goes. Each topic gets its own card.")).toBeInTheDocument();
    expect(screen.queryByTestId("topic-card")).toBeNull();
  });

  it("keeps the topics that are over on screen while the new topic is being looked up", () => {
    seed({ sheet: null, hidden: true, history: [sheet({ now: "Hiring timeline", takeaway: "Two hires start in May", topic_id: 1 })] });
    render(<BriefPanel />);
    expect(screen.getByRole("heading", { name: "Finding what’s known about the new topic" })).toBeInTheDocument();
    expect(screen.getByText("Earlier topics")).toBeInTheDocument();
    expect(screen.getByTestId("topic-row")).toHaveTextContent("Hiring timeline: Two hires start in May");
  });

  it("shows every fact the sheet has and never renders markup from the model", () => {
    const facts = Array.from({ length: 9 }, (_, i) => ({ text: i === 0 ? "<img src=x onerror=alert(1)>" : `Fact ${i}`, source: `Doc ${i}`, passage_id: i }));
    seed({ sheet: sheet({ facts }) });
    const { container } = render(<BriefPanel />);
    expect(within(screen.getByRole("list", { name: "Facts about this topic" })).getAllByRole("listitem")).toHaveLength(9);
    expect(container.querySelector("img")).toBeNull();
    // Shown as text, whole, even though its number is set in strong type.
    expect(container.querySelector(".lb-fact-text")?.textContent).toBe("<img src=x onerror=alert(1)>");
  });

  it("shows a sheet that is too old in its time, and turns stale by itself while it is open", () => {
    seed({ sheet: sheet({ generated_at: Date.now() - 5 * 60_000 }) });
    const { unmount } = render(<BriefPanel />);
    expect(document.querySelector(".lb-age")).toHaveAttribute("data-stale");
    expect(document.querySelector(".lb-stale")).toBeNull();
    unmount();
    // a fresh sheet is not stale; four minutes after it was made, one timer turns it stale with no other change
    vi.useFakeTimers();
    seed({ sheet: sheet({ generated_at: Date.now() - 12_000 }) });
    render(<BriefPanel />);
    expect(document.querySelector(".lb-age")).not.toHaveAttribute("data-stale");
    expect(screen.getByRole("button", { name: "Refresh" })).not.toHaveAttribute("data-primary");
    act(() => void vi.advanceTimersByTime(4 * 60_000));
    expect(document.querySelector(".lb-age")).toHaveAttribute("data-stale");
    expect(screen.getByRole("button", { name: "Refresh" })).toHaveAttribute("data-primary");
  });

  it("a sheet that found nothing is never stale and says so in one quiet line, not a card", () => {
    seed({ sheet: sheet({ now: "Travel plans", takeaway: "", facts: [], generated_at: Date.now() - 20 * 60_000 }) });
    render(<BriefPanel />);
    expect(document.querySelector(".lb-age")).not.toHaveAttribute("data-stale");
    expect(screen.getByTestId("brief-nothing-yet")).toHaveTextContent("Nothing in your workspace on this yet");
    expect(screen.queryByTestId("topic-card")).toBeNull();
    expect(screen.queryByText(/Nothing in the workspace matches/)).toBeNull();
  });

  it("after a topic change hides the old sheet and says it is finding the new one", () => {
    seed({ sheet: null, hidden: true });
    render(<BriefPanel />);
    expect(screen.getByRole("heading", { name: "Finding what’s known about the new topic" })).toBeInTheDocument();
    expect(screen.queryByText("Pricing for the Berlin launch")).toBeNull();
  });

  it("stops saying it is finding after a minute and offers Refresh, even when nobody speaks", async () => {
    vi.useFakeTimers();
    seed({ sheet: null, hidden: true, hiddenSince: Date.now() });
    render(<BriefPanel />);
    expect(screen.getByRole("heading", { name: "Finding what’s known about the new topic" })).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(59_000));
    expect(screen.queryByTestId("brief-finding-late")).toBeNull();
    act(() => void vi.advanceTimersByTime(2_000));
    const late = screen.getByTestId("brief-finding-late");
    expect(within(late).getByRole("heading", { name: "Nothing found for the new topic yet" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Finding what’s known about the new topic" })).toBeNull();
    // Refresh is right there and runs a brief for the current topic
    act(() => within(late).getByRole("button", { name: "Refresh" }).click());
    expect(calls).toEqual(["refresh"]);
  });

  it("counts the minute from when the sheet was hidden, and ends it when a sheet arrives", () => {
    vi.useFakeTimers();
    seed({ sheet: null, hidden: true, hiddenSince: Date.now() - 50_000 });
    render(<BriefPanel />);
    act(() => void vi.advanceTimersByTime(11_000));
    expect(screen.getByTestId("brief-finding-late")).toBeInTheDocument();
    act(() => useLiveBriefStore.setState({ sheet: sheet({ now: "Travel plans", takeaway: "", facts: [] }), hidden: false, hiddenSince: null }));
    expect(screen.queryByTestId("brief-finding-late")).toBeNull();
    expect(screen.getByRole("heading", { name: "Travel plans" })).toBeInTheDocument();
    // a sheet with no facts says so quietly and does not claim answers use it
    expect(screen.getByTestId("brief-nothing-yet")).toBeInTheDocument();
    expect(screen.queryByText(/Answers use this brief/)).toBeNull();
  });

  it("does not say nothing was found while a model call is still running", () => {
    vi.useFakeTimers();
    seed({ sheet: null, hidden: true, hiddenSince: Date.now() - 120_000, run: bs("running", undefined, { tokens_used: 10, cap: 60000 }) });
    render(<BriefPanel />);
    act(() => void vi.advanceTimersByTime(1_000));
    expect(screen.queryByTestId("brief-finding-late")).toBeNull();
    expect(screen.getByRole("heading", { name: "Finding what’s known about the new topic" })).toBeInTheDocument();
  });

  it("starts by explaining itself and what it sends, then turns on", async () => {
    seed({ sheet: null, workspaceEnabled: false, run: null });
    render(<BriefPanel />);
    expect(screen.getByText("Brief: Off")).toBeInTheDocument();
    expect(screen.getByText(/Live answers use it/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Turn on the brief" }));
    expect(calls).toEqual(["turn_on"]);
  });

  it("refreshes, pauses and resumes", async () => {
    seed();
    const { unmount } = render(<BriefPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await userEvent.click(screen.getByRole("button", { name: "Brief options" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Pause the brief" }));
    expect(calls).toEqual(["refresh", "pause"]);
    unmount();
    calls.length = 0;
    seed({ run: bs("paused") });
    render(<BriefPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Resume the brief" }));
    expect(calls).toEqual(["resume"]);
  });

  it("says the limit was reached in one short row, with Keep going and Stop right after it", async () => {
    seed({ run: bs("capped", undefined, { tokens_used: 244000, cap: 243000 }), settings: { ...DEFAULT_BRIEF_SETTINGS, cap: 243000 } });
    render(<BriefPanel />);
    const note = screen.getByRole("alert");
    expect(note).toHaveTextContent("Token limit reached (244k).");
    // the next allotment is the limit the person set, whatever the cap is now
    await userEvent.click(within(note).getByRole("button", { name: "Keep going (+243k)" }));
    expect(calls).toEqual(["keep_going"]);
    expect(within(note).getByRole("button", { name: "Stop" })).toBeInTheDocument();
    // one primary button in the row
    expect(note.querySelectorAll("button")).toHaveLength(2);
  });

  it("shows one status surface at a time: the limit over a failure over a message", () => {
    // the brief is stopped with a reason and a stale refusal is still in the store: only the banner of the run shows
    seed({ run: bs("error", ["try_again"], { reason: "The model's answer could not be used as a brief." }), notice: "The brief is not running. Something old", error: null });
    const { unmount } = render(<BriefPanel />);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("The model's answer could not be used as a brief.");
    expect(screen.queryByText(/Something old/)).toBeNull();
    expect(screen.queryByText("Not refreshed")).toBeNull();
    unmount();
    // working again: the message of the store goes away with the banner (the store clears it), and only a real message stays
    seed({ run: bs("waiting"), notice: "Nothing has been said yet." });
    render(<BriefPanel />);
    expect(screen.getAllByRole("status").some((n) => n.textContent?.includes("Nothing has been said yet."))).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a notice is a small dismissable row", async () => {
    seed({ run: bs("waiting"), notice: "Nothing has been said yet." });
    render(<BriefPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(useLiveBriefStore.getState().notice).toBeNull();
  });

  it("explains a pause with a way to fix it", () => {
    seed({ run: bs("paused", ["try_again"], { reason: "The plan limit was reached." }) });
    render(<BriefPanel />);
    expect(screen.getByRole("alert")).toHaveTextContent("The plan limit was reached.");
    expect(screen.getByRole("button", { name: "Change model" })).toBeInTheDocument();
  });

  it("opens a source directly from its reference, no search", async () => {
    seed();
    const heard: Array<{ kind: string; ref_id: string; start_ms: number | null }> = [];
    const on = (e: Event) => heard.push((e as CustomEvent).detail);
    window.addEventListener(WORKSPACE_OPEN_EVENT, on);
    render(<BriefPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Open source: Launch notes" }));
    window.removeEventListener(WORKSPACE_OPEN_EVENT, on);
    expect(heard).toEqual([expect.objectContaining({ kind: "transcript", ref_id: "m-old", start_ms: 5000 })]);
  });

  it("shows a source without a reference as a label, not a button", () => {
    seed();
    render(<BriefPanel />);
    expect(screen.queryByRole("button", { name: "Open source: Weekly sync, 3 Mar" })).toBeNull();
    expect(screen.getByText("Weekly sync, 3 Mar")).toBeInTheDocument();
  });
});

describe("briefStatusWords", () => {
  it("says the state in words", () => {
    expect(briefStatusWords(undefined, false)).toBe("Off");
    expect(briefStatusWords("running", true)).toBe("Checking the workspace");
    expect(briefStatusWords("waiting", true)).toBe("Waiting for speech");
    expect(briefStatusWords("capped", true)).toBe("Paused");
    expect(briefStatusWords("error", true)).toBe("Stopped");
  });
});

describe("Age", () => {
  it("formats ages", () => {
    expect(formatAge(1000)).toBe("just now");
    expect(formatAge(12_000)).toBe("12 s ago");
    expect(formatAge(125_000)).toBe("2 min ago");
    expect(formatAge(2 * 3_600_000)).toBe("2 h ago");
  });

  it("ticks on its own without rendering the sheet again", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-24T12:00:00Z"));
    const renders = vi.fn();
    // The parent is rendered once; the span re-renders by itself.
    const at = Date.now() - 12_000;
    function Parent() {
      renders();
      return <Age at={at} />;
    }
    render(<Parent />);
    expect(screen.getByText("12 s ago")).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(3000));
    expect(screen.getByText("15 s ago")).toBeInTheDocument();
    expect(renders).toHaveBeenCalledTimes(1);
  });
});
