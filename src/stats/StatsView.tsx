import { useState, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { Button, Segmented } from "../ui";
import { useMeetingStore } from "../stores/meetingStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { formatBytes } from "../lib/retentionConfig";
import type { StatsPeriod, StatsReport, WorkspaceSummary } from "../lib/types";
import { Heatmap, PaceChart, SIDE_COLORS, Sparkline, SplitBar } from "./charts";
import { formatHours, periodLabel, sharePercent } from "./format";
import { useStats } from "./useStats";

const PERIODS = [
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
  { value: "year", label: "Year" },
] as const;

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="border-t border-border pt-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <h2 className="ui-section text-foreground">{title}</h2>
        {hint && <p className="ui-meta text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Dot({ color }: { color: string }) {
  return <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full" style={{ background: color }} />;
}

function Hours({ report }: { report: StatsReport }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
      <div>
        <p className="text-4xl font-semibold leading-none tracking-tight text-foreground" data-testid="stats-hours">
          {formatHours(report.seconds)}
        </p>
        <p className="ui-body mt-2 text-muted-foreground">
          in {plural(report.meetings, "meeting", "meetings")}, {periodLabel(report.period, report.period_start)}
        </p>
      </div>
      <div className="flex flex-col items-start gap-1 sm:items-end">
        <Sparkline weeks={report.weeks} />
        <p className="ui-meta text-muted-foreground">Last 12 weeks</p>
      </div>
    </div>
  );
}

function TalkBalance({ report }: { report: StatsReport }) {
  const { you_words: you, them_words: them } = report.talk;
  const youPct = sharePercent(you, them);
  if (youPct === null) return <p className="ui-body text-muted-foreground">No transcript to measure in this period.</p>;
  const themPct = 100 - youPct;
  return (
    <div>
      <SplitBar a={you} b={them} colorA={SIDE_COLORS.you} colorB={SIDE_COLORS.them} label={`Share of words: You ${youPct} percent, Them ${themPct} percent.`} />
      <p className="ui-body mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Dot color={SIDE_COLORS.you} /> You {youPct}%
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Dot color={SIDE_COLORS.them} /> Them {themPct}%
        </span>
      </p>
    </div>
  );
}

function Pace({ report }: { report: StatsReport }) {
  if (report.pace.length === 0) {
    return <p className="ui-body text-muted-foreground">Not enough of your speech in this period yet. A pace needs a meeting where you spoke at least 30 words.</p>;
  }
  return (
    <div>
      <p className="mb-1 flex items-baseline gap-1.5">
        <span className="text-2xl font-semibold tracking-tight text-foreground">{report.pace_wpm}</span>
        <span className="ui-body text-muted-foreground">words per minute</span>
      </p>
      <PaceChart points={report.pace} />
    </div>
  );
}

function FollowThrough({ report }: { report: StatsReport }) {
  const { done, open } = report.follow;
  const total = done + open;
  if (total === 0) return <p className="ui-body text-muted-foreground">No action items in this period.</p>;
  return (
    <div>
      <SplitBar a={done} b={open} colorA={SIDE_COLORS.done} colorB={SIDE_COLORS.open} label={`Action items: ${done} of ${total} done, ${open} still open.`} />
      <p className="ui-body mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Dot color={SIDE_COLORS.done} /> {done} done
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Dot color={SIDE_COLORS.open} /> {open} open
        </span>
      </p>
    </div>
  );
}

function Storage({ report }: { report: StatsReport }) {
  const { count, bytes } = report.recordings;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="ui-body text-foreground">
        {count === 0 ? "No recordings kept." : `${formatBytes(bytes)} in ${plural(count, "recording", "recordings")}`}
      </p>
      <Button variant="ghost" size="sm" onClick={() => useMeetingStore.getState().openSettings("general")}>
        Change how long recordings are kept
      </Button>
    </div>
  );
}

/**
 * The Stats view: hours first, then when, who talked, how fast you speak, what got done and what the
 * recordings take. One column that reads top to bottom and fits the launcher at its smallest.
 */
export function StatsView({ workspace }: { workspace: WorkspaceSummary }) {
  const setView = useWorkspaceStore((s) => s.setView);
  const [scopeKind, setScopeKind] = useState<"workspace" | "all">("workspace");
  const [period, setPeriod] = useState<StatsPeriod>("month");
  const scope = scopeKind === "all" ? "all" : workspace.id;
  const { report, loading, error } = useStats(scope, period);

  return (
    <div className="h-full overflow-y-auto" data-testid="stats-view">
      <div className="mx-auto max-w-3xl px-6 pb-12 pt-5">
        <Button variant="ghost" size="sm" onClick={() => setView("home")} className="-ml-2">
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to {workspace.name}
        </Button>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h1 className="ui-title text-foreground">Stats</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="Meetings to count"
              value={scopeKind}
              onChange={setScopeKind}
              options={[
                { value: "workspace", label: <span className="block max-w-[10rem] truncate">{workspace.name}</span>, ariaLabel: `This workspace: ${workspace.name}` },
                { value: "all", label: "All workspaces" },
              ]}
            />
            <Segmented label="Period" value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ ...p }))} />
          </div>
        </div>

        <div className="mt-6 space-y-7" aria-busy={loading}>
          {error && (
            <p role="alert" className="ui-body text-destructive-text">
              {error}
            </p>
          )}
          {!report && loading && <p className="ui-body text-muted-foreground">Counting...</p>}
          {report && (
            <>
              <Hours report={report} />
              {report.meetings === 0 && <p className="ui-body text-muted-foreground">No meetings in this period. The charts below still show the year.</p>}

              <Section title="When" hint="Each square is a day; the darker, the more time in meetings.">
                <Heatmap from={report.heatmap_from} today={report.today} days={report.days} />
              </Section>

              {report.meetings > 0 && (
                <>
                  <Section title="Who talked" hint="Share of words">
                    <TalkBalance report={report} />
                  </Section>
                  <Section title="Your pace" hint="Estimated from when your lines begin">
                    <Pace report={report} />
                  </Section>
                  <Section title="Follow-through">
                    <FollowThrough report={report} />
                  </Section>
                </>
              )}

              <Section title="Recordings on disk" hint={scopeKind === "all" ? "All workspaces" : workspace.name}>
                <Storage report={report} />
              </Section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
