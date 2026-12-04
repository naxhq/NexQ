// The context graphic says what the backend really sends (src-tauri/src/workspace_search/context_plan.rs):
// the estimate before a chat follows its rules, says it is an estimate, and the legend text matches.
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

import { loadAllNamespaces, setLanguage } from "../i18n";
import { ContextMeter } from "./ContextMeter";
import { ContextPanel } from "./chat/ContextPanel";
import { ESTIMATE_BUDGET, INSTRUCTIONS_TOKEN_CAP, MEMORY_TOKEN_CAP, contextReportFor, estimateTokens, libraryContext } from "./contextEstimate";
import { resetContextBudgetForTests, useContextReport } from "./useContextReport";
import { resetWorkspaceChatForTests, writeWaveOpen } from "../stores/workspaceChatStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { useMemoryStore } from "../memory/memoryStore";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import type { ContextReport, MemoryItem, WorkspaceItem } from "../lib/types";
import { detailOf, item, mockBackend, seedWorkspaces, ws } from "./testUtils";

const mem = (id: string, title: string, text: string, status: MemoryItem["status"] = "saved") => ({ id, title, text, status }) as MemoryItem;
const pin = (ref_id: string, tokens: number) => item({ ref_id, name: `${ref_id}.md`, tokens, pinned: true });
const doc = (ref_id: string, tokens: number) => item({ ref_id, name: `${ref_id}.md`, tokens });
/** A folder too big to fit anywhere: forces the ladder (searched) rules. */
const HUGE = item({ kind: "folder", ref_id: "huge", name: "C:/Work/Huge", tokens: 1_200_000 });
const tokensOf = (bars: { id: string; tokens: number }[], id: string) => bars.find((b) => b.id === id)?.tokens;

describe("estimateTokens is the backend's text_kit::estimate_tokens", () => {
  it("counts a quarter of a token per character, rounded up", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("abcd")).toBe(1);
    expect(estimateTokens("abcde")).toBe(2);
    expect(estimateTokens("x".repeat(400))).toBe(100);
  });

  it("counts Chinese and Japanese at 1.5 characters per token", () => {
    expect(estimateTokens("你好")).toBe(2); // ceil(2 / 1.5)
    expect(estimateTokens("你".repeat(300))).toBe(200);
    expect(estimateTokens("日本語のテキストです")).toBe(7); // ceil(10 / 1.5): kanji and kana both count
    expect(estimateTokens("ab你好")).toBe(2); // ceil(2 / 4 + 2 / 1.5)
    expect(estimateTokens("ｱｲｳ")).toBe(2); // half-width katakana is in the range too
  });

  it("counts characters, not UTF-16 units", () => {
    expect(estimateTokens("😀".repeat(5))).toBe(2); // 5 characters, not 10 units
    expect(estimateTokens("𠀀")).toBe(1); // CJK extension B, one character at 1.5 per token
  });

  it("is used for the instructions, the memory and the notes, so Chinese text is not counted as English", () => {
    const zh = libraryContext({ instructions: "你".repeat(300), items: [] });
    expect(tokensOf(zh.bars, "instructions:workspace")).toBe(200);
    const en = libraryContext({ instructions: "a".repeat(300), items: [] });
    expect(tokensOf(en.bars, "instructions:workspace")).toBe(75);
    const point = libraryContext({ instructions: "", items: [], points: [{ id: "p", title: "T", plain_text: "会".repeat(150), in_context: true }] as never });
    expect(tokensOf(point.bars, "talking_point:p")).toBe(100 + 24);
  });
});

describe("the instruction and memory caps", () => {
  it("cuts the instructions at 4,000 tokens and says so", () => {
    const { bars, notices } = libraryContext({ instructions: "x".repeat(40_000), items: [] });
    expect(tokensOf(bars, "instructions:workspace")).toBe(INSTRUCTIONS_TOKEN_CAP);
    expect(notices).toEqual(["The workspace instructions are long; the end would be cut after 4,000 tokens."]);
    expect(libraryContext({ instructions: "x".repeat(16_000), items: [] }).notices).toEqual([]); // exactly 4,000: no cut
  });

  it("keeps saved memory to 1,500 tokens, in order, and still takes a small one after one that does not fit", () => {
    const big = (n: number) => "m".repeat(n);
    const { bars, notices } = libraryContext({
      instructions: "",
      items: [],
      memory: [mem("a", "A", big(4_600)), mem("b", "B", big(4_600)), mem("c", "C", "short"), mem("d", "D", "ignored", "suggested")],
    });
    const memory = bars.filter((b) => b.kind === "memory");
    expect(memory.map((b) => b.id)).toEqual(["memory:a", "memory:c"]); // b did not fit, c did
    expect(memory[0].tokens).toBe(estimateTokens(`- A: ${big(4_600)}`) + 1);
    expect(memory.reduce((n, b) => n + b.tokens, 0)).toBeLessThanOrEqual(MEMORY_TOKEN_CAP);
    expect(notices).toEqual(["Saved memory is limited to 1,500 tokens. Some of it would be left out."]);
  });

  it("counts a memory line the way the prompt writes it (the label cleaned, the text trimmed, one token for the newline)", () => {
    const { bars } = libraryContext({ instructions: "", items: [], memory: [mem("a", ' "Budget"\n2026 ', "  text  ")] });
    expect(bars[0].tokens).toBe(estimateTokens("- Budget 2026: text") + 1);
  });
});

describe("pinned files have a quarter of the budget of their own", () => {
  // budget 24,000: the whole-file share is 4,800 and the pinned share 6,000
  it("sends a pin over the whole-file share (a fifth) whole, and the share is still there for the rest", () => {
    const { bars, notices } = libraryContext({ instructions: "", items: [pin("p", 5_500), doc("small", 4_000), HUGE] }, ESTIMATE_BUDGET);
    expect(tokensOf(bars, "document:p")).toBe(5_500 + 24); // over 20%, under 25%: whole
    expect(tokensOf(bars, "document:small")).toBe(4_000 + 24); // 4,024 of the 4,800 share: the pin did not use it
    expect(notices).toEqual([]);
  });

  it("shortens the first pin that passes a quarter, and leaves the next ones out", () => {
    const { bars, notices } = libraryContext({ instructions: "", items: [pin("big", 7_000), pin("next", 100), HUGE] }, ESTIMATE_BUDGET);
    expect(tokensOf(bars, "document:big")).toBe(6_000); // the share, wrapper included
    const next = bars.find((b) => b.id === "document:next");
    expect(next).toMatchObject({ included: false, tokens: 0, pinned: true });
    expect(notices).toEqual(["Pinned items may use a quarter of the budget. Some would be shortened or left out."]);
  });

  it("leaves out a second pin that does not fit after the first went in whole", () => {
    const { bars } = libraryContext({ instructions: "", items: [pin("a", 3_000), pin("b", 3_000), HUGE] }, ESTIMATE_BUDGET);
    expect(tokensOf(bars, "document:a")).toBe(3_024);
    expect(bars.find((b) => b.id === "document:b")?.included).toBe(false);
  });

  it("takes the pins out of the room the whole-file share can use", () => {
    // 24,000 budget, a 6,000 pin: the fixed parts are 6,000 + 124, the share still 4,800
    const { bars } = libraryContext({ instructions: "", items: [pin("p", 5_976), doc("a", 4_776), HUGE] }, ESTIMATE_BUDGET);
    expect(tokensOf(bars, "document:p")).toBe(6_000);
    expect(tokensOf(bars, "document:a")).toBe(4_800); // exactly the share
  });
});

describe("the whole-file share is a fifth, or what the fixed parts leave", () => {
  it("sends smallest first up to a fifth of the budget", () => {
    const { bars } = libraryContext({ instructions: "", items: [doc("c", 3_000), doc("a", 1_000), doc("b", 2_000), HUGE] }, ESTIMATE_BUDGET);
    // 1,024 + 2,024 = 3,048; adding 3,024 would pass 4,800
    expect(bars.filter((b) => b.layer === "documents").map((b) => b.id)).toEqual(["document:a", "document:b"]);
  });

  it("never passes what the instructions, memory and pins leave of the budget", () => {
    // budget 5,000: instructions 4,000 and the 124 of framing leave 876, less than a fifth (1,000)
    const text = "x".repeat(16_000);
    const fits = libraryContext({ instructions: text, items: [doc("a", 850), HUGE] }, 5_000);
    expect(tokensOf(fits.bars, "document:a")).toBe(874); // 874 <= 876
    const over = libraryContext({ instructions: text, items: [doc("a", 860), HUGE] }, 5_000);
    expect(tokensOf(over.bars, "document:a")).toBeUndefined(); // 884 would fit a fifth, but not the room that is left
  });
});

describe("when everything fits, all of it is sent whole", () => {
  const folder = item({ kind: "folder", ref_id: "f", name: "C:/Work/Notes", tokens: 2_000 });

  it("sends the notes and folders whole, and nothing is searched", () => {
    const lib = libraryContext({ instructions: "x".repeat(400), items: [doc("a", 1_000), folder] }, ESTIMATE_BUDGET);
    expect(lib.strategy).toBe("full");
    expect(tokensOf(lib.bars, "document:a")).toBe(1_024);
    expect(tokensOf(lib.bars, "folder:f")).toBe(2_024);
    expect(lib.layers.map((l) => [l.layer, l.searched])).toEqual([
      ["documents", false],
      ["folders", false],
    ]);
    const report = contextReportFor(null, lib, { budget: ESTIMATE_BUDGET, window: 128_000 });
    expect(report.used).toBe(100 + 1_024 + 2_024);
    expect(report.strategy).toBe("full");
  });

  it("is a ladder as soon as the folder passes the room left", () => {
    const lib = libraryContext({ instructions: "", items: [doc("a", 1_000), { ...folder, tokens: 23_000 }] }, ESTIMATE_BUDGET);
    expect(lib.strategy).toBe("ladder");
    expect(lib.bars.map((b) => b.id)).toEqual(["document:a"]);
    expect(lib.layers.find((l) => l.layer === "folders")?.searched).toBe(true);
  });

  it("is never claimed for a workspace with meetings (their transcripts are not measured until a question), unless this chat leaves them out", () => {
    const withMeetings = libraryContext({ instructions: "", items: [doc("a", 1_000)], meetings: 2 }, ESTIMATE_BUDGET);
    expect(withMeetings.strategy).toBe("ladder");
    const without = libraryContext({ instructions: "", items: [doc("a", 1_000)], meetings: 2, meetingsOn: false }, ESTIMATE_BUDGET);
    expect(without.strategy).toBe("full");
    expect(without.layers.some((l) => l.layer === "meetings")).toBe(false);
  });

  it("counts the pinned files in the room: a pin plus a note that no longer fits is a ladder", () => {
    const lib = libraryContext({ instructions: "", items: [pin("p", 6_000), doc("a", 18_000)] }, ESTIMATE_BUDGET);
    expect(lib.strategy).toBe("ladder"); // 6,024 + 124 + 18,024 > 24,000
  });
});

describe("the meetings of the library estimate", () => {
  it("count the meetings only: the summary sizes come from the backend's own preview, so the estimate never guesses a number of summaries", () => {
    const many = libraryContext({ instructions: "", items: [HUGE], meetings: 25 });
    expect(many.layers.find((l) => l.layer === "meetings")).toEqual({ layer: "meetings", available: 0, sources: 25, searched: true });
    const few = libraryContext({ instructions: "", items: [HUGE], meetings: 3 });
    expect(few.layers.find((l) => l.layer === "meetings")).toMatchObject({ sources: 3 });
    expect(few.layers.find((l) => l.layer === "meetings")).not.toHaveProperty("summaries");
    expect(libraryContext({ instructions: "", items: [HUGE], meetings: 0 }).layers.some((l) => l.layer === "meetings")).toBe(false);
  });
});

// ---- on screen --------------------------------------------------------------------------------------

const ACME = ws({ id: "acme", name: "Acme", is_default: false, meeting_count: 25 });
const NOTE = item({ workspace_id: "acme", ref_id: "n1", name: "Pricing notes", detail: "note", tokens: 640 });
const FOLDER = item({ workspace_id: "acme", kind: "folder", ref_id: "f1", name: "C:/Work/Contracts", tokens: 1_200_000 });
const REPORT: ContextReport = {
  strategy: "ladder",
  depth: "balanced",
  budget: 60_000,
  window: 200_000,
  used: 3_050,
  omitted: 0,
  notices: [],
  estimate: false,
  bars: [{ id: "document:n1", layer: "documents", title: "Pricing notes", tokens: 664, relevance: 0.6, pinned: false, included: true }],
  layers: [{ layer: "meetings", available: 9_400, sources: 25, searched: true }],
};
const chat = { id: "c1", workspace_id: "acme", title: "t", provider: null, model: null, effort: null, depth: "balanced", include_meetings: true, condensed_upto: null, created_at: 1, updated_at: 1 };

/** Ten summaries of different sizes, as the backend's preview names them (`preview_workspace_context`). */
const SUMMARY_BARS = [900, 700, 500, 400, 300, 200, 90, 60, 40, 30].map((tokens, i) => ({
  id: `meeting:m${i}`,
  layer: "meetings" as const,
  title: `Sync ${i}`,
  tokens,
  relevance: 0.5,
  pinned: false,
  included: true,
  why: "recent" as const,
}));
const PREVIEW: ContextReport = { ...REPORT, estimate: true, used: 3_220 + 664, bars: [...REPORT.bars, ...SUMMARY_BARS] };

function setup(items: WorkspaceItem[], opts: { chat?: ContextReport; preview?: ContextReport } = {}) {
  seedWorkspaces([ACME], "acme");
  useWorkspaceStore.setState({ details: { acme: detailOf(ACME, items, "x".repeat(400)) } });
  return mockBackend({
    list_workspace_chats: opts.chat ? [chat] : [],
    preview_chat_context: opts.chat ?? REPORT,
    ...(opts.preview ? { preview_workspace_context: opts.preview } : {}),
    get_context_budget: { depth: "balanced", budget: 24_000, window: 128_000 },
    list_memory: [],
    list_talking_points: [],
  });
}

beforeEach(async () => {
  localStorage.clear();
  resetWorkspaceChatForTests();
  resetContextBudgetForTests();
  useMemoryStore.setState({ byWorkspace: {}, loadError: {}, suggest: {} });
  await loadAllNamespaces();
});
afterEach(async () => {
  cleanup();
  await act(async () => {
    await setLanguage("en");
  });
});

const legend = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-wave-legend]")!;

describe("the pre-chat numbers say they are an estimate", () => {
  it("labels the Library panel's summary, with hover help that explains it", async () => {
    setup([NOTE, FOLDER]);
    const { container } = render(<ContextMeter workspaceId="acme" />);
    expect(await screen.findByText("About 764 of 24k tokens (estimate)")).toBeInTheDocument();
    const help = screen.getByRole("button", { name: "About Estimate" });
    await userEvent.click(help);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/first estimate from what the workspace holds, shown until the real numbers arrive/);
    expect(screen.getByRole("tooltip")).toHaveTextContent(/leaves out meeting summaries and transcripts and the question itself/);
    expectHelpOnEveryControl(container, { ignore: '[role="group"] *' });
  });

  it("labels the strip over the question box (and its aria label), with the same help", async () => {
    setup([NOTE, FOLDER]);
    writeWaveOpen(false);
    function Panel() {
      const report = useContextReport("acme", null, true);
      return <ContextPanel report={report} subject="estimate" estimating={false} failed={false} workspaceId="acme" chatId={null} excluded={[]} itemPrefs={[]} openers={{}} />;
    }
    render(<Panel />);
    expect(await screen.findByLabelText("What the next answer will see: About 764 of 24k (estimate)")).toBeInTheDocument();
    const helps = screen.getAllByRole("button", { name: "About Estimate" });
    await userEvent.click(helps[0]);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/until you ask your first question/);
  });

  it("is not there once a question has been asked: the chat's own numbers are exact", async () => {
    setup([NOTE, FOLDER], { chat: REPORT });
    render(<ContextMeter workspaceId="acme" />);
    expect(await screen.findByText("Using 3.1k of 60k tokens")).toBeInTheDocument();
    expect(screen.queryByText(/estimate/)).toBeNull();
    expect(screen.queryByRole("button", { name: "About Estimate" })).toBeNull();
  });

  it("is there when the backend's own preview is still an estimate", async () => {
    setup([NOTE], { chat: { ...REPORT, estimate: true } });
    render(<ContextMeter workspaceId="acme" />);
    expect(await screen.findByText("About 3.1k of 60k tokens (estimate)")).toBeInTheDocument();
  });
});

describe("the legend says what is really sent", () => {
  it("names the summaries (always sent) and the transcripts (searched) as two entries before the first question, with the real count and tokens from the backend's preview", async () => {
    setup([NOTE, FOLDER], { preview: PREVIEW });
    const { container } = render(<ContextMeter workspaceId="acme" />);
    await waitFor(() => expect(within(legend(container)).getByRole("button", { name: /^Meeting summaries/ })).toHaveTextContent("10 · 3.2k"));
    expect(within(legend(container)).getByRole("button", { name: /^Meeting transcripts/ })).toHaveTextContent("9.4k indexed");
    expect(legend(container).textContent).not.toMatch(/up to/i);
  });

  it("asks the backend for the preview of the open workspace, and says the meetings only as a count while it loads or fails", async () => {
    const backend = setup([NOTE, FOLDER]);
    const { container } = render(<ContextMeter workspaceId="acme" />);
    await screen.findByText(/About 764/);
    expect(backend.called("preview_workspace_context")[0]?.args).toMatchObject({ workspaceId: "acme", depth: "balanced" });
    expect(within(legend(container)).getByRole("button", { name: /^Meeting summaries/ })).toHaveTextContent("25 meetings");
    expect(legend(container).textContent).not.toMatch(/up to/i);
  });

  it("explains it in the group help: summaries when it does not all fit, searched passages, everything whole when it fits", async () => {
    setup([NOTE, FOLDER]);
    const { container } = render(<ContextMeter workspaceId="acme" />);
    await screen.findByText(/About 764/);
    await userEvent.click(within(legend(container)).getByRole("button", { name: "About Always sent" }));
    const sent = (await screen.findByRole("tooltip")).textContent ?? "";
    expect(sent).toMatch(/the summary of each of the 10 newest meetings and of older meetings that match the question \(a meeting without a summary sends a short extract of its transcript\)/);
    expect(sent).toMatch(/When everything fits the token budget, all of it is sent whole, transcripts included/);
    await userEvent.click(within(legend(container)).getByRole("button", { name: "About Searched when you ask" }));
    const searched = (await screen.findByRole("tooltip")).textContent ?? "";
    expect(searched).toMatch(/matching passages \(short parts\) of meeting transcripts, folders and larger notes and files are found for each question, and only those are sent/);
  });

  it("is in German: the Zusammenfassungen of the 10 newest meetings, whole transcripts when everything fits", async () => {
    await act(async () => {
      await setLanguage("de");
    });
    setup([NOTE, FOLDER]);
    const { container } = render(<ContextMeter workspaceId="acme" />);
    await screen.findByText(/Etwa 764 von 24k Tokens \(Schätzung\)/);
    expect(within(legend(container)).getByRole("button", { name: /^Meeting-Zusammenfassungen/ })).toHaveTextContent("25 Meetings");
    expect(within(legend(container)).getByRole("button", { name: /^Meeting-Transkripte/ })).toHaveTextContent("25 Meetings");
    await userEvent.click(within(legend(container)).getByRole("button", { name: "Über Immer gesendet" }));
    const sent = (await screen.findByRole("tooltip")).textContent ?? "";
    expect(sent).toContain("die Zusammenfassung jedes der 10 neuesten Meetings");
    expect(sent).toContain("wird alles ganz gesendet, auch die Transkripte");
    await userEvent.click(within(legend(container)).getByRole("button", { name: "Über Wird bei Ihrer Frage durchsucht" }));
    const searched = (await screen.findByRole("tooltip")).textContent ?? "";
    expect(searched).toContain("passende Stellen (kurze Teile) aus Meeting-Transkripten, Ordnern sowie größeren Notizen und Dateien gefunden");
    await userEvent.click(screen.getAllByRole("button", { name: "Über Schätzung" })[0]);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/bis die echten Zahlen da sind/);
  });

  it("is in Japanese: the 要約 of the 10 newest meetings, whole transcripts when everything fits", async () => {
    await act(async () => {
      await setLanguage("ja");
    });
    setup([NOTE, FOLDER]);
    const { container } = render(<ContextMeter workspaceId="acme" />);
    await screen.findByText(/24kトークン中およそ764トークン（見積もり）/);
    expect(within(legend(container)).getByRole("button", { name: /^会議の要約(?!について)/ })).toHaveTextContent("25件の会議");
    expect(within(legend(container)).getByRole("button", { name: /^会議の文字起こし(?!について)/ })).toHaveTextContent("25件の会議");
    await userEvent.click(within(legend(container)).getByRole("button", { name: "常に送信について" }));
    const sent = (await screen.findByRole("tooltip")).textContent ?? "";
    expect(sent).toContain("新しい10件の会議と、質問に合う古い会議それぞれの要約");
    expect(sent).toContain("文字起こしを含めてすべてまるごと送られます");
    await userEvent.click(within(legend(container)).getByRole("button", { name: "質問時に検索について" }));
    const searched = (await screen.findByRole("tooltip")).textContent ?? "";
    expect(searched).toContain("会議の文字起こし、フォルダー、大きめのノートやファイルから質問に合う部分（短い抜粋）が質問のたびに見つけられ");
    await userEvent.click(screen.getAllByRole("button", { name: "見積もりについて" })[0]);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/実際の数が届くまで/);
  });
});

describe("meetings kept out of AI", () => {
  const withPrivate: ContextReport = { ...PREVIEW, private_meetings: [{ id: "mp", title: "Salary talk" }, { id: "mq", title: "Board call" }] };

  it("are named under the legend with a lock line, with hover help, and never as bars", async () => {
    setup([NOTE, FOLDER], { preview: withPrivate });
    const { container } = render(<ContextMeter workspaceId="acme" />);
    const line = await waitFor(() => {
      const el = container.querySelector<HTMLElement>("[data-private-meetings]");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(line).toHaveTextContent("2 meetings kept out of AI");
    await userEvent.click(within(line).getByRole("button", { name: "About Kept out of AI" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/never sent to AI on its own\. If you start something that needs AI, NexQ asks first/);
    expect(container.textContent).not.toContain("Salary talk");
  });

  it("are not shown when no meeting is private", async () => {
    setup([NOTE, FOLDER], { preview: PREVIEW });
    const { container } = render(<ContextMeter workspaceId="acme" />);
    await waitFor(() => expect(within(legend(container)).getByRole("button", { name: /^Meeting summaries/ })).toHaveTextContent("10 · 3.2k"));
    expect(container.querySelector("[data-private-meetings]")).toBeNull();
  });

  it("are named in German too", async () => {
    await act(async () => {
      await setLanguage("de");
    });
    setup([NOTE, FOLDER], { preview: withPrivate });
    const { container } = render(<ContextMeter workspaceId="acme" />);
    await waitFor(() => expect(container.querySelector("[data-private-meetings]")).toHaveTextContent("2 Meetings von der KI ferngehalten"));
  });
});
