import i18n from "../i18n";
import type { ContextBar, ContextLayerInfo, ContextReport, MemoryItem, TalkingPoint, WorkspaceItem } from "../lib/types";

/** Used only until the backend has said what the default model gets (or when it cannot). */
export const ESTIMATE_BUDGET = 24_000;
export const ESTIMATE_WINDOW = 128_000;

/** What the backend sends whole before searching: a share of the budget (`WHOLE_SHARE`), each with a small wrapper. */
const WHOLE_SHARE = 0.2;
const WRAP_OVERHEAD_TOKENS = 24;

const tokensOf = (text: string) => Math.ceil(text.length / 4);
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
}

/**
 * What a question would carry from the library alone, before any chat exists: one rule for every state.
 *
 * - Always sent (solid bars): the instructions, saved memory, and the notes and files small enough to go
 *   in whole (pinned ones always; the rest smallest first up to a share of the budget, as the backend does).
 * - Searched when you ask (dotted, never counted as used): meetings, folders, tools, and any note or
 *   file that did not fit whole. Only what matches a question is sent, so they have no bar here.
 * - The conversation is empty until there is one.
 *
 * A chat's own report replaces the bars and the numbers (see `withLibraryLayers`), never the structure.
 */
export function libraryContext(inp: LibraryInputs, budget: number = ESTIMATE_BUDGET): LibraryContext {
  const bars: ContextBar[] = [];
  const instr = tokensOf(inp.instructions);
  if (instr > 0) {
    bars.push({ id: "instructions:workspace", kind: "instructions", ref_id: "workspace", layer: "instructions", title: i18n.t("workspace:contextMeter.instructionsBar"), tokens: instr, relevance: 1, pinned: true, included: true });
  }
  for (const m of inp.memory ?? []) {
    if (m.status !== "saved") continue;
    const tokens = tokensOf(`${m.title}\n${m.text}`);
    if (tokens > 0) bars.push({ id: `memory:${m.id}`, kind: "memory", ref_id: m.id, layer: "instructions", title: m.title, tokens, relevance: 1, pinned: false, included: true });
  }

  const docs: Array<ContextBar & { whole: boolean }> = [];
  for (const i of inp.items) {
    if (i.kind !== "document" || !usable(i) || !i.tokens) continue;
    docs.push({ id: `document:${i.ref_id}`, kind: "document", ref_id: i.ref_id, layer: "documents", title: i.label?.trim() || i.name, tokens: i.tokens, relevance: 0.6, pinned: i.pinned, included: true, whole: i.pinned });
  }
  for (const p of inp.points ?? []) {
    const tokens = tokensOf(p.plain_text);
    if (p.in_context && tokens > 0) docs.push({ id: `talking_point:${p.id}`, kind: "talking_point", ref_id: p.id, layer: "documents", title: p.title, tokens, relevance: 0.6, pinned: false, included: true, whole: false });
  }
  let used = docs.filter((d) => d.whole).reduce((n, d) => n + d.tokens + WRAP_OVERHEAD_TOKENS, 0);
  const cap = Math.floor(budget * WHOLE_SHARE);
  for (const d of docs.filter((d) => !d.whole).sort((a, b) => a.tokens - b.tokens)) {
    if (used + d.tokens + WRAP_OVERHEAD_TOKENS > cap) continue;
    used += d.tokens + WRAP_OVERHEAD_TOKENS;
    d.whole = true;
  }
  for (const d of docs) {
    if (!d.whole) continue;
    const { whole: _whole, ...bar } = d;
    bars.push(bar);
  }

  const layers: ContextLayerInfo[] = [];
  if (inp.meetingsOn !== false && (inp.meetings ?? 0) > 0) layers.push({ layer: "meetings", available: 0, sources: inp.meetings ?? 0, searched: true });
  if (docs.length > 0) layers.push({ layer: "documents", available: docs.reduce((n, d) => n + d.tokens, 0), sources: docs.length, searched: docs.some((d) => !d.whole) });
  const folders = inp.items.filter((i) => i.kind === "folder" && usable(i));
  if (folders.length > 0) layers.push({ layer: "folders", available: folders.reduce((n, i) => n + (i.tokens ?? 0), 0), sources: folders.length, searched: true });
  const tools = inp.items.filter((i) => i.kind === "server" && usable(i));
  if (tools.length > 0) layers.push({ layer: "tools", available: 0, sources: tools.length, searched: true });
  return { bars, layers };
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
    strategy: "ladder",
    depth: "balanced",
    budget: fallback.budget,
    window: fallback.window,
    used: lib.bars.reduce((n, b) => n + b.tokens, 0),
    bars: lib.bars,
    omitted: 0,
    notices: [],
    estimate: true,
    layers: lib.layers,
  };
}
