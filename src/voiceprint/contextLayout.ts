import type { ContextBar, ContextLayer, ContextLayerInfo, ContextMode } from "../lib/types";
import i18n, { formatNumber } from "../i18n";

/** Drawing order of the layers. */
export const CONTEXT_LAYERS: readonly ContextLayer[] = ["instructions", "meetings", "documents", "folders", "conversation", "tools"];

/** What the graphic is drawn for: everything fits and goes whole ("full"), or the question searches ("ladder"). */
export type ContextStrategy = "full" | "ladder";

/**
 * The legend's two groups, and what each lists. Always sent: the instructions and memory, notes and files
 * (small ones go in whole), the conversation and the summaries of the meetings. Searched when you ask: the
 * meeting transcripts, folders and tools, of which only what matches the question is sent (a tool only when
 * it is used).
 *
 * Meetings are in both groups, as two entries, because they are both. When the workspace does not all fit,
 * every question carries a summary of the 10 newest meetings and of the meetings that match it (solid, always
 * sent), and the full transcripts are searched (dotted, never counted until something matches). When
 * everything fits, the meetings are sent whole and are one entry under Always sent, with nothing to search.
 */
export type LegendKey = "instructions" | "summaries" | "list" | "meetings" | "transcripts" | "documents" | "folders" | "conversation" | "tools";

export interface LegendEntry {
  key: LegendKey;
  layer: ContextLayer;
}

export function legendGroups(strategy: ContextStrategy = "ladder", mode?: ContextMode): { sent: LegendEntry[]; searched: LegendEntry[] } {
  const full = strategy === "full";
  const entry = (key: LegendKey, layer: ContextLayer): LegendEntry => ({ key, layer });
  // A subscription agent starts from a list of the meetings, not from their summaries.
  const list = !full && mode === "agent";
  return {
    sent: [
      entry("instructions", "instructions"),
      full ? entry("meetings", "meetings") : list ? entry("list", "meetings") : entry("summaries", "meetings"),
      entry("documents", "documents"),
      entry("conversation", "conversation"),
    ],
    searched: [...(full ? [] : [entry("transcripts", "meetings")]), entry("folders", "folders"), entry("tools", "tools")],
  };
}

const layerName = (layer: ContextLayer) => i18n.t(`context:voiceprint.layers.${layer}`);

/**
 * What a bar of a layer is called. Meetings sent while the question searches send summaries, so one of their bars is a
 * "meeting summary" and not a bare "meeting"; when everything fits they are the meetings themselves, sent whole.
 * A subscription agent gets one list of its meetings instead.
 */
export function contextLayerLabel(layer: ContextLayer, strategy: ContextStrategy = "ladder", mode?: ContextMode): string {
  if (layer === "meetings" && strategy !== "full") return i18n.t(mode === "agent" ? "context:voiceprint.layers.list" : "context:voiceprint.layers.meetingSummary");
  return layerName(layer);
}

/** The name of a legend entry ("Meeting summaries", "Meeting transcripts", else the layer's own name). */
export function legendLabel(key: LegendKey, layer: ContextLayer): string {
  if (key === "summaries") return i18n.t("context:voiceprint.layers.summaries");
  if (key === "list") return i18n.t("context:voiceprint.layers.list");
  if (key === "transcripts") return i18n.t("context:voiceprint.layers.transcripts");
  return layerName(layer);
}

/** What a searched layer is called where it says what is searched: for the meetings, their transcripts (their summaries are sent). */
export function searchedLabel(layer: ContextLayer): string {
  return layer === "meetings" ? i18n.t("context:voiceprint.layers.transcripts") : layerName(layer);
}

/** Several bars of one kind, in plain words: "10 meeting summaries", "3 documents". */
export function groupNoun(layer: ContextLayer, count: number, strategy: ContextStrategy = "ladder"): string {
  const noun =
    layer === "meetings" ? (strategy === "full" ? "meetings" : "meetingSummaries") : layer === "documents" ? "documents" : layer === "folders" ? "files" : layer === "instructions" ? "instructionItems" : "items";
  return i18n.t(`context:voiceprint.context.nouns.${noun}`, { count });
}

/** The layer names, translated when read (getters), so a language switch shows at the next render. */
export const CONTEXT_LAYER_NAMES: Record<ContextLayer, string> = {
  get instructions() {
    return layerName("instructions");
  },
  get meetings() {
    return layerName("meetings");
  },
  get documents() {
    return layerName("documents");
  },
  get folders() {
    return layerName("folders");
  },
  get conversation() {
    return layerName("conversation");
  },
  get tools() {
    return layerName("tools");
  },
};

/** Pixels between two items, and between two layers. */
export const ITEM_GAP = 4;
export const LAYER_GAP = 8;
/** One stroke and the space after it. */
export const STROKE = 2;
export const STROKE_GAP = 2;

export interface WaveSegment {
  id: string;
  layer: ContextLayer;
  title: string;
  /** Position and width in px inside a wave `widthPx` wide. */
  x: number;
  w: number;
  tokens: number;
  /** 0..1 (the largest of a group). */
  relevance: number;
  pinned: boolean;
  /** More than one item grouped together. */
  count: number;
  members: ContextBar[];
}

export interface LayerSpan {
  layer: ContextLayer;
  tokens: number;
  count: number;
}

/** A layer that is searched for each question: what exists, drawn as a faint outline in the free room (never counted as used). */
export interface LayerHint {
  layer: ContextLayer;
  x: number;
  w: number;
  /** Tokens in scope that the question may find (0 when only the number of sources is known). */
  available: number;
  /** How many sources that is. */
  sources: number;
}

export interface WaveLayout {
  segments: WaveSegment[];
  layers: LayerSpan[];
  /** Room left in the budget, drawn as dots on the centre line. Null when it is used up. */
  free: { x: number; w: number; tokens: number } | null;
  /** Searched layers with something left to find, side by side in the free room. */
  hints: LayerHint[];
  axis: number;
  /** Tokens of the bars. */
  used: number;
  /** Tokens of the prompt that are no bar (the framing and the question): reserved at the start of the free room. */
  framing: number;
  /** Found but cut by the budget (not drawn on the axis). */
  cut: ContextBar[];
}

interface Group {
  layer: ContextLayer;
  members: ContextBar[];
}

/**
 * Fold bars thinner than `minPx` into a neighbour of the same layer: the group before them, or else the next
 * wide bar, so no run of a few strokes is left on its own between two groups (too thin to point at).
 */
function group(included: ContextBar[], pxPerToken: number, minPx: number): Group[] {
  const out: Group[] = [];
  for (const layer of CONTEXT_LAYERS) {
    const mine = included.filter((b) => b.layer === layer);
    const first = out.length;
    let pending: ContextBar[] = [];
    const sum = (l: ContextBar[]) => l.reduce((n, b) => n + b.tokens, 0);
    // The pending bars as a group of their own, or folded into the group before them when they are too thin for one.
    const flush = () => {
      if (pending.length === 0) return;
      const prev = out.length > first ? out[out.length - 1] : undefined;
      if (prev && sum(pending) * pxPerToken < minPx) prev.members = [...prev.members, ...pending];
      else out.push({ layer, members: pending });
      pending = [];
    };
    for (const b of mine) {
      if (b.tokens * pxPerToken >= minPx) {
        if (pending.length > 0 && out.length === first && sum(pending) * pxPerToken < minPx) {
          // thin bars before the first wide one of a layer have no group before them: they join this one
          out.push({ layer, members: [...pending, b] });
          pending = [];
        } else {
          flush();
          out.push({ layer, members: [b] });
        }
      } else {
        pending.push(b);
        if (sum(pending) * pxPerToken >= minPx) flush();
      }
    }
    flush();
  }
  return out;
}

function gapsOf(groups: Group[]): number {
  let total = 0;
  groups.forEach((g, i) => {
    if (i > 0) total += groups[i - 1].layer === g.layer ? ITEM_GAP : LAYER_GAP;
  });
  return total;
}

/**
 * One run per item in layer order: width follows the item's tokens, with 4 px
 * between items and 8 px between layers taken out of the width first. Runs that
 * would be thinner than `minBarPx` (three strokes) fold into their neighbours,
 * so 400 items stay legible. Pure, so it can be tested without a DOM.
 */
export function layoutContextBars(
  bars: readonly ContextBar[],
  opts: { budget: number; widthPx: number; minBarPx?: number; layers?: readonly ContextLayerInfo[]; total?: number },
): WaveLayout {
  const minBarPx = opts.minBarPx ?? 6;
  const W = Math.max(opts.widthPx, 1);
  const included = bars.filter((b) => b.included && b.tokens > 0);
  const cut = bars.filter((b) => !b.included);
  const used = included.reduce((n, b) => n + b.tokens, 0);
  // What the report counts as used also holds the prompt's own words: they take room on the axis, without a bar.
  const framing = Math.max(0, (opts.total ?? used) - used);
  const axis = Math.max(opts.budget, used + framing, 1);

  const layers: LayerSpan[] = CONTEXT_LAYERS.map((layer) => {
    const mine = included.filter((b) => b.layer === layer);
    return { layer, tokens: mine.reduce((n, b) => n + b.tokens, 0), count: mine.length };
  });

  // Gaps shrink the room for tokens, and fewer groups mean fewer gaps: settle it in a few passes.
  let ppt = W / axis;
  let groups = group(included, ppt, minBarPx);
  for (let i = 0; i < 4; i++) {
    const next = Math.max(W - gapsOf(groups), 1) / axis;
    if (Math.abs(next - ppt) < 1e-9) break;
    ppt = next;
    groups = group(included, ppt, minBarPx);
  }

  const segments: WaveSegment[] = [];
  let x = 0;
  groups.forEach((g, i) => {
    if (i > 0) x += groups[i - 1].layer === g.layer ? ITEM_GAP : LAYER_GAP;
    const tokens = g.members.reduce((n, b) => n + b.tokens, 0);
    const w = tokens * ppt;
    segments.push({
      id: g.members.length === 1 ? g.members[0].id : `group:${g.layer}:${g.members[0].id}`,
      layer: g.layer,
      title: g.members[0].title,
      x,
      w,
      tokens,
      relevance: Math.max(...g.members.map((b) => b.relevance)),
      pinned: g.members.some((b) => b.pinned),
      count: g.members.length,
      members: g.members,
    });
    x += w;
  });

  const start = (segments.length > 0 ? x + LAYER_GAP : 0) + framing * ppt;
  const free = used + framing < axis && W - start > STROKE ? { x: start, w: W - start, tokens: axis - used - framing } : null;
  const hints = free ? hintsOf(opts.layers ?? [], included, free) : [];
  return { segments, layers, free, hints, axis, used, framing, cut };
}

/** The searched layers with something left to find, sharing the free room evenly (their size is in the legend, not the width). */
function hintsOf(info: readonly ContextLayerInfo[], included: readonly ContextBar[], free: { x: number; w: number }): LayerHint[] {
  const open = CONTEXT_LAYERS.map((layer) => {
    const i = info.find((l) => l.layer === layer);
    const sent = included.filter((b) => b.layer === layer).reduce((n, b) => n + b.tokens, 0);
    if (!i || !i.searched) return null;
    // A pool known only by how many sources it has (before a chat measured it) still gets its box.
    return i.available > sent || (i.available === 0 && i.sources > 0 && sent === 0) ? { layer, available: Math.max(i.available - sent, 0), sources: i.sources } : null;
  }).filter((h): h is { layer: ContextLayer; available: number; sources: number } => h !== null);
  if (open.length === 0) return [];
  const gap = ITEM_GAP;
  const w = (free.w - gap * (open.length - 1)) / open.length;
  if (w < STROKE * 3) return [];
  return open.map((h, i) => ({ ...h, x: free.x + i * (w + gap), w }));
}

/**
 * What the legend says of a layer. Sent tokens first; a searched layer says so, and what exists.
 * "Folders" with nothing sent reads "1.2M indexed" (searched when you ask, or read by the subscription agent
 * itself), never "none" while something is indexed: a folder is never sent whole, so it is always a pool.
 */
export function legendText(layer: ContextLayer, sent: number, info: ContextLayerInfo | undefined, mode?: ContextMode): string {
  const none = sent === 0 ? i18n.t("context:voiceprint.legend.none") : formatTokens(sent);
  const pooled = !!info && (info.searched || layer === "folders");
  if (pooled && info.available === 0 && info.sources > 0 && sent === 0) {
    // Not measured yet (no chat has asked): say how many sources there are, in the same place the sizes go later.
    const count = info.sources;
    if (layer === "meetings") return i18n.t("context:voiceprint.legend.poolMeetings", { count });
    if (layer === "tools") return i18n.t("context:voiceprint.legend.poolTools", { count });
    return i18n.t("context:voiceprint.legend.poolFolders", { count });
  }
  if (!info || info.available === 0) return none;
  if (pooled) {
    const all = layer === "documents";
    const available = formatTokens(info.available);
    if (layer === "folders" && mode === "agent" && sent === 0) return i18n.t("context:voiceprint.legend.readIndexed", { available });
    if (sent > 0) {
      return i18n.t(all ? "context:voiceprint.legend.sentSearchedAll" : "context:voiceprint.legend.sentSearchedIndexed", { sent: formatTokens(sent), available });
    }
    return i18n.t(all ? "context:voiceprint.legend.searchedAll" : "context:voiceprint.legend.searchedIndexed", { available });
  }
  return none;
}

/**
 * What the legend says of an entry. The meeting summaries say how many and how big; the meeting transcripts say how
 * much there is to search ("347k indexed"); every other entry reads as `legendText`.
 */
export function legendEntryText(key: LegendKey, layer: ContextLayer, sent: number, count: number, info: ContextLayerInfo | undefined, mode?: ContextMode): string {
  if (key === "list") return sent > 0 ? formatTokens(sent) : i18n.t("context:voiceprint.legend.none");
  if (key === "summaries") {
    if (count > 0) return i18n.t("context:voiceprint.legend.summariesSize", { count: formatNumber(count), tokens: formatTokens(sent) });
    // Their sizes are not known yet (the preview is still loading): say how many meetings there are, never a number of summaries.
    if (info && info.sources > 0) return i18n.t("context:voiceprint.legend.poolMeetings", { count: info.sources });
    return i18n.t("context:voiceprint.legend.none");
  }
  if (key === "transcripts") {
    if (info && info.available > 0) return i18n.t("context:voiceprint.legend.searchedIndexed", { available: formatTokens(info.available) });
    if (info && info.sources > 0) return i18n.t("context:voiceprint.legend.poolMeetings", { count: info.sources });
    return i18n.t("context:voiceprint.legend.none");
  }
  return legendText(layer, sent, info, mode);
}

/** 1,240 -> "1.2k", 24,000 -> "24k". */
export function formatTokens(n: number): string {
  if (n < 1000) return formatNumber(Math.round(n), { useGrouping: false });
  if (n >= 999_500) {
    const m = n / 1_000_000;
    return i18n.t("context:voiceprint.units.million", { value: formatNumber(m >= 100 ? Math.round(m) : Math.round(m * 10) / 10, { useGrouping: false }) });
  }
  const k = n / 1000;
  return i18n.t("context:voiceprint.units.thousand", { value: formatNumber(k >= 100 ? Math.round(k) : Math.round(k * 10) / 10, { useGrouping: false }) });
}

/** The colour of a layer. Instructions are a quiet neutral, never pure white. */
export function layerColor(layer: ContextLayer): string {
  return layer === "instructions" ? "hsl(var(--foreground) / 0.7)" : `hsl(var(--layer-${layer}))`;
}

/**
 * Stroke heights (0..1) for a run `w` px wide: a deterministic phrase from the
 * item's id, tapering at both ends, scaled by relevance. At least one stroke.
 */
export function strokeHeights(id: string, w: number, relevance: number): number[] {
  const n = Math.max(1, Math.floor((w + STROKE_GAP) / (STROKE + STROKE_GAP)));
  let seed = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    seed ^= id.charCodeAt(i);
    seed = Math.imul(seed, 0x01000193);
  }
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const amp = 0.2 + 0.8 * Math.max(0, Math.min(1, relevance));
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const swell = n === 1 ? 1 : Math.pow(Math.sin((Math.PI * (i + 0.5)) / n), 0.6);
    const grain = 0.4 + 0.6 * random();
    out.push(Math.max(0.1, amp * swell * grain));
  }
  return out;
}
