import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "../lib/utils";
import i18n, { formatNumber, useT } from "../i18n";
import { BubbleText, BubbleTitle, HelpTip, Tooltip, TooltipBubble } from "../ui";
import { anchorOf, type Anchor } from "../ui/portal";
import { Lock } from "lucide-react";
import type { ContextBar, ContextLayer, ContextLayerInfo, ContextMode, PrivateMeeting } from "../lib/types";
import {
  CONTEXT_LAYERS,
  STROKE,
  STROKE_GAP,
  contextLayerLabel,
  formatTokens,
  groupNoun,
  layerColor,
  layoutContextBars,
  legendEntryText,
  legendGroups,
  legendLabel,
  legendText,
  searchedLabel,
  strokeHeights,
  type ContextStrategy,
  type LegendEntry,
  type WaveSegment,
} from "./contextLayout";
import { TruncatedText } from "../ui/TruncatedText";

export interface ContextSelection {
  layer: ContextLayer;
  /** The item (one bar) or the items of a group or of the whole layer. */
  bars: ContextBar[];
}

export interface ContextWaveProps {
  bars: ContextBar[];
  /** The model's real window, in tokens (shown, not drawn). */
  window: number;
  /** The token allowance the wave is drawn against. */
  budget: number;
  /**
   * What the answer used, as the report counts it (the whole prompt). Said in the summary so the
   * number reads the same as in the composer and the panel; the bars still draw their own tokens.
   */
  used?: number;
  /** The numbers are an estimate made before the first question (`ContextReport.estimate`): the summary says so. */
  estimate?: boolean;
  /**
   * What each layer holds in scope (`ContextReport.layers`). A layer that is searched for each question
   * says so in the legend and shows a faint outline in the room left; the outline is never counted as used.
   */
  layers?: ContextLayerInfo[];
  /**
   * "full": the whole workspace fits and goes in whole, so the meetings are one entry under Always sent and
   * nothing is searched. "ladder" (the default): the meetings send summaries and their transcripts are searched.
   */
  strategy?: ContextStrategy;
  /**
   * How the answer finds its material (`ContextReport.mode`): the legend's help says what is true of it.
   * A subscription agent ("agent") starts from a list of the meetings; without a mode the legend describes
   * passages found by search.
   */
  mode?: ContextMode;
  /** The help of the estimate mark, when the numbers are an estimate; the default is the library's own estimate. */
  estimateHelp?: string;
  /** Meetings kept out of AI (`ContextReport.private_meetings`): named under the legend, never in the bars. */
  privateMeetings?: PrivateMeeting[];
  /** Click or Enter on a bar, a group, or a layer in the legend. */
  onSelect?: (selection: ContextSelection) => void;
  /** Height of the wave in px. */
  height?: number;
  className?: string;
}

/** A subscription agent reads the folders itself: their hover says so (the "_agent" form of the key), not "searched when you ask". */
function agentReads(layer: ContextLayer, mode?: ContextMode): "agent" | undefined {
  return layer === "folders" && mode === "agent" ? "agent" : undefined;
}

/** What a bar says in plain words, on hover, on focus and to a screen reader: "10 meeting summaries, 1,351 tokens". */
function describe(seg: WaveSegment, strategy: ContextStrategy, mode?: ContextMode): string {
  const layer = contextLayerLabel(seg.layer, strategy, mode);
  const tokens = formatNumber(seg.tokens);
  if (seg.count > 1) return i18n.t("context:voiceprint.context.describeGroup", { what: groupNoun(seg.layer, seg.count, strategy), tokens });
  return i18n.t(seg.pinned ? "context:voiceprint.context.describeItemPinned" : "context:voiceprint.context.describeItem", {
    layer,
    title: seg.title,
    tokens,
    percent: Math.round(seg.relevance * 100),
  });
}

/** The user asked the system for less motion: the bars then change without animating. */
function useReducedMotion(): boolean {
  const query = "(prefers-reduced-motion: reduce)";
  const [calm, setCalm] = useState(() => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(query);
    const on = () => setCalm(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return calm;
}

function useWidth(ref: React.RefObject<HTMLElement | null>, fallback = 640) {
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const next = el.getBoundingClientRect().width;
      if (next > 0) setW((cur) => (Math.abs(cur - next) < 1 ? cur : next));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

/**
 * What an answer saw, as a waveform. Bar width is the item's tokens, height its
 * relevance, grouped in five labelled layers; the flat line at the end is the
 * room left. Bars move only when the data changes. Everything is also a list
 * ("View as list"), and the bars are reachable with the arrow keys.
 */
export function ContextWave({ bars, window: modelWindow, budget, used, estimate = false, layers, strategy = "ladder", mode, estimateHelp, privateMeetings, onSelect, height = 64, className }: ContextWaveProps) {
  const t = useT("context");
  const box = useRef<HTMLElement | null>(null);
  const width = useWidth(box);
  const [asList, setAsList] = useState(false);
  const [focusIdx, setFocusIdx] = useState(0);
  const [hovered, setHovered] = useState<string | null>(null);
  // The legend entry under the pointer or focus: its bars light up, the others dim.
  const [legendHot, setLegendHot] = useState<LegendEntry | null>(null);
  const calm = useReducedMotion();
  // One bubble for every bar, anchored to the bar under the pointer or the focus (the strip has no readout line).
  const [tip, setTip] = useState<{ id: string; anchor: Anchor } | null>(null);
  const items = useRef<Array<HTMLButtonElement | null>>([]);
  // Esc closes the bar bubble (taken first, so a dialog around the wave stays open).
  const tipOpen = tip !== null;
  useEffect(() => {
    if (!tipOpen) return;
    const onEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setTip(null);
    };
    window.addEventListener("keydown", onEsc, true);
    return () => window.removeEventListener("keydown", onEsc, true);
  }, [tipOpen]);

  const layout = useMemo(() => layoutContextBars(bars, { budget, widthPx: width, layers, total: used }), [bars, budget, width, layers, used]);
  // A workspace with no meetings keeps the same two entries (summaries, transcripts) as one with some, so the legend does not change shape.
  const hasMeetings = bars.some((b) => b.layer === "meetings") || (layers ?? []).some((l) => l.layer === "meetings");
  const groups = useMemo(() => legendGroups(strategy === "full" && hasMeetings ? "full" : "ladder", mode), [strategy, hasMeetings, mode]);
  const { segments, free, hints } = layout;
  const at = Math.min(focusIdx, Math.max(segments.length - 1, 0));
  const readoutSeg = segments.find((s) => s.id === hovered) ?? null;
  // Bars and legend entries light each other up. The transcripts entry has no bars of its own, so it lights nothing and nothing lights it.
  const litSeg = (seg: WaveSegment) => hovered === seg.id || (legendHot !== null && legendHot.key !== "transcripts" && legendHot.layer === seg.layer);
  const anyLit = segments.some(litSeg);
  const litEntry = (entry: LegendEntry) => (legendHot !== null ? legendHot.key === entry.key : readoutSeg !== null && entry.key !== "transcripts" && entry.layer === readoutSeg.layer);

  const select = (layer: ContextLayer, members: ContextBar[]) => onSelect?.({ layer, bars: members });

  const focusAt = (i: number) => {
    const j = Math.max(0, Math.min(i, segments.length - 1));
    setFocusIdx(j);
    items.current[j]?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      focusAt(at + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focusAt(at - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusAt(0);
    } else if (e.key === "End") {
      e.preventDefault();
      focusAt(segments.length - 1);
    }
  };

  const summary = t(estimate ? "voiceprint.context.summaryEstimate" : "voiceprint.context.summary", { used: formatTokens(used ?? layout.used), budget: formatTokens(budget) });
  const sub = layout.cut.length
    ? t("voiceprint.context.windowCut", { window: formatTokens(modelWindow), count: layout.cut.length })
    : t("voiceprint.context.windowOnly", { window: formatTokens(modelWindow) });

  return (
    <section ref={box} aria-label={t("voiceprint.context.label")} className={cn("w-full", className)}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <p className="ui-meta text-muted-foreground">
          <span className="font-medium text-foreground">{summary}</span>
          {estimate && (
            <span className="ml-1 inline-flex align-middle">
              <HelpTip label={t("voiceprint.context.estimateLabel")} body={estimateHelp ?? t("voiceprint.context.estimateHelp")} />
            </span>
          )}
          <span className="ml-2">{sub}</span>
        </p>
        <Tooltip content={t(asList ? "voiceprint.context.viewAsGraphHelp" : "voiceprint.context.viewAsListHelp")}>
          <button
            type="button"
            aria-pressed={asList}
            onClick={() => setAsList((v) => !v)}
            className="ui-meta rounded-md px-1.5 py-0.5 text-muted-foreground underline-offset-2 outline-none ui-focus hover:text-foreground hover:underline"
          >
            {asList ? t("voiceprint.context.viewAsGraph") : t("voiceprint.context.viewAsList")}
          </button>
        </Tooltip>
      </div>

      {asList ? (
        <ContextList bars={bars} layers={layers} strategy={strategy} mode={mode} onSelect={select} />
      ) : (
        <>
          <div
            role="group"
            aria-label={t("voiceprint.context.graphLabel")}
            onKeyDown={onKey}
            className="relative w-full"
            style={{ height }}
          >
            {/* Room left: the same rhythm at minimum height, on the centre line. */}
            {free ? (
              <div
                aria-hidden
                className="ui-dots absolute h-[2px]"
                style={{ left: free.x, width: free.w, top: height / 2 - 1 }}
              />
            ) : null}
            {/* What a question may still find, outlined and not counted: layers that are searched, not sent. */}
            {hints.map((h) => (
              <Tooltip key={h.layer} content={
                  h.available > 0
                    ? t("voiceprint.context.hintTip", { layer: searchedLabel(h.layer), tokens: formatTokens(h.available), context: agentReads(h.layer, mode) })
                    : t("voiceprint.context.hintTipPool", { layer: searchedLabel(h.layer), pool: legendText(h.layer, 0, { layer: h.layer, available: 0, sources: h.sources, searched: true }), context: agentReads(h.layer, mode) })
                }>
                <div
                  aria-hidden
                  data-wave-hint={h.layer}
                  data-hot={legendHot !== null && legendHot.layer === h.layer ? "on" : undefined}
                  className={cn("absolute rounded-[3px] border border-dashed", !calm && "ui-wave-hint")}
                  style={{ left: h.x, width: h.w, top: Math.round(height * 0.28), height: Math.round(height * 0.44), borderColor: layerColor(h.layer), opacity: legendHot !== null && legendHot.layer === h.layer ? 1 : 0.5 }}
                />
              </Tooltip>
            ))}
            {segments.length === 0 && (
              <div aria-hidden className="ui-dots absolute inset-x-0 h-[2px]" style={{ top: height / 2 - 1 }} />
            )}
            {segments.map((seg, i) => {
              const heights = strokeHeights(seg.id, seg.w, seg.relevance);
              const lit = litSeg(seg);
              const dim = anyLit && !lit;
              return (
                <button
                  key={seg.id}
                  ref={(el) => {
                    items.current[i] = el;
                  }}
                  type="button"
                  tabIndex={i === at ? 0 : -1}
                  aria-label={describe(seg, strategy, mode)}
                  onClick={() => select(seg.layer, seg.members)}
                  onFocus={(e) => {
                    setFocusIdx(i);
                    setHovered(seg.id);
                    setTip({ id: seg.id, anchor: anchorOf(e.currentTarget) });
                  }}
                  onBlur={() => {
                    setHovered((h) => (h === seg.id ? null : h));
                    setTip((c) => (c?.id === seg.id ? null : c));
                  }}
                  onMouseEnter={(e) => {
                    setHovered(seg.id);
                    setTip({ id: seg.id, anchor: anchorOf(e.currentTarget) });
                  }}
                  onMouseLeave={() => {
                    setHovered((h) => (h === seg.id ? null : h));
                    setTip((c) => (c?.id === seg.id ? null : c));
                  }}
                  data-wave-seg={seg.layer}
                  data-hot={lit ? "on" : dim ? "dim" : undefined}
                  className={cn("ui-focus-sm absolute top-0 h-full cursor-pointer overflow-hidden outline-none ui-focus", !calm && "ui-wave-seg")}
                  style={{ left: seg.x, width: Math.max(seg.w, STROKE) }}
                >
                  <svg
                    aria-hidden
                    width={Math.max(seg.w, STROKE)}
                    height={height}
                    className={cn("block overflow-visible", !calm && "ui-wave-svg")}
                    style={{ opacity: dim ? 0.3 : lit ? 1 : 0.88 }}
                  >
                    {heights.map((h, k) => {
                      const hh = Math.max(3, Math.round(h * (height - 8)));
                      return (
                        <rect
                          key={k}
                          x={k * (STROKE + STROKE_GAP)}
                          width={STROKE}
                          rx={1}
                          fill={layerColor(seg.layer)}
                          className={calm ? undefined : "ui-wave-rect"}
                          style={{ y: (height - hh) / 2, height: hh }}
                        />
                      );
                    })}
                  </svg>
                  {seg.pinned && seg.count === 1 && (
                    <span aria-hidden className="absolute left-1/2 top-0 h-1 w-1 -translate-x-1/2 rounded-full bg-foreground" />
                  )}
                </button>
              );
            })}
          </div>

          {tip && readoutSeg ? <TooltipBubble anchor={tip.anchor}>{describe(readoutSeg, strategy, mode)}</TooltipBubble> : null}

          <p role="status" aria-live="polite" className="ui-meta mt-1.5 min-h-[1.1rem] text-muted-foreground">
            {readoutSeg ? describe(readoutSeg, strategy, mode) : segments.length === 0 ? t("voiceprint.context.nothingYet") : " "}
          </p>

          <div data-wave-legend className="mt-3 flex flex-col gap-3">
            {([
              ["sent", groups.sent],
              ["searched", groups.searched],
            ] as const).map(([group, members]) => {
              const name = t(group === "sent" ? "voiceprint.legend.groupSent" : "voiceprint.legend.groupSearched");
              return (
                <div key={group} className="min-w-0">
                  <p className="mb-1.5">
                    <Tooltip
                      content={
                        <>
                          <BubbleTitle>{name}</BubbleTitle>
                          <BubbleText>{t(group === "sent" ? "voiceprint.legend.groupSentHelp" : "voiceprint.legend.groupSearchedHelp", { context: mode })}</BubbleText>
                        </>
                      }
                    >
                      <span
                        tabIndex={0}
                        data-legend-group={group}
                        className="cursor-help rounded-sm text-[0.6875rem] font-semibold uppercase leading-none tracking-wider text-muted-foreground outline-none ui-focus ui-focus-sm hover:text-foreground"
                      >
                        {name}
                      </span>
                    </Tooltip>
                  </p>
                  <ul aria-label={name} className="flex flex-wrap gap-1.5">
                    {members.map((entry) => (
                      <LegendItem
                        key={entry.key}
                        entry={entry}
                        group={group}
                        layout={layout}
                        bars={bars}
                        info={layers?.find((i) => i.layer === entry.layer)}
                        mode={mode}
                        hot={litEntry(entry)}
                        calm={calm}
                        onHot={(on) => setLegendHot((cur) => (on ? entry : cur?.key === entry.key ? null : cur))}
                        onSelect={select}
                      />
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </>
      )}
      <PrivateLine meetings={privateMeetings} />
    </section>
  );
}

/** The meetings kept out of AI, in one line under the legend: how many, their names on hover, and what it means. */
function PrivateLine({ meetings }: { meetings?: PrivateMeeting[] }) {
  const t = useT("context");
  if (!meetings || meetings.length === 0) return null;
  const names = meetings.map((m) => m.title).join(", ");
  return (
    <p data-private-meetings className="ui-meta mt-1.5 flex min-w-0 items-center gap-1.5 text-muted-foreground">
      <Lock className="h-3 w-3 shrink-0 text-warning" aria-hidden="true" />
      <TruncatedText
        text={t("voiceprint.context.privateLine", { count: meetings.length })}
        tip={
          <>
            <span className="block text-foreground">{t("voiceprint.context.privateHelp")}</span>
            <span className="mt-1 block">{names}</span>
          </>
        }
        tabIndex={0}
        className="min-w-0 cursor-help rounded-sm outline-none ui-focus ui-focus-sm"
      />
    </p>
  );
}

/**
 * One entry of the legend, with one hover on its label (no extra "i"): its name and what it is. The meetings'
 * summaries (solid, always sent), list and transcripts (dotted, searched) give the full account of how they are
 * sent, since "why are some meetings always sent" is the question people ask.
 */
function LegendItem({
  entry,
  group,
  layout,
  bars,
  info,
  mode,
  hot,
  calm,
  onHot,
  onSelect,
}: {
  entry: LegendEntry;
  group: "sent" | "searched";
  layout: ReturnType<typeof layoutContextBars>;
  bars: ContextBar[];
  info: ContextLayerInfo | undefined;
  mode?: ContextMode;
  /** Its bars are under the pointer or focus, or it is itself. */
  hot: boolean;
  /** Reduced motion: no transitions. */
  calm: boolean;
  onHot: (on: boolean) => void;
  onSelect: (layer: ContextLayer, members: ContextBar[]) => void;
}) {
  const t = useT("context");
  const span = layout.layers.find((l) => l.layer === entry.layer) ?? { layer: entry.layer, tokens: 0, count: 0 };
  // The transcripts of the meetings are only ever searched: no bar of theirs is drawn as such.
  const searchedOnly = entry.key === "transcripts";
  const empty = searchedOnly || span.count === 0;
  const dashed = searchedOnly || (group === "searched" && empty);
  const name = legendLabel(entry.key, entry.layer);
  const helpKey = entry.key === "summaries" ? "summaries" : entry.key === "list" ? "list" : entry.key === "transcripts" ? "transcripts" : null;
  const button = (
    <button
      type="button"
      aria-disabled={empty || undefined}
      data-hot={hot ? "on" : undefined}
      onClick={() => !empty && onSelect(entry.layer, bars.filter((b) => b.layer === entry.layer && b.included))}
      onMouseEnter={() => onHot(true)}
      onMouseLeave={() => onHot(false)}
      onFocus={() => onHot(true)}
      onBlur={() => onHot(false)}
      className={cn(
        "ui-meta inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 outline-none ui-focus",
        !calm && "transition-[background-color,border-color,box-shadow] duration-150",
        hot ? "border-foreground/40 bg-accent text-foreground shadow-sm" : "border-border/60 bg-card/40",
        empty ? "cursor-default" : "hover:bg-accent",
      )}
    >
      <span
        aria-hidden
        data-legend-swatch={dashed ? "dotted" : "solid"}
        className={cn("h-2 w-2 rounded-[2px]", dashed && "border border-dashed bg-transparent")}
        style={dashed ? { borderColor: layerColor(entry.layer) } : { background: layerColor(entry.layer) }}
      />
      <span className="shrink-0 whitespace-nowrap">{name}</span>
      <TruncatedText text={legendEntryText(entry.key, entry.layer, span.tokens, span.count, info, mode)} className="min-w-0 text-muted-foreground" />
    </button>
  );
  const tip = helpKey ? t(`voiceprint.legend.${helpKey}Help`, { context: mode }) : t(`voiceprint.layerHelp.${entry.layer}`, { context: mode });
  return (
    <li data-legend-entry={entry.key}>
      <Tooltip
        content={
          <>
            <BubbleTitle>{name}</BubbleTitle>
            <BubbleText>{tip}</BubbleText>
          </>
        }
      >
        {button}
      </Tooltip>
    </li>
  );
}

function ContextList({ bars, layers, strategy, mode, onSelect }: { bars: ContextBar[]; layers?: ContextLayerInfo[]; strategy: ContextStrategy; mode?: ContextMode; onSelect: (layer: ContextLayer, bars: ContextBar[]) => void }) {
  const t = useT("context");
  const rows = useMemo(
    () =>
      CONTEXT_LAYERS.flatMap((layer) => bars.filter((b) => b.layer === layer)),
    [bars],
  );
  const searched = (layers ?? []).filter((l) => l.searched && (l.available > 0 || l.sources > 0));
  if (rows.length === 0 && searched.length === 0) return <p className="ui-body py-2 text-muted-foreground">{t("voiceprint.context.nothingYetDot")}</p>;
  return (
    <div className="max-h-72 overflow-y-auto">
      <table className="ui-body w-full border-collapse text-left">
        <caption className="sr-only">{t("voiceprint.context.listCaption")}</caption>
        <thead className="ui-meta text-muted-foreground">
          <tr>
            <th scope="col" className="py-1 pr-3 font-medium">{t("voiceprint.context.colItem")}</th>
            <th scope="col" className="py-1 pr-3 font-medium">{t("voiceprint.context.colLayer")}</th>
            <th scope="col" className="py-1 pr-3 text-right font-medium">{t("voiceprint.context.colTokens")}</th>
            <th scope="col" className="py-1 pr-3 text-right font-medium">{t("voiceprint.context.colRelevance")}</th>
            <th scope="col" className="py-1 font-medium">{t("voiceprint.context.colState")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.id} className={cn("border-t border-border", !b.included && "text-muted-foreground")}>
              <td className="max-w-[16rem] py-1 pr-3">
                <TruncatedText as="button" text={b.title} className="max-w-full rounded-md text-left outline-none ui-focus hover:underline" type="button" onClick={() => onSelect(b.layer, [b])} />
              </td>
              <td className="py-1 pr-3">{contextLayerLabel(b.layer, strategy, mode)}</td>
              <td className="py-1 pr-3 text-right">{formatNumber(b.tokens)}</td>
              <td className="py-1 pr-3 text-right">{Math.round(b.relevance * 100)}%</td>
              <td className="py-1">
                {t(b.included ? (b.pinned ? "voiceprint.context.includedPinned" : "voiceprint.context.included") : b.pinned ? "voiceprint.context.cutPinned" : "voiceprint.context.cut")}
                {b.included && b.why ? <span className="text-muted-foreground"> · {t(b.why === "matched" ? "voiceprint.context.whyMatched" : "voiceprint.context.whyRecent")}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {searched.length > 0 && (
        <ul aria-label={t("voiceprint.context.searchedLabel")} className="ui-meta mt-1.5 space-y-0.5 text-muted-foreground">
          {searched.map((l) => (
            <li key={l.layer}>
              {l.available > 0
                ? t(l.layer === "documents" ? "voiceprint.context.searchedAll" : "voiceprint.context.searchedIndexed", { layer: searchedLabel(l.layer), tokens: formatTokens(l.available), context: agentReads(l.layer, mode) })
                : t("voiceprint.context.searchedPool", { layer: searchedLabel(l.layer), pool: legendText(l.layer, 0, l), context: agentReads(l.layer, mode) })}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
