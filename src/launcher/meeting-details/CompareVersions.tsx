import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import type { TFunction } from "i18next";
import { Button, ModalLayer, Select } from "../../ui";
import { getTranscriptVersionLines } from "../../lib/ipc";
import type { Speaker, TranscriptVersion, TranscriptVersionLine } from "../../lib/types";
import { compareOnMeetingClock, type ComparedRow, type MarkedWord } from "../../lib/wordDiff";
import { formatTimestamp } from "../../lib/utils";
import { remoteSpeakerDisplayName, speakerSideDisplayLabel } from "../../lib/displayNames";
import { useT } from "../../i18n";
import { versionName } from "./versionText";

/** "User" -> "You", "Them" + tag S2 -> "Speaker 2". */
function speakerOf(line: TranscriptVersionLine, t: TFunction): string {
  if (line.speaker_tag) return remoteSpeakerDisplayName(line.speaker_tag, t);
  return speakerSideDisplayLabel(line.speaker as Speaker, t);
}

/**
 * The words of one side. A stretch of words marked the same way is one run, so a screen reader hears
 * "Removed: ..." once, and sighted users get more than colour: removed words are struck through, added
 * ones underlined, replaced ones underlined with a wave.
 */
export function MarkedRuns({ words, side }: { words: MarkedWord[]; side: "left" | "right" }) {
  const t = useT("meetingTranscript");
  const runs: { kind: MarkedWord["kind"]; text: string }[] = [];
  for (const w of words) {
    const last = runs[runs.length - 1];
    if (last && last.kind === w.kind) last.text += ` ${w.text}`;
    else runs.push({ kind: w.kind, text: w.text });
  }
  return (
    <>
      {runs.map((run, i) => {
        const gap = i > 0 ? " " : "";
        if (run.kind === "same") return <span key={i}>{gap}{run.text}</span>;
        if (run.kind === "remove")
          return (
            <span key={i}>
              {gap}
              <del data-kind="remove" className="rounded-sm bg-destructive/10 px-px text-foreground line-through decoration-destructive decoration-2">
                <span className="sr-only">{side === "left" ? t("compare.onlyInThisRemoved") : t("compare.onlyInOtherRemoved")} </span>
                {run.text}
              </del>
            </span>
          );
        if (run.kind === "add")
          return (
            <span key={i}>
              {gap}
              <ins data-kind="add" className="rounded-sm bg-success/15 px-px text-foreground underline decoration-success decoration-2 underline-offset-[3px]">
                <span className="sr-only">{t("compare.addedPrefix")} </span>
                {run.text}
              </ins>
            </span>
          );
        return (
          <span key={i}>
            {gap}
            <mark data-kind="change" className="rounded-sm bg-warning/15 px-px text-foreground underline decoration-warning decoration-wavy decoration-1 underline-offset-[3px]">
              <span className="sr-only">{t("compare.changedPrefix")} </span>
              {run.text}
            </mark>
          </span>
        );
      })}
    </>
  );
}

function Cell({ lines, words, side }: { lines: TranscriptVersionLine[]; words: MarkedWord[]; side: "left" | "right" }) {
  const t = useT("meetingTranscript");
  if (lines.length === 0) return <span className="text-muted-foreground">{t("compare.nothingHere")}</span>;
  // The speakers of the lines in this stretch, then the words with their marks.
  const speakers = Array.from(new Set(lines.map((l) => speakerOf(l, t)))).join(", ");
  return (
    <>
      <span className="ui-meta block font-semibold text-muted-foreground">{speakers}</span>
      <span className="ui-body block leading-relaxed">
        <MarkedRuns words={words} side={side} />
      </span>
    </>
  );
}

interface CompareProps {
  open: boolean;
  onClose: () => void;
  meetingId: string;
  /** Epoch ms of the meeting start (the time column counts from it). */
  meetingStartMs: number;
  versions: TranscriptVersion[];
  /** The two versions to start with. */
  leftId: string | null;
  rightId: string | null;
}

/**
 * Two transcripts of one meeting side by side, lined up by the time things were said, with the words that
 * differ marked. The header says how many differ. Keyboard: the table scrolls with the arrow keys, and
 * "Next difference" and "Previous difference" move focus from one differing row to the next.
 */
export function CompareVersions({ open, onClose, meetingId, meetingStartMs, versions, leftId: startLeft, rightId: startRight }: CompareProps) {
  const [leftId, setLeftId] = useState<string | null>(startLeft);
  const [rightId, setRightId] = useState<string | null>(startRight);
  const [loaded, setLoaded] = useState<Record<string, TranscriptVersionLine[]>>({});
  const t = useT("meetingTranscript");
  const [error, setError] = useState(false);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const captionId = useId();

  useEffect(() => {
    if (!open) return;
    setLeftId(startLeft);
    setRightId(startRight);
    cursor.current = -1;
  }, [open, startLeft, startRight]);

  // Fetch the lines of what is picked, once each.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    for (const id of [leftId, rightId]) {
      if (!id || loaded[id]) continue;
      getTranscriptVersionLines(meetingId, id)
        .then((lines) => {
          if (!cancelled) setLoaded((prev) => ({ ...prev, [id]: lines }));
        })
        .catch(() => {
          if (!cancelled) setError(true);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [open, meetingId, leftId, rightId, loaded]);

  const left = leftId ? loaded[leftId] : undefined;
  const right = rightId ? loaded[rightId] : undefined;
  const comparison = useMemo(() => (left && right ? compareOnMeetingClock(left, right, meetingStartMs) : null), [left, right, meetingStartMs]);
  const differing = useMemo(() => (comparison ? comparison.rows.map((r, i) => (r.diff.differ > 0 ? i : -1)).filter((i) => i >= 0) : []), [comparison]);
  const options = useMemo(() => versions.map((v) => ({ value: v.id, label: versionName(v), description: v.is_active ? t("versions.inUse") : undefined })), [versions, t]);

  // Where the last jump went: pressing a button moves focus to the button, so the row is remembered here.
  const cursor = useRef(-1);
  useEffect(() => {
    cursor.current = -1;
  }, [leftId, rightId]);
  const focusRow = (index: number) => {
    const el = rowRefs.current[index];
    if (!el) return;
    cursor.current = index;
    el.scrollIntoView?.({ block: "center" });
    el.focus();
  };
  const jump = (direction: 1 | -1) => {
    if (differing.length === 0) return;
    const focused = rowRefs.current.findIndex((el) => el === document.activeElement);
    const current = focused >= 0 ? focused : cursor.current;
    const next = direction === 1 ? differing.find((i) => i > current) ?? differing[0] : [...differing].reverse().find((i) => i < current) ?? differing[differing.length - 1];
    focusRow(next);
  };

  const timeOf = (row: ComparedRow<TranscriptVersionLine>) => formatTimestamp(row.at);

  return (
    <ModalLayer
      open={open}
      onClose={onClose}
      title={t("compare.title")}
      description={t("compare.description")}
      placement="center"
      className="h-[min(46rem,100%)] max-w-6xl"
      footer={<Button onClick={onClose}>{t("compare.close")}</Button>}
    >
      <div className="flex h-full min-h-0 flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <span className="ui-meta mb-1 block font-medium text-muted-foreground">{t("compare.left")}</span>
            <Select label={t("compare.leftLabel")} value={leftId} onChange={setLeftId} options={options} />
          </div>
          <div>
            <span className="ui-meta mb-1 block font-medium text-muted-foreground">{t("compare.right")}</span>
            <Select label={t("compare.rightLabel")} value={rightId} onChange={setRightId} options={options} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p role="status" data-testid="compare-header" className="ui-section text-foreground">
            {error ? t("compare.readFailed") : comparison ? comparison.header : leftId && rightId && leftId === rightId ? t("compare.sameTranscript") : t("compare.comparing")}
          </p>
          <ul aria-label={t("compare.legend")} className="ui-meta flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
            <li>
              <del className="rounded-sm bg-destructive/10 px-1 text-foreground line-through decoration-destructive decoration-2">{t("compare.removed")}</del>
            </li>
            <li>
              <ins className="rounded-sm bg-success/15 px-1 text-foreground underline decoration-success decoration-2 underline-offset-[3px]">{t("compare.added")}</ins>
            </li>
            <li>
              <mark className="rounded-sm bg-warning/15 px-1 text-foreground underline decoration-warning decoration-wavy decoration-1 underline-offset-[3px]">{t("compare.changed")}</mark>
            </li>
          </ul>
          <div className="ml-auto flex items-center gap-1.5">
            <Button size="sm" onClick={() => jump(-1)} disabled={differing.length === 0}>
              <ArrowUp className="h-3 w-3" aria-hidden="true" />
              {t("compare.previousDifference")}
            </Button>
            <Button size="sm" onClick={() => jump(1)} disabled={differing.length === 0}>
              <ArrowDown className="h-3 w-3" aria-hidden="true" />
              {t("compare.nextDifference")}
            </Button>
          </div>
        </div>

        <div
          ref={bodyRef}
          role="region"
          aria-labelledby={captionId}
          tabIndex={0}
          className="ui-focus ui-r-lg min-h-0 flex-1 overflow-auto rounded-lg border border-border"
        >
          <table className="w-full table-fixed border-collapse text-left">
            <caption id={captionId} className="sr-only">
              {t("compare.caption")}
            </caption>
            <thead className="sticky top-0 z-10 bg-popover">
              <tr className="border-b border-border">
                <th scope="col" className="ui-meta w-16 px-3 py-2 font-medium text-muted-foreground">
                  {t("compare.time")}
                </th>
                <th scope="col" className="ui-meta px-3 py-2 font-medium text-muted-foreground">
                  {versionName(versions.find((v) => v.id === leftId))}
                </th>
                <th scope="col" className="ui-meta px-3 py-2 font-medium text-muted-foreground">
                  {versionName(versions.find((v) => v.id === rightId))}
                </th>
              </tr>
            </thead>
            <tbody>
              {comparison?.rows.map((row, i) => (
                <tr
                  key={`${row.at}-${i}`}
                  ref={(el) => {
                    rowRefs.current[i] = el;
                  }}
                  tabIndex={-1}
                  data-differs={row.diff.differ > 0 || undefined}
                  className="ui-focus ui-r-md border-b border-border/60 align-top outline-none"
                  style={{ contentVisibility: "auto", containIntrinsicSize: "auto 3.5rem" }}
                >
                  <th scope="row" className="ui-meta px-3 py-2 align-top font-normal tabular-nums text-muted-foreground">
                    {timeOf(row)}
                    {row.diff.differ > 0 && <span className="sr-only"> {t("compare.differs")}</span>}
                  </th>
                  <td className="px-3 py-2">
                    <Cell lines={row.left} words={row.diff.left} side="left" />
                  </td>
                  <td className="px-3 py-2">
                    <Cell lines={row.right} words={row.diff.right} side="right" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {comparison && comparison.rows.length === 0 && <p className="ui-body p-4 text-muted-foreground">{t("compare.neitherHasLines")}</p>}
        </div>
      </div>
    </ModalLayer>
  );
}
