import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { ContextBar, ContextLayerInfo } from "../lib/types";
import { setLanguage } from "../i18n";
import { ContextWave } from "./ContextWave";
import { legendGroups, layoutContextBars } from "./contextLayout";

afterEach(async () => {
  cleanup();
  await act(async () => {
    await setLanguage("en");
  });
});

const bar = (id: string, layer: ContextBar["layer"], title: string, tokens: number, extra: Partial<ContextBar> = {}): ContextBar => ({
  id,
  layer,
  title,
  tokens,
  relevance: 0.5,
  pinned: false,
  included: true,
  ...extra,
});

/** Ten summaries of different sizes, a note, and a conversation: what a big workspace sends. */
const SUMMARIES = Array.from({ length: 10 }, (_, i) => bar(`meeting:r${i}`, "meetings", `Sync ${i}`, [900, 700, 500, 400, 300, 200, 90, 60, 40, 30][i]));
const BIG: ContextBar[] = [
  bar("instructions:workspace", "instructions", "Instructions", 50, { relevance: 1, pinned: true }),
  ...SUMMARIES,
  bar("document:d1", "documents", "Notes", 600),
  bar("conversation:chat", "conversation", "Conversation", 300, { relevance: 1 }),
];
const BIG_LAYERS: ContextLayerInfo[] = [
  { layer: "meetings", available: 347_000, sources: 63, searched: true },
  { layer: "documents", available: 600, sources: 1, searched: false },
  { layer: "folders", available: 90_000, sources: 12, searched: true },
];

const legendOf = (c: HTMLElement) => within(c.querySelector<HTMLElement>("[data-wave-legend]")!);
/** What the one hover of a legend entry says: hover it, read the bubble, move away. */
async function hoverText(user: ReturnType<typeof userEvent.setup>, el: HTMLElement): Promise<string> {
  await user.hover(el);
  const text = (await screen.findByRole("tooltip")).textContent ?? "";
  await user.unhover(el);
  await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
  return text;
}
const swatch = (li: HTMLElement) => li.querySelector("[data-legend-swatch]")?.getAttribute("data-legend-swatch");

describe("the meetings in the legend: summaries are sent, transcripts are searched", () => {
  it("when the workspace does not all fit: Meeting summaries (solid) under Always sent, Meeting transcripts (dotted) under Searched", () => {
    const { container } = render(<ContextWave bars={BIG} window={128000} budget={24000} layers={BIG_LAYERS} strategy="ladder" />);
    const legend = legendOf(container);
    const sent = legend.getByRole("list", { name: "Always sent" });
    const searched = legend.getByRole("list", { name: "Searched when you ask" });

    const summaries = within(sent).getByRole("button", { name: /^Meeting summaries/ });
    expect(summaries).toHaveTextContent("10 · 3.2k");
    expect(swatch(summaries.closest("li")!)).toBe("solid");

    const transcripts = within(searched).getByRole("button", { name: /^Meeting transcripts/ });
    expect(transcripts).toHaveTextContent("347k indexed");
    expect(swatch(transcripts.closest("li")!)).toBe("dotted");

    // a meeting is never listed as a bare "Meetings" row, and the summaries are not listed under Searched
    expect(legend.queryByRole("button", { name: /^Meetings/ })).toBeNull();
    expect(within(searched).queryByRole("button", { name: /^Meeting summaries/ })).toBeNull();
    expect(within(sent).queryByRole("button", { name: /^Meeting transcripts/ })).toBeNull();
  });

  it("when everything fits: the meetings are sent whole, under Always sent, and nothing about meetings is searched", () => {
    const whole = [bar("instructions:workspace", "instructions", "Instructions", 50, { relevance: 1 }), bar("meeting:a", "meetings", "Kickoff", 1200), bar("meeting:b", "meetings", "Review", 800)];
    const layers: ContextLayerInfo[] = [{ layer: "meetings", available: 2000, sources: 2, searched: false }];
    const { container } = render(<ContextWave bars={whole} window={128000} budget={24000} layers={layers} strategy="full" />);
    const legend = legendOf(container);
    const sent = legend.getByRole("list", { name: "Always sent" });
    const searched = legend.getByRole("list", { name: "Searched when you ask" });
    const meetings = within(sent).getByRole("button", { name: /^Meetings/ });
    expect(meetings).toHaveTextContent("2k");
    expect(swatch(meetings.closest("li")!)).toBe("solid");
    expect(within(searched).queryByRole("button", { name: /Meeting|Meetings/ })).toBeNull();
    expect(legend.queryByRole("button", { name: /^Meeting transcripts/ })).toBeNull();
    expect(legend.queryByRole("button", { name: /^Meeting summaries/ })).toBeNull();
  });

  it("lists the same entries in each case (the order the graph is drawn in)", () => {
    expect(legendGroups("ladder").sent.map((e) => e.key)).toEqual(["instructions", "summaries", "documents", "conversation"]);
    expect(legendGroups("ladder").searched.map((e) => e.key)).toEqual(["transcripts", "folders", "tools"]);
    expect(legendGroups("full").sent.map((e) => e.key)).toEqual(["instructions", "meetings", "documents", "conversation"]);
    expect(legendGroups("full").searched.map((e) => e.key)).toEqual(["folders", "tools"]);
  });

  it("names the summaries and transcripts in the list view too", async () => {
    const user = userEvent.setup();
    render(<ContextWave bars={BIG} window={128000} budget={24000} layers={BIG_LAYERS} strategy="ladder" />);
    await user.click(screen.getByRole("button", { name: "View as list" }));
    const table = screen.getByRole("table");
    expect(within(table).getAllByText("Meeting summary")).toHaveLength(10);
    const searched = screen.getByRole("list", { name: "Searched when you ask" });
    expect(within(searched).getByText(/Meeting transcripts: searched when you ask, 347k tokens indexed/)).toBeInTheDocument();
    expect(within(searched).queryByText(/^Meetings:/)).toBeNull();
  });
});

describe("the help on the meeting entries", () => {
  it("Meeting summaries says when they are sent and how to control them", async () => {
    const user = userEvent.setup();
    const { container } = render(<ContextWave bars={BIG} window={128000} budget={24000} layers={BIG_LAYERS} strategy="ladder" />);
    const help = await hoverText(user, within(legendOf(container).getByRole("list", { name: "Always sent" })).getByRole("button", { name: /^Meeting summaries/ }));
    expect(help).toMatch(/When everything fits, all of it is sent whole/);
    expect(help).toMatch(/instructions, memory, pinned items, small notes and the summary of each of your 10 newest meetings/);
    expect(help).toMatch(/older meeting whose transcript contains words from your question \(a keyword search on this PC, no AI\)/);
    expect(help).toMatch(/at most 30% of the space left/);
    expect(help).toMatch(/Pin a meeting to send its whole transcript, leave it out to skip it in this chat, or mark it private so it is never sent to AI on its own/);
    // plain words, no search-engine jargon
    expect(help).not.toMatch(/BM25|FTS|up to \d/);
  });

  it("Meeting transcripts says what is searched", async () => {
    const user = userEvent.setup();
    const { container } = render(<ContextWave bars={BIG} window={128000} budget={24000} layers={BIG_LAYERS} strategy="ladder" />);
    expect(await hoverText(user, within(legendOf(container).getByRole("list", { name: "Searched when you ask" })).getByRole("button", { name: /^Meeting transcripts/ }))).toMatch(/only the matching passages, which are short parts, are sent/);
  });

  it("is in German", async () => {
    await act(async () => {
      await setLanguage("de");
    });
    const user = userEvent.setup();
    const { container } = render(<ContextWave bars={BIG} window={128000} budget={24000} layers={BIG_LAYERS} strategy="ladder" />);
    const legend = legendOf(container);
    expect(legend.getByRole("button", { name: /^Meeting-Zusammenfassungen/ })).toHaveTextContent("10 · 3,2k");
    expect(legend.getByRole("button", { name: /^Meeting-Transkripte/ })).toHaveTextContent("347k indiziert");
    const help = await hoverText(user, legend.getByRole("button", { name: /^Meeting-Zusammenfassungen/ }));
    expect(help).toContain("die Zusammenfassung jedes Ihrer 10 neuesten Meetings");
    expect(help).toContain("Stichwortsuche auf diesem PC, ohne KI");
    expect(help).toContain("höchstens 30\u00a0% des verbleibenden Platzes");
    expect(help).toContain("als privat");
    expect(await hoverText(user, legend.getByRole("button", { name: /^Meeting-Transkripte/ }))).toContain("nur die passenden Stellen, also kurze Teile, werden gesendet");
  });

  it("is in Japanese", async () => {
    await act(async () => {
      await setLanguage("ja");
    });
    const user = userEvent.setup();
    const { container } = render(<ContextWave bars={BIG} window={128000} budget={24000} layers={BIG_LAYERS} strategy="ladder" />);
    const legend = legendOf(container);
    expect(legend.getByRole("button", { name: /^会議の要約/ })).toHaveTextContent("10 · 3.2k");
    expect(legend.getByRole("button", { name: /^会議の文字起こし/ })).toHaveTextContent("347k");
    const help = await hoverText(user, legend.getByRole("button", { name: /^会議の要約/ }));
    expect(help).toContain("新しい10件の会議それぞれの要約が付きます");
    expect(help).toContain("このPCでのキーワード検索で、AIは使いません");
    expect(help).toContain("残りの空きの30%まで");
    expect(await hoverText(user, legend.getByRole("button", { name: /^会議の文字起こし/ }))).toContain("合う部分、つまり短い抜粋だけが送られます");
  });
});

describe("one hover per legend entry", () => {
  it("has no extra (i) button next to an entry or a group name; the hover is on the label itself", () => {
    const { container } = render(<ContextWave bars={BIG} window={128000} budget={24000} layers={BIG_LAYERS} strategy="ladder" />);
    const legend = container.querySelector("[data-wave-legend]")!;
    expect(legend.querySelectorAll("[data-helptip]")).toHaveLength(0);
    expect(within(legend as HTMLElement).queryByRole("button", { name: /^About / })).toBeNull();
    // every entry button and every group name carries a hover
    for (const li of legend.querySelectorAll("[data-legend-entry]")) expect(li.querySelector("[data-has-tooltip]")).not.toBeNull();
    for (const g of legend.querySelectorAll("[data-legend-group]")) expect(g).toHaveAttribute("data-has-tooltip");
  });

  it("the group names say what is always sent and what is searched, on hover", async () => {
    const user = userEvent.setup();
    const { container } = render(<ContextWave bars={BIG} window={128000} budget={24000} layers={BIG_LAYERS} strategy="ladder" />);
    const sent = container.querySelector<HTMLElement>('[data-legend-group="sent"]')!;
    expect(await hoverText(user, sent)).toMatch(/Always sent.*Goes to the AI with every question/);
    const searched = container.querySelector<HTMLElement>('[data-legend-group="searched"]')!;
    expect(await hoverText(user, searched)).toMatch(/Searched when you ask.*matching passages/);
  });
});

describe("every bar says what it is, in plain words", () => {
  it("groups read '<n> meeting summaries' and '<n> documents', never 'smaller items'", () => {
    const small = [
      bar("document:a", "documents", "A", 150),
      bar("document:b", "documents", "B", 220),
      bar("document:c", "documents", "C", 218),
      ...SUMMARIES,
    ];
    // a narrow strip: most of these are thin, so they fold into groups
    render(<ContextWave bars={small} window={128000} budget={24000} strategy="ladder" height={22} />);
    const labels = within(screen.getByRole("group", { name: /Context graph/ }))
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label") ?? "");
    expect(labels.length).toBeGreaterThan(0);
    for (const l of labels) expect(l).not.toMatch(/smaller/i);
    expect(labels.some((l) => /^\d+ meeting summaries, [\d,]+ tokens$/.test(l))).toBe(true);
    expect(labels.some((l) => /^3 documents, 588 tokens$/.test(l))).toBe(true);
  });

  it("a single summary is a 'Meeting summary' with its name; a single whole meeting is a 'Meeting'", () => {
    const { rerender } = render(<ContextWave bars={[bar("meeting:a", "meetings", "Kickoff", 3000)]} window={128000} budget={24000} strategy="ladder" />);
    expect(screen.getByRole("button", { name: "Meeting summary: Kickoff, 3,000 tokens, relevance 50 percent" })).toBeInTheDocument();
    rerender(<ContextWave bars={[bar("meeting:a", "meetings", "Kickoff", 3000)]} window={128000} budget={24000} strategy="full" />);
    expect(screen.getByRole("button", { name: "Meetings: Kickoff, 3,000 tokens, relevance 50 percent" })).toBeInTheDocument();
  });

  it("every bar, in a strip as thin as the one over the question box, has a tooltip on hover and on focus", async () => {
    const user = userEvent.setup();
    // Meetings with a thin one between two groups: it used to be left alone at 2 px, with nothing to point at.
    const bars = [
      bar("instructions:workspace", "instructions", "Instructions", 3, { relevance: 1 }),
      ...SUMMARIES,
      bar("meeting:r10", "meetings", "Weekly sync 5", 28),
      bar("meeting:r11", "meetings", "Weekly sync 2", 420),
      bar("document:a", "documents", "Notes", 640),
      bar("conversation:chat", "conversation", "Conversation", 360, { relevance: 1 }),
    ];
    render(<ContextWave bars={bars} window={128000} budget={24000} strategy="ladder" height={22} className="w-[380px]" />);
    const buttons = within(screen.getByRole("group", { name: /Context graph/ })).getAllByRole("button");
    for (const b of buttons) {
      act(() => b.focus());
      const tip = await screen.findByRole("tooltip");
      expect(tip.textContent).toBe(b.getAttribute("aria-label"));
      act(() => b.blur());
    }
    await user.hover(buttons[1]);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(buttons[1].getAttribute("aria-label")!);
  });
});

describe("thin bars are folded into the group before them", () => {
  const meetings = (sizes: number[]) => sizes.map((n, i) => bar(`meeting:${i}`, "meetings", `M${i}`, n));

  it("leaves no run of a few strokes on its own between two groups of the same layer", () => {
    // many thin summaries, one thin one left over, then a wide one: the leftover must join the group before it
    const l = layoutContextBars(meetings([...Array(15).fill(30), 28, 420]), { budget: 24000, widthPx: 380, minBarPx: 6 });
    const m = l.segments.filter((s) => s.layer === "meetings");
    for (const s of m) expect(s.w).toBeGreaterThanOrEqual(6 - 1e-6);
    expect(m.reduce((n, s) => n + s.count, 0)).toBe(17);
    expect(m.find((s) => s.count === 1)?.id).toBe("meeting:16");
  });

  it("thin bars before the first wide one of a layer join it", () => {
    const l = layoutContextBars(meetings([5, 5, 2000]), { budget: 24000, widthPx: 380, minBarPx: 6 });
    expect(l.segments).toHaveLength(1);
    expect(l.segments[0].count).toBe(3);
  });
});
