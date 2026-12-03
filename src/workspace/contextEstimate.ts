import i18n, { formatNumber } from "../i18n";
import type { ContextBar, ContextLayerInfo, ContextReport, MemoryItem, TalkingPoint, WorkspaceItem } from "../lib/types";

/** Used only until the backend has said what the default model gets (or when it cannot). */
export const ESTIMATE_BUDGET = 24_000;
export const ESTIMATE_WINDOW = 128_000;

// The backend's rules (src-tauri/src/workspace_search/context_plan.rs) are the one source of truth.
/** The workspace instructions are cut after this many tokens (`INSTRUCTIONS_TOKEN_CAP`). */
export const INSTRUCTIONS_TOKEN_CAP = 4_000;
/** Saved memory is limited to this many tokens (`MEMORY_TOKEN_CAP`). */
export const MEMORY_TOKEN_CAP = 1_500;
/** Pinned items get their own share of the budget, outside the whole-file share (`PINNED_SHARE`). */
export const PINNED_SHARE = 0.25;
/** Small notes and files sent whole before searching: a share of the budget (`WHOLE_SHARE`). */
export const WHOLE_SHARE = 0.2;
/** The newest meetings whose recap goes with every question when the workspace does not all fit (`RECENT_CARDS`). */
export const RECENT_RECAPS = 10;
/** The small wrapper around every piece of material (`WRAP_OVERHEAD_TOKENS`). */
export const WRAP_OVERHEAD_TOKENS = 24;
/** The prompt's fixed framing, and the least a question takes (`fixed_core`, `question_tokens`). */
const FRAMING_TOKENS = 120;
const QUESTION_MIN_TOKENS = 4;

/** The characters the backend counts at 1.5 per token (`text_kit::is_cjk`). */
function isCjk(code: number): boolean {
  return (
    (code >= 0x3040 && code <= 0x30ff) ||
    (code >= 0x31f0 && code <= 0x31ff) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff66 && code <= 0xff9f) ||
    (code >= 0x20000 && code <= 0x2fa1f)
  );
}

/**
 * `text_kit::estimate_tokens`, exactly: a quarter of a token per character, two thirds of a token per
 * CJK character (1.5 characters per token), rounded up. Characters are counted as the backend counts them
 * (code points, not UTF-16 units).
 */
export function estimateTokens(text: string): number {
  let cjk = 0;
  let other = 0;
  for (const ch of text) {
    if (isCjk(ch.codePointAt(0) ?? 0)) cjk += 1;
    else other += 1;
  }
  return Math.ceil(other / 4 + cjk / 1.5);
}

/** The label a memory line carries in the prompt (`clean_label`): no quotes or control characters, on one line. */
const cleanLabel = (s: string) =>
  Array.from(s, (c) => (c === '"' || /\p{Cc}/u.test(c) ? " " : c))
    .join("")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");

const usable = (i: WorkspaceItem) => i.status !== "missing" && i.status !== "off" && i.status !== "error";

/** What the library holds, as the estimate reads it. */
export interface LibraryInputs {
  instructions: string;
  items: readonly WorkspaceItem[];
  /** Saved memory (suggestions and dismissed items are not sent). */
  memory?: readonly MemoryItem[];
  /** Notes written for meetings; the ones marked "use as AI context" are sent. */
  points?: readonly TalkingPoint[];
  /** Meetings of this workspace. */
  meetings?: number;
  /** false when this chat leaves meetings out. */
  meetingsOn?: boolean;
}

export interface LibraryContext {
  bars: ContextBar[];
  layers: ContextLayerInfo[];
  /** "full" when everything in the library goes in whole, otherwise "ladder". */
  strategy: "full" | "ladder";
  /** The limits that would cut something (pins, memory, instructions), in words. */
  notices: string[];
}

interface Doc {
  kind: "document" | "talking_point";
  tokens: number;
  bar: ContextBar;
  whole?: boolean;
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * What a question would carry from the library alone, before any chat exists. It follows the backend's
 * rules (`build_context`), without the question and without the size of the meetings:
 *
 * - Instructions (cut at 4,000 tokens) and saved memory (at most 1,500) always go.
 * - Pinned files have a quarter of the budget of their own, outside the whole-file share: the first that
 *   does not fit whole is shortened, the others are left out.
 * - When the notes, files and folders all fit what is left, all of it goes whole. A workspace with meetings
 *   is never shown as fitting: their transcripts are not measured until a question is asked.
 * - Otherwise small notes and files go whole, smallest first, up to a fifth of the budget (or what the
 *   fixed parts leave), the recaps of the 10 newest meetings go too, and the rest is searched for the
 *   question: transcripts, folders and larger files.
 * - The conversation is empty until there is one.
 *
 * A chat's own report replaces the bars and the numbers (see `contextReportFor`), never the structure.
 */
export function libraryContext(inp: LibraryInputs, budget: number = ESTIMATE_BUDGET): LibraryContext {
  const bars: ContextBar[] = [];
  const notices: string[] = [];

  // 1. instructions
  const instrFull = estimateTokens(inp.instructions.trim());
  const instr = Math.min(instrFull, INSTRUCTIONS_TOKEN_CAP);
  if (instr > 0) {
    bars.push({ id: "instructions:workspace", kind: "instructions", ref_id: "workspace", layer: "instructions", title: i18n.t("workspace:contextMeter.instructionsBar"), tokens: instr, relevance: 1, pinned: true, included: true });
  }
  if (instrFull > INSTRUCTIONS_TOKEN_CAP) notices.push(i18n.t("workspace:contextMeter.noticeInstructions", { tokens: formatNumber(INSTRUCTIONS_TOKEN_CAP) }));

  // 2. memory, in order, at most 1,500 tokens (one that does not fit is left out)
  let memoryTokens = 0;
  let memoryCut = false;
  for (const m of inp.memory ?? []) {
    if (m.status !== "saved") continue;
    const tokens = estimateTokens(`- ${cleanLabel(m.title)}: ${m.text.trim()}`) + 1;
    if (memoryTokens + tokens > MEMORY_TOKEN_CAP) {
      memoryCut = true;
      continue;
    }
    memoryTokens += tokens;
    bars.push({ id: `memory:${m.id}`, kind: "memory", ref_id: m.id, layer: "instructions", title: m.title, tokens, relevance: 1, pinned: false, included: true });
  }
  if (memoryCut) notices.push(i18n.t("workspace:contextMeter.noticeMemory", { tokens: formatNumber(MEMORY_TOKEN_CAP) }));

  // 3. pinned files: a quarter of the budget of their own
  const documents: Doc[] = [];
  for (const i of inp.items) {
    if (i.kind !== "document" || !usable(i) || !i.tokens) continue;
    documents.push({ kind: "document", tokens: i.tokens, bar: { id: `document:${i.ref_id}`, kind: "document", ref_id: i.ref_id, layer: "documents", title: i.label?.trim() || i.name, tokens: i.tokens, relevance: 0.6, pinned: i.pinned, included: true } });
  }
  for (const p of inp.points ?? []) {
    const tokens = estimateTokens(p.plain_text);
    if (p.in_context && tokens > 0) {
      documents.push({ kind: "talking_point", tokens, bar: { id: `talking_point:${p.id}`, kind: "talking_point", ref_id: p.id, layer: "documents", title: p.title, tokens, relevance: 0.6, pinned: false, included: true } });
    }
  }
  const pinnedCap = Math.floor(budget * PINNED_SHARE);
  let pinnedUsed = 0;
  let pinnedIn = 0;
  let pinnedCut = false;
  for (const d of documents.filter((x) => x.bar.pinned)) {
    const full = d.tokens + WRAP_OVERHEAD_TOKENS;
    if (pinnedUsed + full <= pinnedCap) {
      pinnedUsed += full;
      pinnedIn += 1;
      bars.push({ ...d.bar, tokens: full });
    } else if (pinnedIn === 0 && pinnedCap > WRAP_OVERHEAD_TOKENS * 2) {
      // the first one that does not fit is shortened to what the share leaves
      pinnedUsed += pinnedCap;
      pinnedIn += 1;
      pinnedCut = true;
      bars.push({ ...d.bar, tokens: pinnedCap });
    } else {
      pinnedCut = true;
      bars.push({ ...d.bar, tokens: 0, included: false });
    }
  }
  if (pinnedCut) notices.push(i18n.t("workspace:contextMeter.noticePins"));

  const fixedCore = instr + memoryTokens + pinnedUsed + QUESTION_MIN_TOKENS + FRAMING_TOKENS;
  const rest = documents.filter((d) => !d.bar.pinned);
  const folders = inp.items.filter((i) => i.kind === "folder" && usable(i));
  const folderBars: ContextBar[] = folders
    .filter((f) => (f.tokens ?? 0) > 0)
    .map((f) => ({ id: `folder:${f.ref_id}`, kind: "folder", ref_id: f.ref_id, layer: "folders", title: f.label?.trim() || f.name, tokens: f.tokens ?? 0, relevance: 0.6, pinned: false, included: true }));
  const meetingsInScope = inp.meetingsOn !== false ? Math.max(inp.meetings ?? 0, 0) : 0;

  // 4. everything fits: all of it goes whole (never shown with meetings: their transcripts are not measured yet)
  const materialFull = [...rest.map((d) => d.tokens), ...folderBars.map((b) => b.tokens)].reduce((n, t) => n + t + WRAP_OVERHEAD_TOKENS, 0);
  const fits = rest.length + folderBars.length > 0 && meetingsInScope === 0 && fixedCore + materialFull <= budget;

  if (fits) {
    for (const d of rest) bars.push({ ...d.bar, tokens: d.tokens + WRAP_OVERHEAD_TOKENS });
    for (const b of folderBars) bars.push({ ...b, tokens: b.tokens + WRAP_OVERHEAD_TOKENS });
  } else {
    // 5. small notes and files whole, smallest first, up to a fifth of the budget (or what the fixed parts leave)
    const wholeCap = Math.min(Math.floor(budget * WHOLE_SHARE), Math.max(budget - fixedCore, 0));
    let wholeUsed = 0;
    for (const d of [...rest].sort((a, b) => a.tokens - b.tokens || compare(a.kind, b.kind) || compare(a.bar.ref_id ?? "", b.bar.ref_id ?? ""))) {
      const t = d.tokens + WRAP_OVERHEAD_TOKENS;
      if (wholeUsed + t > wholeCap) continue;
      wholeUsed += t;
      d.whole = true;
    }
    for (const d of rest) if (d.whole) bars.push({ ...d.bar, tokens: d.tokens + WRAP_OVERHEAD_TOKENS });
  }

  // what is in scope, and what is searched for each question
  const layers: ContextLayerInfo[] = [];
  if (meetingsInScope > 0) layers.push({ layer: "meetings", available: 0, sources: meetingsInScope, searched: true, recaps: Math.min(meetingsInScope, RECENT_RECAPS) });
  if (documents.length > 0) layers.push({ layer: "documents", available: documents.reduce((n, d) => n + d.tokens, 0), sources: documents.length, searched: !fits && rest.some((d) => !d.whole) });
  if (folders.length > 0) layers.push({ layer: "folders", available: folders.reduce((n, i) => n + (i.tokens ?? 0), 0), sources: folders.length, searched: !fits });
  const tools = inp.items.filter((i) => i.kind === "server" && usable(i));
  if (tools.length > 0) layers.push({ layer: "tools", available: 0, sources: tools.length, searched: true });
  return { bars, layers, strategy: fits ? "full" : "ladder", notices };
}

/**
 * The layers the graphic shows. A chat's report knows the real sizes of what it searched, so it wins for
 * those layers; what it does not carry (tools are never in a report, and a layer it has nothing indexed for)
 * comes from the library, so the same dotted boxes show before and after the first question.
 */
export function mergeLayers(reported: readonly ContextLayerInfo[] | undefined, library: readonly ContextLayerInfo[]): ContextLayerInfo[] {
  if (!reported) return [...library];
  const out = [...reported];
  for (const l of library) {
    if (l.layer === "documents") continue;
    if (!out.some((r) => r.layer === l.layer)) out.push(l);
  }
  return out;
}

/** The report the graphic draws: the chat's own when there is one (with the library's layers filled in), otherwise the estimate. */
export function contextReportFor(report: ContextReport | null, lib: LibraryContext, fallback: { budget: number; window: number }): ContextReport {
  if (report) return { ...report, layers: mergeLayers(report.layers, lib.layers) };
  return {
    strategy: lib.strategy,
    depth: "balanced",
    budget: fallback.budget,
    window: fallback.window,
    used: lib.bars.reduce((n, b) => n + b.tokens, 0),
    bars: lib.bars,
    omitted: 0,
    notices: lib.notices,
    estimate: true,
    layers: lib.layers,
  };
}
