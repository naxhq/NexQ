import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { BriefSheet } from "../lib/types";
import { bs } from "../live-notes/testing";

const asked = vi.hoisted(() => ({ calls: [] as Array<{ mode: string; question?: string; images?: unknown[] }>, fail: false }));
vi.mock("../lib/autoAnswer", async (orig) => ({
  ...(await orig<typeof import("../lib/autoAnswer")>()),
  runYourAction: vi.fn(async (mode: string, question?: string, images?: unknown[]) => {
    asked.calls.push({ mode, question, images });
    if (asked.fail) throw new Error("The answer could not start.");
  }),
}));
vi.mock("../lib/ipc", () => ({
  getAutomaticModel: async () => null,
  cliAgentStatus: async () => null,
  getApiKey: async () => null,
  getLLMProviders: async () => [],
  listModels: async () => [],
  cliAgentModels: async () => [],
  searchWorkspace: async () => [],
}));

import { BriefPanel } from "./BriefPanel";
import { topicQuestion } from "./askAbout";
import { WORKSPACE_OPEN_EVENT } from "./openSource";
import { REVEAL_PANEL_EVENT } from "../live-notes/jump";
import { DEFAULT_BRIEF_SETTINGS, cleanHistory, cleanSheet, useLiveBriefStore } from "../stores/liveBriefStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useStreamStore } from "../stores/streamStore";
import { useToastStore } from "../stores/toastStore";
import i18n from "../i18n";

const topic = (id: number, now: string, takeaway: string, over: Partial<BriefSheet> = {}): BriefSheet => ({
  now,
  takeaway,
  topic_id: id,
  facts: [
    { text: `First fact about ${now}`, source: `${now} notes`, passage_id: id * 10, sources: [{ kind: "document", ref_id: `d${id}`, sub_ref: null, title: `${now} notes`, start_ms: null }] },
    { text: `Second fact about ${now}`, source: "Weekly sync", passage_id: id * 10 + 1, sources: [{ kind: "transcript", ref_id: `m${id}`, sub_ref: null, title: "Weekly sync", start_ms: 65_000 }] },
  ],
  earlier: [],
  generated_at: Date.now() - 12_000,
  ...over,
});

const NOW = topic(3, "Pricing", "Acme pays 12 dollars per seat");
const PAST = [topic(2, "Hiring", "Two hires start in May"), topic(1, "Travel", "Flights are booked for March")];

function seed(over: Record<string, unknown> = {}) {
  useLiveBriefStore.setState({
    meetingId: "m1",
    sheet: NOW,
    history: PAST,
    pinned: [],
    hidden: false,
    hiddenSince: null,
    run: bs("waiting", undefined, { tokens_used: 1000, cap: 60000 }),
    settings: { ...DEFAULT_BRIEF_SETTINGS },
    workspaceEnabled: true,
    error: null,
    watchSettings: async () => () => {},
    attach: async () => () => {},
    ...over,
  });
}

beforeEach(() => {
  asked.calls.length = 0;
  asked.fail = false;
  useMeetingStore.setState({ activeMeeting: { id: "m1", title: "Sync", workspace_id: "w1" } as never });
  useStreamStore.setState({ isStreaming: false, phase: "idle" } as never);
});
afterEach(() => {
  vi.useRealTimers();
  useToastStore.setState({ toasts: [] });
});

/** The button that opens and folds a row of an older topic. */
const toggle = (row: HTMLElement) => row.querySelector<HTMLButtonElement>("button.lb-row")!;
const openCards = () => screen.getAllByTestId("topic-card").map((c) => c.querySelector(".lb-take")?.textContent ?? "");

describe("a topic with nothing in the workspace", () => {
  it("is one quiet line under Now discussing, with no card and no takeaway", () => {
    seed({ sheet: topic(4, "Berlin trip", "", { facts: [] }) });
    render(<BriefPanel />);
    expect(screen.getByRole("heading", { name: "Berlin trip" })).toBeInTheDocument();
    expect(screen.getByTestId("brief-nothing-yet")).toHaveTextContent("Nothing in your workspace on this yet");
    expect(screen.queryByTestId("topic-card")).toBeNull();
    expect(screen.queryByText(/matches this topic/)).toBeNull();
    // the topics that are over are still below it
    expect(screen.getAllByTestId("topic-row")).toHaveLength(2);
  });

  it("a topic that ended with no fact is a plain title row: nothing to open, no source mark", async () => {
    seed({ history: [topic(2, "Weekend plans", "", { facts: [] }), ...PAST] });
    render(<BriefPanel />);
    const rows = screen.getAllByTestId("topic-row");
    expect(rows[0]).toHaveTextContent("Weekend plans");
    expect(rows[0].querySelector("button")).toBeNull();
    expect(rows[0].querySelector("svg")).toBeNull();
    // a click does nothing (no card appears)
    await userEvent.click(rows[0]);
    expect(rows[0].querySelector(".lb-card-open")).toBeNull();
    // the others still open
    await userEvent.click(toggle(rows[1]));
    expect(toggle(rows[1])).toHaveAttribute("aria-expanded", "true");
  });
});

describe("the topic cards", () => {
  it("says what is being discussed, then the current card open, then the older topics folded to one line each", () => {
    seed();
    render(<BriefPanel />);
    expect(screen.getByText("Now discussing")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Pricing" })).toBeInTheDocument();
    // the current card is open: a bold takeaway and its facts
    expect(openCards()).toEqual(["Acme pays 12 dollars per seat"]);
    const current = screen.getByTestId("topic-card");
    expect(within(current).getByText("First fact about Pricing")).toBeInTheDocument();
    // the older topics are one line each, newest first, and closed
    const rows = screen.getAllByTestId("topic-row");
    expect(rows.map((r) => r.textContent)).toEqual(["Hiring: Two hires start in May", "Travel: Flights are booked for March"]);
    for (const row of rows) expect(toggle(row)).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("First fact about Hiring")).toBeNull();
  });

  it("opens an older topic on a click and folds it again", async () => {
    seed();
    render(<BriefPanel />);
    const row = screen.getAllByTestId("topic-row")[0];
    await userEvent.click(toggle(row));
    expect(toggle(row)).toHaveAttribute("aria-expanded", "true");
    expect(within(row).getByText("First fact about Hiring")).toBeInTheDocument();
    expect(within(row).getByText("Two hires start in May")).toBeInTheDocument();
    // the other one stays folded
    expect(screen.queryByText("First fact about Travel")).toBeNull();
    await userEvent.click(toggle(row));
    expect(toggle(row)).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(screen.queryByText("First fact about Hiring")).toBeNull());
  });

  it("unfolds and folds at once when the person prefers calm motion", async () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as never;
    try {
      seed();
      render(<BriefPanel />);
      const row = screen.getAllByTestId("topic-row")[0];
      await userEvent.click(toggle(row));
      expect(within(row).getByText("First fact about Hiring")).toBeInTheDocument();
      await userEvent.click(toggle(row));
      // no waiting: nothing animates, so nothing stays behind
      expect(screen.queryByText("First fact about Hiring")).toBeNull();
    } finally {
      window.matchMedia = original;
    }
  });

  it("a pinned topic moves to the top, stays open and leaves the folded list; unpinning puts it back", async () => {
    seed();
    render(<BriefPanel />);
    const row = screen.getAllByTestId("topic-row")[1]; // Travel, the oldest
    await userEvent.click(toggle(row));
    await userEvent.click(within(row).getByRole("button", { name: "Pin this topic: Travel" }));
    // Travel is now above the current topic, open, and no longer a folded row
    expect(openCards()).toEqual(["Flights are booked for March", "Acme pays 12 dollars per seat"]);
    expect(screen.getAllByTestId("topic-card")[0]).toHaveAttribute("data-pinned");
    expect(screen.getAllByTestId("topic-row")).toHaveLength(1);
    expect(useLiveBriefStore.getState().pinned).toEqual([1]);
    // pinning the current topic keeps it first among the pinned (newest first)
    await userEvent.click(within(screen.getAllByTestId("topic-card")[1]).getByRole("button", { name: "Pin this topic: Pricing" }));
    expect(openCards()).toEqual(["Acme pays 12 dollars per seat", "Flights are booked for March"]);
    // unpin Travel: it goes back under the older topics (still open, as the person left it)
    await userEvent.click(within(screen.getAllByTestId("topic-card")[1]).getByRole("button", { name: "Unpin this topic: Travel" }));
    expect(screen.getAllByTestId("topic-card")).toHaveLength(1);
    const rows = screen.getAllByTestId("topic-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Hiring: Two hires start in May");
    expect(toggle(rows[1])).toHaveAttribute("aria-expanded", "true");
  });

  it("a pinned topic stays on top after the talk moves on", () => {
    seed({ pinned: [3] });
    const { rerender } = render(<BriefPanel />);
    expect(screen.getByTestId("topic-card")).toHaveAttribute("data-pinned");
    // the conversation moves on: Pricing is over, Budget is current. Pricing stays above it, open.
    act(() => useLiveBriefStore.setState({ sheet: topic(4, "Budget", "Budget is set for June"), history: [NOW, ...PAST] }));
    rerender(<BriefPanel />);
    expect(openCards()).toEqual(["Acme pays 12 dollars per seat", "Budget is set for June"]);
    expect(screen.getAllByTestId("topic-row")).toHaveLength(2);
  });

  it("opens a source from a card, an older one included, exactly as before", async () => {
    seed();
    const heard: Array<{ kind: string; ref_id: string; start_ms: number | null }> = [];
    const on = (e: Event) => heard.push((e as CustomEvent).detail);
    window.addEventListener(WORKSPACE_OPEN_EVENT, on);
    render(<BriefPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Open source: Pricing notes" }));
    const row = screen.getAllByTestId("topic-row")[0];
    await userEvent.click(within(row).getByRole("button", { name: /Hiring/ }));
    await userEvent.click(within(row).getByRole("button", { name: "Open source: Weekly sync" }));
    window.removeEventListener(WORKSPACE_OPEN_EVENT, on);
    expect(heard).toEqual([
      expect.objectContaining({ kind: "document", ref_id: "d3", start_ms: null }),
      expect.objectContaining({ kind: "transcript", ref_id: "m2", start_ms: 65_000 }),
    ]);
  });

  it("every action has hover help, and an older row says what a click does", async () => {
    seed();
    render(<BriefPanel />);
    for (const [name, help] of [
      ["Ask about this topic: Pricing", "Asks the assistant about this topic. It gets the topic, the key point and these facts."],
      ["Pin this topic: Pricing", "Keeps this topic at the top and open, even after the talk moves on."],
    ] as const) {
      await userEvent.hover(screen.getByRole("button", { name }));
      expect(await screen.findByRole("tooltip")).toHaveTextContent(help);
      await userEvent.unhover(screen.getByRole("button", { name }));
      await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    }
    await userEvent.hover(within(screen.getAllByTestId("topic-row")[0]).getByRole("button"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Shows the key point and the facts of this topic.");
  });
});

describe("Ask about this", () => {
  it("asks the assistant through the Ask path with the topic, the key point and the facts, and brings the assistant into view", async () => {
    seed();
    const revealed: unknown[] = [];
    const on = (e: Event) => revealed.push((e as CustomEvent).detail);
    window.addEventListener(REVEAL_PANEL_EVENT, on);
    render(<BriefPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Ask about this topic: Pricing" }));
    window.removeEventListener(REVEAL_PANEL_EVENT, on);
    expect(asked.calls).toHaveLength(1);
    const [call] = asked.calls;
    expect(call.mode).toBe("AskQuestion");
    expect(call.images).toEqual([]);
    expect(call.question).toBe(
      "Tell me more about this topic from the meeting: Pricing. Key point: Acme pays 12 dollars per seat What the workspace says: First fact about Pricing | Second fact about Pricing",
    );
    expect(revealed).toEqual([{ panel: "assistant" }]);
  });

  it("asks about an older topic from its own card", async () => {
    seed();
    render(<BriefPanel />);
    const row = screen.getAllByTestId("topic-row")[1];
    await userEvent.click(toggle(row));
    await userEvent.click(within(row).getByRole("button", { name: "Ask about this topic: Travel" }));
    expect(asked.calls.map((c) => c.question)).toEqual([expect.stringContaining("this topic from the meeting: Travel.")]);
  });

  it("is off while an answer you asked for is being written, and says why", async () => {
    seed();
    useStreamStore.setState({ isStreaming: true, phase: "streaming" } as never);
    render(<BriefPanel />);
    const button = screen.getByRole("button", { name: "Ask about this topic: Pricing" });
    // not a disabled control (it would show no hover help): it says it is unavailable and does nothing
    expect(button).toHaveAttribute("aria-disabled", "true");
    await userEvent.hover(button);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("An answer is being written. Ask again when it is done.");
    await userEvent.click(button);
    expect(asked.calls).toHaveLength(0);
  });

  it("tells the person when the question could not be sent", async () => {
    seed();
    asked.fail = true;
    render(<BriefPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Ask about this topic: Pricing" }));
    await waitFor(() => expect(useToastStore.getState().toasts.map((t) => t.message)).toContain("The answer could not start."));
  });

  it("keeps the question to the topic's own words, whole lines and at most three facts", () => {
    const t = i18n.getFixedT("en", "liveBrief") as unknown as Parameters<typeof topicQuestion>[0];
    const wide = topic(9, `${"Pricing ".repeat(40)}`, "", {
      facts: Array.from({ length: 5 }, (_, i) => ({ text: `Fact ${i} ${"word ".repeat(80)}`, source: "Doc", passage_id: i })),
    });
    const q = topicQuestion(t, wide);
    expect(q).not.toContain("\n");
    expect(q).not.toContain("Fact 3");
    expect(q.split(" | ")).toHaveLength(3);
    expect(q.length).toBeLessThan(120 + 3 * 220 + 200);
    // no facts and no takeaway: just the topic
    expect(topicQuestion(t, topic(9, "Pricing", "", { facts: [] }))).toBe("Tell me more about this topic from the meeting: Pricing.");
  });
});

describe("what the panel holds of the topics", () => {
  it("cleans a sheet with a takeaway and a topic id, and a list of topics that are over", () => {
    expect(cleanSheet({ now: "A", takeaway: "B", topic_id: 4, facts: [], earlier: [], generated_at: 5 })).toMatchObject({ now: "A", takeaway: "B", topic_id: 4 });
    // a sheet saved before topics had a takeaway or an id
    expect(cleanSheet({ now: "A", facts: [], earlier: [], generated_at: 5 })).toMatchObject({ takeaway: "", topic_id: 0 });
    expect(cleanHistory([{ now: "A", facts: [], earlier: [], generated_at: 1 }, null, { nope: 1 }, { now: "B", facts: [], earlier: [], generated_at: 1 }]).map((s) => s.now)).toEqual(["A", "B"]);
    expect(cleanHistory(undefined)).toEqual([]);
    expect(cleanHistory(Array.from({ length: 40 }, (_, i) => ({ now: `T${i}`, facts: [], earlier: [], generated_at: 1 })))).toHaveLength(30);
  });

  it("toggles a pin and forgets the pins and the topics when another meeting begins", async () => {
    useLiveBriefStore.setState({ meetingId: "m1", pinned: [], history: PAST, sheet: NOW });
    useLiveBriefStore.getState().togglePin(2);
    useLiveBriefStore.getState().togglePin(1);
    useLiveBriefStore.getState().togglePin(2);
    expect(useLiveBriefStore.getState().pinned).toEqual([1]);
    useLiveBriefStore.getState().reset();
    expect(useLiveBriefStore.getState()).toMatchObject({ pinned: [], history: [], sheet: null });
  });
});
