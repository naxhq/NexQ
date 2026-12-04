import { useEffect, useId, useMemo, useState } from "react";
import { ChevronRight, Lock } from "lucide-react";
import { HelpTip, Tooltip } from "../../ui";
import { useT } from "../../i18n";
import { noticeText } from "../../lib/codedText";
import { ContextWave, contextLayerLabel, formatTokens, type ContextSelection, type ContextStrategy } from "../../voiceprint";
import { listWorkspaceMeetings } from "../../lib/ipc";
import type { ContextBar, ContextMode, ContextReport, ItemPref, PrivateMeeting } from "../../lib/types";
import { readWaveOpen, useWorkspaceChatStore, writeWaveOpen } from "../../stores/workspaceChatStore";
import { cn } from "../../lib/utils";
import { COLUMN } from "./column";
import { openItem, openMeeting, type ChatOpeners } from "./open";
import { contextModeOf } from "../useContextReport";
import { displayTitle } from "./titles";
import { TruncatedText } from "../../ui/TruncatedText";

/** A bar's id is "<kind>:<ref>[:<sub>]" (a bare id is its own ref). */
export function parseBar(bar: ContextBar): { kind: string; ref: string; sub: string | null } {
  const parts = bar.id.split(":");
  if (parts.length === 1) return { kind: bar.layer, ref: parts[0], sub: null };
  return { kind: parts[0], ref: parts[1], sub: parts.length > 2 ? parts.slice(2).join(":") : null };
}
/** The meeting or item a bar stands for. */
export const refOfBar = (bar: ContextBar) => parseBar(bar).ref;

export type WaveSubject = "estimate" | "answer" | "live";

// At rest the wave is a strip: only the bars (hover or focus reads one). The summary line, the
// readout and the layer legend come with the expanded view.
const STRIP_ONLY = "[&_section>div:first-child]:hidden [&_[role=status]]:hidden [&_ul]:hidden [&_[data-wave-legend]]:hidden";

/**
 * The context wave for the current question, as a 22 px strip over the composer. Click it (or
 * a bar) to expand: legend, notes and the items of a layer, where a meeting can be left out and
 * any item pinned or left out for this chat. Remembered.
 */
export function ContextPanel({
  report,
  subject,
  estimating,
  failed,
  workspaceId,
  chatId,
  excluded,
  itemPrefs,
  openers,
  short = false,
  mode: modeOverride,
}: {
  report: ContextReport | null;
  subject: WaveSubject;
  estimating: boolean;
  failed: boolean;
  workspaceId: string;
  chatId: string | null;
  excluded: string[];
  /** Saved pins and exclusions (they persist across reloads). */
  itemPrefs: ItemPref[];
  openers: ChatOpeners;
  /** The pane is short: only the one-line strip, never the expanded view. */
  short?: boolean;
  /** What this chat's model does with the material: reads it itself, asks for more, or gets a searched package. */
  /**
   * How the answer finds its material when the report does not say (the library's own estimate): what the
   * model of this chat can do. Help text follows the report's own mode when it has one.
   */
  mode?: ContextMode;
}) {
  const t = useT("chatContext");
  const mode: ContextMode = contextModeOf(report, modeOverride);
  // The preview from the backend names its mode; the library's own estimate (made before it arrives) has none.
  const estimateHelp = t(report?.mode ? "help.estimatePreview" : "help.estimate");
  const [wanted, setOpen] = useState(readWaveOpen);
  const open = wanted && !short;
  const [selection, setSelection] = useState<ContextSelection | null>(null);
  const id = useId();
  const set = (next: boolean) => {
    if (short) return;
    writeWaveOpen(next);
    setOpen(next);
  };
  // Bars with no usable name read "Removed item", never an id.
  const bars = useMemo(() => report?.bars.map((b) => ({ ...b, title: displayTitle(b.title, b.id) })) ?? [], [report]);
  const heading = t(`heading.${subject}`);
  const numbers = report
    ? t(report.estimate ? "numbersEstimate" : "numbers", { used: formatTokens(report.used), budget: formatTokens(report.budget) })
    : estimating
      ? t("estimating")
      : failed
        ? t("noEstimate")
        : "";

  return (
    <section aria-label={t("section")} className="pb-1.5">
      <div className={COLUMN}>
        <div className="flex items-center gap-2">
          <Tooltip content={t("help.toggle")}>
            <button
              type="button"
              onClick={() => set(!open)}
              aria-expanded={open}
              aria-controls={`${id}-body`}
              aria-label={t("toggleLabel", { heading, numbers: numbers || t("nothingYet") })}
              className="ui-meta inline-flex h-[22px] shrink-0 items-center gap-1 rounded text-muted-foreground outline-none transition-colors hover:text-foreground ui-focus ui-focus-sm"
            >
              <ChevronRight className={cn("h-3 w-3 transition-transform motion-reduce:transition-none", open && "rotate-90")} aria-hidden="true" />
              {t("toggle")}
            </button>
          </Tooltip>
          {!open && report && (
            <div className={cn("h-[22px] min-w-0 flex-1 overflow-hidden", STRIP_ONLY)}>
              <ContextWave
                bars={bars}
                window={report.window}
                budget={report.budget}
                used={report.used}
                estimate={report.estimate}
                layers={report.layers}
                strategy={report.strategy}
                mode={mode}
                estimateHelp={estimateHelp}
                height={22}
                onSelect={(sel) => {
                  setSelection(sel);
                  set(true);
                }}
              />
            </div>
          )}
          {(open || !report) && <span className="flex-1" />}
          <span className="ui-meta shrink-0 tabular-nums text-muted-foreground" aria-live="polite">
            {numbers}
          </span>
          {/* open: the graph's own summary line carries the one estimate help */}
          {!open && report?.estimate && <HelpTip label={t("estimateLabel")} body={estimateHelp} />}
        </div>
        {open && (
          <div id={`${id}-body`} className="pb-1 pt-1">
            <p className="ui-meta pb-1 font-medium text-foreground">{heading}</p>
            {report ? (
              <>
                <ContextWave bars={bars} window={report.window} budget={report.budget} used={report.used} estimate={report.estimate} layers={report.layers} strategy={report.strategy} mode={mode} estimateHelp={estimateHelp} privateMeetings={report.private_meetings} height={52} onSelect={setSelection} />
                <p className="ui-meta mt-1.5 text-muted-foreground">
                  {report.strategy === "full" ? t("strategy.full") : t("strategy.ladder", { context: mode })}
                  {report.omitted > 0 ? ` ${t("omitted", { count: report.omitted })}` : ""}
                </p>
                {report.notices.map(noticeText).map((n) => (
                  <p key={n} className="ui-meta mt-0.5 text-foreground/80">
                    {n}
                  </p>
                ))}
              </>
            ) : (
              <p className="ui-meta py-2 text-muted-foreground">{failed ? t("empty.failed") : estimating ? t("empty.estimating") : t("empty.idle")}</p>
            )}
            <PrefList prefs={itemPrefs} chatId={chatId} />
            {selection && (
              <Inspector
                selection={selection}
                strategy={report?.strategy ?? "ladder"}
                mode={mode}
                privateMeetings={report?.private_meetings}
                workspaceId={workspaceId}
                chatId={chatId}
                excluded={excluded}
                itemPrefs={itemPrefs}
                openers={openers}
                onClose={() => setSelection(null)}
              />
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** Opens what a bar stands for, by its own kind: a meeting at its moment, a document, a folder file or a talking point. */
export function openBar(openers: ChatOpeners, kind: string, ref: string, sub: string | null) {
  if (kind === "meeting" || kind === "meetings" || kind === "transcript") {
    const at = sub !== null && /^\d+$/.test(sub) ? Number(sub) : null;
    return openMeeting(openers, ref, at);
  }
  if (kind === "talking_point" || kind === "talking_points") return openItem(openers, "talking_point", ref, sub);
  if (kind === "folder" || kind === "folders") return openItem(openers, "folder", ref, sub);
  return openItem(openers, "document", ref, sub);
}

function saved_title(prefs: ItemPref[], kind: string, ref: string): string | undefined {
  return prefs.find((p) => p.kind === kind && p.ref_id === ref)?.title;
}

/** The catalog key for the "<n> tokens, pinned, left out" line of an item. */
function tokensKey(pinned: boolean, kept: boolean, included: boolean): string {
  if (kept) return pinned ? "inspector.tokensPinnedLeftOut" : "inspector.tokensLeftOut";
  if (!included) return pinned ? "inspector.tokensPinnedDidntFit" : "inspector.tokensDidntFit";
  return pinned ? "inspector.tokensPinned" : "inspector.tokens";
}

const rowBtn =
  "ui-meta rounded px-1.5 py-0.5 text-foreground outline-none hover:bg-accent ui-focus ui-focus-sm";

/** How many of the newest meetings send their summary (or extract) with every question (`RECENT_CARDS` in context_plan.rs). */
const RECENT_SUMMARIES = 10;

/** What the list of meetings tells the inspector: which are the newest, and which have a summary (the rest send an extract). */
interface MeetingFacts {
  newest: Set<string>;
  summarized: Set<string>;
}

/**
 * The newest meetings of this workspace that the chat can use (null until known, or when they can't be listed): the
 * ones whose summary goes with every question. Any other one in the list is there because the question matched it.
 * Also which meetings have a summary, so a row can say "summary" or "extract".
 */
function useNewestMeetings(workspaceId: string, wanted: boolean, excluded: string[]): MeetingFacts | null {
  const [newest, setNewest] = useState<MeetingFacts | null>(null);
  const left = excluded.join(",");
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    listWorkspaceMeetings(workspaceId, null, 500, 0)
      .then((page) => {
        if (!live) return;
        const out = new Set(left ? left.split(",") : []);
        const usable = [...page.meetings].filter((m) => !out.has(m.id) && !m.ai_private).sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time));
        setNewest({
          newest: new Set(usable.slice(0, RECENT_SUMMARIES).map((m) => m.id)),
          summarized: new Set(page.meetings.filter((m) => m.has_summary).map((m) => m.id)),
        });
      })
      .catch(() => {
        if (live) setNewest(null);
      });
    return () => {
      live = false;
    };
  }, [workspaceId, wanted, left]);
  return newest;
}

function Inspector({
  selection,
  strategy,
  mode,
  privateMeetings,
  workspaceId,
  chatId,
  excluded,
  itemPrefs,
  openers,
  onClose,
}: {
  selection: ContextSelection;
  strategy: ContextStrategy;
  mode: ContextMode;
  /** Meetings kept out of AI: listed with a lock under the summaries, never sent. */
  privateMeetings?: PrivateMeeting[];
  workspaceId: string;
  chatId: string | null;
  excluded: string[];
  itemPrefs: ItemPref[];
  openers: ChatOpeners;
  onClose: () => void;
}) {
  const t = useT("chatContext");
  const shown = selection.bars.slice(0, 12);
  const store = useWorkspaceChatStore;
  // The meetings of the legend are the summaries (or extracts) sent with the question: say so, and why each one is there.
  const summaries = selection.layer === "meetings" && strategy !== "full";
  const list = summaries && mode === "agent";
  const facts = useNewestMeetings(workspaceId, summaries && !list, excluded);
  const newest = facts?.newest ?? null;
  const title = summaries ? t("inspector.summariesTitle", { context: mode }) : contextLayerLabel(selection.layer, strategy, mode);
  return (
    <div role="region" aria-label={summaries ? t("inspector.summariesLabel", { context: mode }) : t("inspector.label", { layer: title })} className="mt-2 rounded-lg border border-border bg-card px-3 py-2">
      <div className="flex items-center justify-between">
        <p className="ui-section flex items-center gap-1.5 text-foreground">
          {title}
          {summaries && <HelpTip label={t("inspector.summariesTitle", { context: mode })} body={t("inspector.summariesHelp", { context: mode })} />}
        </p>
        <button type="button" onClick={onClose} className={cn(rowBtn, "text-muted-foreground")}>
          {t("inspector.close")}
        </button>
      </div>
      <ul className="mt-1 divide-y divide-border/50">
        {shown.map((bar) => {
          const { kind, ref, sub } = parseBar(bar);
          const isList = kind === "meeting_list";
          const meeting = bar.layer === "meetings" && !isList;
          const left = excluded.includes(ref);
          const saved = itemPrefs.find((p) => p.kind === kind && p.ref_id === ref)?.pref;
          const pinned = bar.pinned || saved === "pin";
          const kept = saved === "exclude";
          const fixed = bar.layer === "instructions" || bar.layer === "conversation" || isList;
          // why a summary is sent: it is one of the newest meetings, or the question matched it (a pinned one says "pinned" already)
          const why = !summaries || pinned ? null : bar.why ? (bar.why === "recent" ? "newest" : "matches") : !newest ? null : newest.has(ref) ? "newest" : "matches";
          // what is sent of a meeting that is not pinned: its summary, or a short extract of its transcript when it has none
          const sentKind = summaries && !pinned && facts ? (facts.summarized.has(ref) ? "summary" : "extract") : null;
          return (
            <li key={bar.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5">
              <TruncatedText text={displayTitle(bar.title || saved_title(itemPrefs, kind, ref), bar.id)} className="ui-body min-w-0 flex-1 text-foreground" />
              {sentKind && (
                <Tooltip content={t(`inspector.kindHelp.${sentKind}`)}>
                  <span data-summary-kind={sentKind} tabIndex={0} className="ui-meta cursor-help text-muted-foreground outline-none ui-focus ui-focus-sm">
                    {t(`inspector.kind.${sentKind}`)}
                  </span>
                </Tooltip>
              )}
              {why && (
                <span data-summary-why={why} className="ui-meta text-muted-foreground">
                  {t(`inspector.why.${why}`)}
                </span>
              )}
              <span className="ui-meta tabular-nums text-muted-foreground">
                {t(tokensKey(pinned, kept, bar.included), { tokens: formatTokens(bar.tokens) })}
              </span>
              {!fixed && (
                <Tooltip content={t("help.open")}>
                  <button type="button" onClick={() => openBar(openers, kind, ref, sub)} className={rowBtn}>
                    {t("inspector.open")}
                  </button>
                </Tooltip>
              )}
              {!fixed && chatId && (
                <Tooltip content={t(pinned ? "help.unpin" : "help.pin")}>
                  <button
                    type="button"
                    onClick={() => void store.getState().setItemPref(chatId, kind, ref, pinned ? "default" : "pin")}
                    className={rowBtn}
                  >
                    {t(pinned ? "inspector.unpin" : "inspector.pin")}
                  </button>
                </Tooltip>
              )}
              {meeting && chatId && (
                <Tooltip content={t(left ? "help.useInChat" : "help.leaveOutMeeting")}>
                  <button type="button" onClick={() => void store.getState().setMeetingIncluded(workspaceId, chatId, ref, left)} className={rowBtn}>
                    {t(left ? "inspector.useInChat" : "inspector.leaveOut")}
                  </button>
                </Tooltip>
              )}
              {!meeting && !fixed && chatId && (
                <Tooltip content={t(kept ? "help.useInChat" : "help.leaveOutItem")}>
                  <button type="button" onClick={() => void store.getState().setItemPref(chatId, kind, ref, kept ? "default" : "exclude")} className={rowBtn}>
                    {t(kept ? "inspector.useInChat" : "inspector.leaveOut")}
                  </button>
                </Tooltip>
              )}
            </li>
          );
        })}
        {summaries &&
          (privateMeetings ?? []).map((m) => (
            <li key={`private:${m.id}`} data-private-meeting={m.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5">
              <Lock className="h-3 w-3 shrink-0 text-warning" aria-hidden="true" />
              <TruncatedText text={displayTitle(m.title, m.id)} className="ui-body min-w-0 flex-1 text-foreground" />
              <Tooltip content={t("inspector.keptOutOfAiHelp")}>
                <span tabIndex={0} className="ui-meta cursor-help rounded-sm text-muted-foreground outline-none ui-focus ui-focus-sm">
                  {t("inspector.keptOutOfAi")}
                </span>
              </Tooltip>
            </li>
          ))}
      </ul>
      {selection.bars.length > shown.length && <p className="ui-meta mt-1 text-muted-foreground">{t("inspector.more", { count: selection.bars.length - shown.length })}</p>}
    </div>
  );
}

/** The pins and exclusions saved for this chat, by name (never by id); each can be put back. */
function PrefList({ prefs, chatId }: { prefs: ItemPref[]; chatId: string | null }) {
  const t = useT("chatContext");
  const set = prefs.filter((p) => p.pref === "pin" || p.pref === "exclude");
  if (set.length === 0) return null;
  return (
    <ul aria-label={t("prefs.label")} className="mt-2 space-y-0.5">
      {set.map((p) => (
        <li key={`${p.kind}:${p.ref_id}`} className="flex items-center gap-2">
          <TruncatedText text={displayTitle(p.title, p.ref_id)} className="ui-body min-w-0 flex-1 text-foreground" />
          <span className="ui-meta text-muted-foreground">{p.pref === "pin" ? t("prefs.pinned") : t("prefs.leftOut")}</span>
          {chatId && (
            <Tooltip content={t(p.pref === "pin" ? "help.unpin" : "help.useAgain")}>
              <button
                type="button"
                onClick={() => void useWorkspaceChatStore.getState().setItemPref(chatId, p.kind, p.ref_id, "default")}
                className={rowBtn}
              >
                {p.pref === "pin" ? t("prefs.unpin") : t("prefs.useAgain")}
              </button>
            </Tooltip>
          )}
        </li>
      ))}
    </ul>
  );
}
