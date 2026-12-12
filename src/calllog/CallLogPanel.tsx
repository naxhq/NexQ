import { useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from "react";
import { useCallLogStore } from "../stores/callLogStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useTranslationStore } from "../stores/translationStore";
import { exportTranslatedTranscript } from "../lib/ipc";
import { showToast } from "../stores/toastStore";
import { CallLogEntry } from "./CallLogEntry";
import { useMeetingAgentUsage } from "../hooks/useMeetingAgentUsage";
import { useAgentStore } from "../stores/agentStore";
import { formatUsageSummary, formatCostEstimate, formatDuration, usageAttribution } from "../lib/agentUsage";
import { cliAgentName, isCliAgent } from "../lib/cliAgents";
import { useConfigStore } from "../stores/configStore";
import { Popover } from "../ui/Popover";
import { BubbleText, BubbleTitle, Tooltip } from "../ui";
import { useT } from "../i18n";
import { PromptViewer } from "./PromptViewer";
import { callLogStats, formatCompactTokens } from "./stats";
import type { LogFilterKind } from "../lib/types";
import {
  X,
  Trash2,
  Activity,
  FileSearch,
  Download,
  ChevronDown,
} from "lucide-react";

// -- Filter options ----------------------------------------------------------

const FILTER_OPTIONS: Array<{ labelKey: string; value: LogFilterKind }> = [
  { labelKey: "filter.all", value: "all" },
  { labelKey: "filter.assist", value: "Assist" },
  { labelKey: "filter.say", value: "WhatToSay" },
  { labelKey: "filter.short", value: "Shorten" },
  { labelKey: "filter.followUp", value: "FollowUp" },
  { labelKey: "filter.recap", value: "Recap" },
  { labelKey: "filter.ask", value: "AskQuestion" },
  { labelKey: "filter.errors", value: "errors" },
];

// -- Main panel component ----------------------------------------------------

export function CallLogPanel({ embedded = false, onClose }: { embedded?: boolean; onClose?: () => void } = {}) {
  const t = useT("calllog");
  // Embedded in the meeting window's dock: the dock decides when it is shown,
  // sizes it and owns Escape; the panel always draws its content.
  const storeOpen = useCallLogStore((s) => s.isOpen);
  const isOpen = embedded || storeOpen;
  const setStoreOpen = useCallLogStore((s) => s.setOpen);
  const setOpen = useCallback(
    (open: boolean) => {
      if (embedded) {
        if (!open) onClose?.();
      } else setStoreOpen(open);
    },
    [embedded, onClose, setStoreOpen],
  );
  const entries = useCallLogStore((s) => s.entries);
  const activeFilter = useCallLogStore((s) => s.activeFilter);
  const setFilter = useCallLogStore((s) => s.setFilter);
  const clearAll = useCallLogStore((s) => s.clearAll);
  const expandedEntryId = useCallLogStore((s) => s.expandedEntryId);

  // Translation state
  const meetingId = useMeetingStore((s) => s.activeMeeting?.id ?? null);
  const targetLang = useTranslationStore((s) => s.targetLang);
  const batchProgress = useTranslationStore((s) => s.batchProgress);
  const { sessions: claudeSessions, usage: claudeUsage } = useMeetingAgentUsage();
  // Session rows don't say which agent produced them: name it only while a CLI
  // agent is the active provider, else stay neutral and make no billing claim.
  const llmProvider = useConfigStore((s) => s.llmProvider);
  const statuses = useAgentStore((s) => s.statuses);
  const { label: agentLabel, apiBilled: agentApiBilled } = usageAttribution(llmProvider, statuses, cliAgentName, isCliAgent);
  // Session updates only arrive once the store has subscribed in this window
  useEffect(() => {
    useAgentStore.getState().init();
  }, []);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportBtnRef = useRef<HTMLButtonElement>(null);

  // Close on Escape (skip if settings overlay is open)
  useEffect(() => {
    if (!isOpen || embedded) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (useMeetingStore.getState().settingsOpen) return;
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isOpen, embedded, setOpen]);

  // Filter entries
  const filteredEntries = useMemo(() => {
    if (activeFilter === "all") return entries;
    if (activeFilter === "errors")
      return entries.filter((e) => e.status === "error");
    return entries.filter((e) => e.mode === activeFilter);
  }, [entries, activeFilter]);

  // Filter counts
  const filterCounts = useMemo(() => {
    const counts: Record<string, number> = { all: entries.length, errors: 0 };
    for (const e of entries) {
      counts[e.mode] = (counts[e.mode] ?? 0) + 1;
      if (e.status === "error") counts.errors++;
    }
    return counts;
  }, [entries]);

  // Performance stats
  const stats = useMemo(() => callLogStats(entries), [entries]);

  // Selected entry for detail view
  const selectedEntry = useMemo(
    () => entries.find((e) => e.id === expandedEntryId) ?? null,
    [entries, expandedEntryId]
  );

  // Export translated transcript
  const handleExport = useCallback(async (format: string) => {
    if (!meetingId) return;
    try {
      const content = await exportTranslatedTranscript(meetingId, targetLang, format);
      if (format === "clipboard") {
        await navigator.clipboard.writeText(content);
        showToast(t("panel.copied"), "success");
      } else {
        const blob = new Blob([content], { type: "text/plain" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `transcript-${format.replace("_", "-")}.${format.includes("md") ? "md" : "txt"}`;
        a.click();
        URL.revokeObjectURL(url);
        showToast(t("panel.exportDownloaded"), "success");
      }
    } catch (err) {
      showToast(t("panel.exportFailed", { error: String(err) }), "error");
    }
    setShowExportMenu(false);
  }, [meetingId, targetLang, t]);

  const handleClose = useCallback(() => setOpen(false), [setOpen]);

  return (
    <div
      className={
        embedded
          ? "h-full min-h-0 w-full overflow-hidden"
          : `shrink-0 overflow-hidden transition-[width] duration-200 ease-out ${isOpen ? "w-[380px]" : "w-0"}`
      }
    >
      {isOpen && (
        <div
          className={
            embedded
              ? "flex h-full w-full flex-col"
              : "flex flex-col h-full w-[380px] border-l border-border/40 bg-card"
          }
        >
          {/* ── Header ── */}
          <div className="border-b border-border/30 px-3 py-2.5 shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-3.5 w-3.5 text-primary" />
                <span className="text-xs font-semibold text-foreground">
                  {t("panel.title")}
                </span>
                {entries.length > 0 && (
                  <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-meta font-medium text-primary">
                    {entries.length}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                {/* Export dropdown */}
                {meetingId && entries.length > 0 && (
                  <div className="relative">
                    <Tooltip content={t("help.export")}>
                      <button
                        ref={exportBtnRef}
                        onClick={() => setShowExportMenu((v) => !v)}
                        className="flex items-center gap-1 rounded-lg border border-border/30 bg-secondary/30 px-2 py-1 text-meta font-medium text-muted-foreground hover:bg-secondary/60 hover:text-foreground transition-colors"
                      >
                        <Download className="h-3 w-3" />
                        {t("panel.export")}
                        <ChevronDown className="h-2.5 w-2.5" />
                      </button>
                    </Tooltip>

                    <Popover open={showExportMenu} onClose={() => setShowExportMenu(false)} anchorRef={exportBtnRef} label={t("panel.exportTranscript")} align="end" className="w-52 rounded-lg shadow-lg">
                      <div className="py-1">
                          <button
                            onClick={() => handleExport("translated_txt")}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-foreground/80 hover:bg-accent/40 transition-colors"
                          >
                            {t("panel.exportTranslatedTxt")}
                          </button>
                          <button
                            onClick={() => handleExport("bilingual_txt")}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-foreground/80 hover:bg-accent/40 transition-colors"
                          >
                            {t("panel.exportBilingualTxt")}
                          </button>
                          <button
                            onClick={() => handleExport("bilingual_md")}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-foreground/80 hover:bg-accent/40 transition-colors"
                          >
                            {t("panel.exportBilingualMd")}
                          </button>
                          <div className="my-1 border-t border-border/20" />
                          <button
                            onClick={() => handleExport("clipboard")}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-foreground/80 hover:bg-accent/40 transition-colors"
                          >
                            {t("panel.copyToClipboard")}
                          </button>
                      </div>
                    </Popover>
                  </div>
                )}

                {entries.length > 0 && (
                  <Tooltip content={t("help.clearAll")}>
                    <button
                      onClick={clearAll}
                      className="rounded p-1 text-muted-foreground/50 transition-colors hover:bg-accent hover:text-destructive"
                      aria-label={t("panel.clearAll")}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </Tooltip>
                )}
                <Tooltip content={embedded ? t("panel.close") : t("panel.closeEsc")}>
                  <button
                    onClick={handleClose}
                    className="rounded p-1 text-muted-foreground/50 transition-colors hover:bg-accent hover:text-foreground"
                    aria-label={embedded ? t("panel.closeLabel") : t("panel.closeEsc")}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </Tooltip>
              </div>
            </div>

            {/* CLI agent session usage for this meeting (an estimate, not quota) */}
            {claudeSessions.length > 0 && (
              <div className="mt-2 text-meta text-muted-foreground" data-testid="claude-usage">
                <span className="font-medium text-foreground/80">{agentLabel}</span>{" "}
                <span className="tabular-nums">{formatUsageSummary(claudeUsage)}</span>
                <span className="block text-muted-foreground/70">{formatCostEstimate(claudeUsage, agentApiBilled)}</span>
              </div>
            )}

            {/* Filter chips */}
            <div className="mt-2 flex flex-wrap gap-1">
              {FILTER_OPTIONS.map(({ labelKey, value }) => {
                const count = filterCounts[value] ?? 0;
                const isActive = activeFilter === value;
                return (
                  <button
                    key={value}
                    onClick={() => setFilter(value)}
                    className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-meta font-medium transition-colors duration-100 ${
                      isActive
                        ? "bg-primary/20 text-primary ring-1 ring-primary/30"
                        : "bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground"
                    }`}
                  >
                    {t(labelKey)}
                    {count > 0 && (
                      <span
                        className={
                          isActive
                            ? "text-primary/70"
                            : "text-muted-foreground/50"
                        }
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── Stats mini-dashboard ── */}
          {stats.total > 0 && (
            <div
              className="flex items-center justify-between border-b border-border/20 bg-secondary/20 px-3 py-1.5 shrink-0"
              data-testid="call-log-stats"
            >
              <StatTile label={t("stats.calls")} value={`${stats.total}`} />
              <StatTile
                label={t("stats.avgResponse")}
                value={stats.avgLatencyMs != null ? formatDuration(stats.avgLatencyMs) : "—"}
                secondary={
                  stats.responseP95Ms != null
                    ? t("stats.p95Short", { value: formatDuration(stats.responseP95Ms) })
                    : undefined
                }
                tip={
                  stats.responseP95Ms != null && stats.avgLatencyMs != null ? (
                    <LatencyTip
                      breakdown={t("stats.breakdownAvg", {
                        avg: formatDuration(stats.avgLatencyMs),
                        p95: formatDuration(stats.responseP95Ms),
                      })}
                      calls={t("stats.fromCalls", { count: stats.responseSampleCount })}
                      explain={t(stats.responseSampleCount < 20 ? "stats.p95ExplainSmall" : "stats.p95Explain")}
                    />
                  ) : undefined
                }
              />
              <StatTile
                label={t("stats.firstWord")}
                value={stats.avgFirstTokenMs != null ? formatDuration(stats.avgFirstTokenMs) : "—"}
                secondary={
                  stats.firstTokenP95Ms != null
                    ? t("stats.p95Short", { value: formatDuration(stats.firstTokenP95Ms) })
                    : undefined
                }
                tip={
                  stats.firstTokenP95Ms != null && stats.firstTokenP50Ms != null && stats.avgFirstTokenMs != null ? (
                    <LatencyTip
                      breakdown={t("stats.breakdownFirst", {
                        avg: formatDuration(stats.avgFirstTokenMs),
                        p50: formatDuration(stats.firstTokenP50Ms),
                        p95: formatDuration(stats.firstTokenP95Ms),
                      })}
                      calls={t("stats.fromCalls", { count: stats.firstTokenSampleCount })}
                      explain={t(stats.firstTokenSampleCount < 20 ? "stats.p95ExplainSmall" : "stats.p95Explain")}
                    />
                  ) : undefined
                }
              />
              <StatTile label={t("stats.tokens")} value={formatCompactTokens(stats.totalTokens)} />
              {stats.errorCount > 0 && (
                <StatTile
                  label={t("stats.errors")}
                  value={`${stats.errorCount}`}
                  valueClass="text-red-400"
                />
              )}
            </div>
          )}

          {/* ── Batch translation progress ── */}
          {batchProgress && (
            <div className="flex items-center gap-2 px-4 py-2 bg-primary/5 border-b border-primary/10 shrink-0">
              <span className="text-meta text-primary/60 font-medium whitespace-nowrap">
                {t("panel.translating", { lang: targetLang.toUpperCase() })}
              </span>
              <div className="flex-1 h-1 rounded-full bg-border/20 overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary/50 transition-all duration-300"
                  style={{ width: `${(batchProgress.completed / batchProgress.total) * 100}%` }}
                />
              </div>
              <span className="text-meta text-primary/60 font-medium tabular-nums">
                {batchProgress.completed} / {batchProgress.total}
              </span>
            </div>
          )}

          {/* ── Two-zone layout ── */}
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Top zone: Entry list (compact, scrollable) */}
            <div
              className={`overflow-y-auto border-b border-border/20 ${
                selectedEntry ? "max-h-[45%]" : "flex-1"
              }`}
            >
              {filteredEntries.length === 0 ? (
                <div className="flex h-full min-h-[100px] flex-col items-center justify-center gap-2 text-muted-foreground/60">
                  <FileSearch className="h-6 w-6" />
                  <span className="text-xs">
                    {entries.length === 0
                      ? t("panel.empty")
                      : t("panel.noMatch")}
                  </span>
                </div>
              ) : (
                <div className="flex flex-col gap-0.5 p-1.5">
                  {filteredEntries.map((entry) => (
                    <CallLogEntry
                      key={entry.id}
                      entry={entry}
                      isSelected={entry.id === expandedEntryId}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Bottom zone: Selected entry detail */}
            {selectedEntry ? (
              <div className="flex-1 min-h-0 overflow-hidden">
                <PromptViewer entry={selectedEntry} />
              </div>
            ) : (
              filteredEntries.length > 0 && (
                <div className="flex-1 flex items-center justify-center text-muted-foreground/60">
                  <span className="text-xs">
                    {t("panel.pickEntry")}
                  </span>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// -- Internal stat tile component --------------------------------------------

/** Hover help of a latency tile: the average with its percentiles, the call count, what P95 means. */
function LatencyTip({ breakdown, calls, explain }: { breakdown: string; calls: string; explain: string }) {
  return (
    <>
      <BubbleTitle>{breakdown}</BubbleTitle>
      <BubbleText>{calls}</BubbleText>
      <BubbleText muted>{explain}</BubbleText>
    </>
  );
}

function StatTile({
  label,
  value,
  valueClass = "text-foreground",
  secondary,
  tip,
}: {
  label: string;
  value: string;
  valueClass?: string;
  /** A quieter figure beside the value (the P95). */
  secondary?: string;
  /** Hover and keyboard help; the tile becomes focusable when it has one. */
  tip?: ReactNode;
}) {
  const tile = (
    <div className={`flex flex-col items-center${tip ? " ui-focus rounded" : ""}`} tabIndex={tip ? 0 : undefined}>
      <span className="flex items-baseline gap-1">
        <span className={`text-xs font-medium tabular-nums ${valueClass}`}>{value}</span>
        {secondary && <span className="text-meta tabular-nums text-muted-foreground">{secondary}</span>}
      </span>
      <span className="text-center text-meta text-muted-foreground/50">{label}</span>
    </div>
  );
  return tip ? <Tooltip content={tip}>{tile}</Tooltip> : tile;
}
