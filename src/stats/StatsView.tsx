import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { Button, HelpTip, Segmented, Tooltip } from "../ui";
import { useT } from "../i18n";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { formatBytes } from "../lib/retentionConfig";
import type { StatsPeriod, StatsReport, WorkspaceSummary } from "../lib/types";
import { Bars } from "./Bars";
import { Heatmap, SIDE_COLORS, Sparkline, SplitBar } from "./charts";
import { formatHours, formatSpan, meetingsText, periodLabel, sharePercent, type T } from "./format";
import { PaceChart, paceHeadline } from "./PaceChart";
import { TalkWeeks } from "./TalkWeeks";
import { useStats } from "./useStats";
import { WhenGrid } from "./WhenGrid";
import { workspaceDisplayName } from "../lib/displayNames";
import { TruncatedText } from "../ui/TruncatedText";

const PERIODS: StatsPeriod[] = ["month", "quarter", "year"];

/** One block of the page: a title with its "how it's counted" help, an optional hint, the content. */
function Section({ title, help, hint, children }: { title: string; help: string; hint?: string; children: ReactNode }) {
  const t = useT("stats");
  return (
    <section aria-label={title} data-help-row="" className="border-t border-border pt-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <div className="flex items-center">
          <h2 className="ui-section text-foreground">{title}</h2>
          <HelpTip label={title} title={t("how")} body={help} className="ml-0.5 self-center" />
        </div>
        {hint && <p className="ui-meta text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="ui-body text-muted-foreground">{children}</p>;
}

function Dot({ color, shape = "circle" }: { color: string; shape?: "circle" | "square" }) {
  return (
    <svg width={8} height={8} aria-hidden="true" className="shrink-0">
      {shape === "circle" ? <circle cx={4} cy={4} r={4} fill={color} /> : <rect width={8} height={8} fill={color} />}
    </svg>
  );
}

/** A figure with its name under it. */
function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <p className="text-xl font-semibold leading-none tracking-tight text-foreground tabular-nums">{value}</p>
      <p className="ui-meta mt-1.5 text-muted-foreground">{label}</p>
    </div>
  );
}

function OpenMeeting({ id, onOpen }: { id: string; onOpen: (id: string) => void }) {
  const t = useT("stats");
  return (
    <Tooltip content={t("openMeetingHelp")}>
      <Button variant="ghost" size="sm" onClick={() => onOpen(id)}>
        {t("openMeeting")}
      </Button>
    </Tooltip>
  );
}

function Hours({ report, t }: { report: StatsReport; t: T }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
      <div>
        <p className="text-4xl font-semibold leading-none tracking-tight text-foreground" data-testid="stats-hours">
          {formatHours(report.seconds, t)}
        </p>
        <p className="ui-body mt-2 text-muted-foreground">{t("hours.in", { meetings: meetingsText(report.meetings, t), period: periodLabel(report.period, report.period_start, t) })}</p>
      </div>
      <div className="flex flex-col items-start gap-1 sm:items-end">
        <Sparkline weeks={report.weeks} />
        <p className="ui-meta text-muted-foreground">{t("hours.last12")}</p>
      </div>
    </div>
  );
}

function TalkBalance({ report, t }: { report: StatsReport; t: T }) {
  const { you_words: you, them_words: them } = report.talk;
  const youPct = sharePercent(you, them);
  if (youPct === null) return <Empty>{t("talk.empty")}</Empty>;
  const themPct = 100 - youPct;
  const anyWeek = report.talk_weeks.some((w) => w.you_words + w.them_words > 0);
  return (
    <div>
      <SplitBar a={you} b={them} colorA={SIDE_COLORS.you} colorB={SIDE_COLORS.them} label={t("talk.splitLabel", { you: youPct, them: themPct })} />
      <p className="ui-body mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Dot color={SIDE_COLORS.you} /> {t("talk.youShare", { pct: youPct })}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Dot color={SIDE_COLORS.them} shape="square" /> {t("talk.themShare", { pct: themPct })}
        </span>
      </p>
      {anyWeek && (
        <div className="mt-4">
          <p className="ui-meta mb-1.5 text-muted-foreground">{t("talk.weeksTitle")}</p>
          <TalkWeeks weeks={report.talk_weeks} />
        </div>
      )}
    </div>
  );
}

function Pace({ report, t }: { report: StatsReport; t: T }) {
  const headline = paceHeadline(report.pace_wpm, report.them_pace_wpm, t);
  if (!headline) return <Empty>{t("pace.empty")}</Empty>;
  return (
    <div>
      <p className="mb-2 flex flex-wrap items-baseline gap-x-1.5" data-testid="pace-headline">
        <span className="text-2xl font-semibold tracking-tight text-foreground">{headline}</span>
      </p>
      <PaceChart you={report.pace} them={report.them_pace} />
    </div>
  );
}

function Turns({ report, t, onOpenMeeting }: { report: StatsReport; t: T; onOpenMeeting: (id: string) => void }) {
  const { turns } = report;
  if (turns.you_turns + turns.them_turns === 0) return <Empty>{t("turns.empty")}</Empty>;
  const row = (key: "you" | "them", avg: number | null, count: number) => ({
    key,
    label: t(`side.${key}`),
    value: avg ?? 0,
    text: avg === null ? t("table.none") : t("turns.row", { length: formatSpan(avg, t), turns: t("count.turns", { count }) }),
    color: key === "you" ? SIDE_COLORS.you : SIDE_COLORS.them,
    marker: key === "you" ? ("circle" as const) : ("square" as const),
  });
  return (
    <div>
      <Bars label={t("turns.barsLabel")} rows={[row("you", turns.you_avg_seconds, turns.you_turns), row("them", turns.them_avg_seconds, turns.them_turns)]} />
      {turns.longest_you && (
        <p className="ui-body mt-3 flex flex-wrap items-center gap-x-2 text-foreground">
          <span>{t("turns.longest", { length: formatSpan(turns.longest_you.seconds, t) })}</span>
          <OpenMeeting id={turns.longest_you.meeting_id} onOpen={onOpenMeeting} />
        </p>
      )}
    </div>
  );
}

function Length({ report, t, onOpenMeeting }: { report: StatsReport; t: T; onOpenMeeting: (id: string) => void }) {
  const { length } = report;
  if (length.avg_seconds === null) return <Empty>{t("length.empty")}</Empty>;
  const b = length.buckets;
  const bucket = (key: string, value: number) => ({ key, label: t(`length.bucket.${key}`), value, text: meetingsText(value, t), color: "hsl(var(--primary))" });
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-x-8 gap-y-3">
        <Figure value={formatSpan(length.avg_seconds, t)} label={t("length.average")} />
        <Figure value={length.median_seconds === null ? t("table.none") : formatSpan(length.median_seconds, t)} label={t("length.median")} />
        <Figure value={length.longest_seconds === null ? t("table.none") : formatSpan(length.longest_seconds, t)} label={t("length.longest")} />
      </div>
      <Bars
        label={t("length.barsLabel")}
        rows={[bucket("under15", b.under_15), bucket("to30", b.from_15_to_30), bucket("to60", b.from_30_to_60), bucket("over60", b.over_60)]}
      />
      {length.longest_meeting_id && (
        <p className="mt-2">
          <OpenMeeting id={length.longest_meeting_id} onOpen={onOpenMeeting} />
        </p>
      )}
    </div>
  );
}

function Kinds({ report, t }: { report: StatsReport; t: T }) {
  const { online, in_person, imported } = report.kinds;
  const row = (key: string, value: number) => ({ key, label: t(`kinds.${key}`), value, text: meetingsText(value, t), color: "hsl(var(--primary))" });
  return <Bars label={t("kinds.barsLabel")} rows={[row("online", online), row("inPerson", in_person), row("imported", imported)]} />;
}

function FollowThrough({ report, t }: { report: StatsReport; t: T }) {
  const { done, open } = report.follow;
  const total = done + open;
  if (total === 0) return <Empty>{t("follow.empty")}</Empty>;
  return (
    <div>
      <SplitBar a={done} b={open} colorA={SIDE_COLORS.done} colorB={SIDE_COLORS.open} label={t("follow.label", { done, total, open })} />
      <p className="ui-body mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Dot color={SIDE_COLORS.done} /> {t("follow.done", { count: done })}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Dot color={SIDE_COLORS.open} shape="square" /> {t("follow.open", { count: open })}
        </span>
      </p>
    </div>
  );
}

function Storage({ report, t }: { report: StatsReport; t: T }) {
  const { count, bytes } = report.recordings;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="ui-body text-foreground">{count === 0 ? t("storage.none") : t("storage.some", { size: formatBytes(bytes), recordings: t("count.recordings", { count }) })}</p>
      <Tooltip content={t("storage.changeHelp")}>
        <Button variant="ghost" size="sm" onClick={() => useMeetingStore.getState().openSettings("general")}>
          {t("storage.change")}
        </Button>
      </Tooltip>
    </div>
  );
}

/**
 * The Stats view: hours first, then when, how long, who talked and how fast, what got done and what
 * the recordings take. One column that reads top to bottom and fits the launcher at its smallest.
 * Whose meetings and which period are remembered between visits.
 */
export function StatsView({ workspace, onOpenMeeting }: { workspace: WorkspaceSummary; onOpenMeeting: (meetingId: string) => void }) {
  const t = useT("stats");
  const setView = useWorkspaceStore((s) => s.setView);
  const statsScope = useConfigStore((s) => s.statsScope);
  const period = useConfigStore((s) => s.statsPeriod);
  const setStatsScope = useConfigStore((s) => s.setStatsScope);
  const setStatsPeriod = useConfigStore((s) => s.setStatsPeriod);
  // A remembered workspace means "the one that is open": the view follows the rail.
  const scopeKind = statsScope === "all" ? "all" : "workspace";
  const scope = scopeKind === "all" ? "all" : workspace.id;
  const workspaceName = workspaceDisplayName(workspace, t);
  const { report, loading, failed, error } = useStats(scope, period);

  return (
    <div className="h-full overflow-y-auto" data-testid="stats-view">
      <div className="mx-auto max-w-3xl px-6 pb-12 pt-5">
        <Button variant="ghost" size="sm" onClick={() => setView("home")} className="-ml-2">
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {t("back", { name: workspaceName })}
        </Button>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h1 className="ui-title text-foreground">{t("title")}</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div data-help-row="" className="flex items-center">
              <Segmented
                label={t("scope.label")}
                value={scopeKind}
                onChange={(kind) => setStatsScope(kind === "all" ? "all" : workspace.id)}
                options={[
                  { value: "workspace", label: <TruncatedText text={workspaceName} className="block max-w-[10rem]" />, ariaLabel: t("scope.workspace", { name: workspaceName }) },
                  { value: "all", label: t("scope.all") },
                ]}
              />
              <HelpTip label={t("scope.label")} body={t("scope.help")} className="ml-0.5" />
            </div>
            <div data-help-row="" className="flex items-center">
              <Segmented label={t("period.label")} value={period} onChange={setStatsPeriod} options={PERIODS.map((p) => ({ value: p, label: t(`period.${p}`) }))} />
              <HelpTip label={t("period.label")} body={t("period.help")} className="ml-0.5" />
            </div>
          </div>
        </div>

        <div className="mt-6 space-y-7" aria-busy={loading}>
          {failed && (
            <p role="alert" className="ui-body text-destructive-text">
              {error ?? t("error.unreadable")}
            </p>
          )}
          {!report && loading && <p className="ui-body text-muted-foreground">{t("counting")}</p>}
          {report && (
            <>
              <Hours report={report} t={t} />
              {report.meetings === 0 && <p className="ui-body text-muted-foreground">{t("noMeetings")}</p>}

              <Section title={t("year.title")} help={t("year.help")} hint={t("year.hint")}>
                <Heatmap from={report.heatmap_from} today={report.today} days={report.days} />
              </Section>

              {report.meetings > 0 && (
                <>
                  <Section title={t("when.title")} help={t("when.help")}>
                    <WhenGrid cells={report.when} />
                  </Section>
                  <Section title={t("length.title")} help={t("length.help")}>
                    <Length report={report} t={t} onOpenMeeting={onOpenMeeting} />
                  </Section>
                  <Section title={t("kinds.title")} help={t("kinds.help")}>
                    <Kinds report={report} t={t} />
                  </Section>
                  <Section title={t("talk.title")} help={t("talk.help")} hint={t("talk.hint")}>
                    <TalkBalance report={report} t={t} />
                  </Section>
                  <Section title={t("pace.title")} help={t("pace.help")} hint={t("pace.hint")}>
                    <Pace report={report} t={t} />
                  </Section>
                  <Section title={t("turns.title")} help={t("turns.help")}>
                    <Turns report={report} t={t} onOpenMeeting={onOpenMeeting} />
                  </Section>
                  <Section title={t("follow.title")} help={t("follow.help")}>
                    <FollowThrough report={report} t={t} />
                  </Section>
                </>
              )}

              <Section title={t("storage.title")} help={t("storage.help")} hint={scopeKind === "all" ? t("scope.all") : workspaceName}>
                <Storage report={report} t={t} />
              </Section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
