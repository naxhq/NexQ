import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, Clock, GitMerge, Mic, MessageSquare, Pencil, Timer, Trash2, X, AudioLines } from "lucide-react";
import { useT } from "../i18n";
import { useFormat } from "../i18n/format";
import { listPersonMeetings } from "../lib/ipc";
import { cn, formatDurationLong, formatRelativeTime } from "../lib/utils";
import type { PersonInfo, PersonMeeting } from "../lib/types";
import { Button, EmptyState, HelpTip, IconButton, ModalLayer, StatusPill, Tooltip, TruncatedText } from "../ui";
import { ConfidenceHelpTip, ConfidenceMeter, ConfidenceNumbers } from "./ConfidenceMeter";
import { PersonAvatar } from "./PersonAvatar";

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; meetings: PersonMeeting[] };

/** One meeting the person was in, in the dashboard's row style: title, when, how long, who they were, how long they spoke. */
function MeetingRow({ meeting, onOpen }: { meeting: PersonMeeting; onOpen: () => void }) {
  const t = useT("audio");
  const f = useFormat();
  const learned = meeting.voice_learned;
  return (
    <li className="ui-list-in">
      <button
        type="button"
        data-testid="person-meeting"
        onClick={onOpen}
        className={cn(
          "group flex w-full cursor-pointer items-start gap-3 rounded-lg px-2 py-2 text-left outline-none transition-colors hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/60",
        )}
      >
        <span
          aria-hidden="true"
          className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", learned ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}
        >
          <CalendarDays className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
        <TruncatedText text={meeting.title} className="ui-body block font-medium text-foreground" />
        <span className="ui-meta mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-muted-foreground">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            {f.dateTime(meeting.start_time)}
          </span>
          {meeting.duration_ms ? (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Timer className="h-3 w-3 shrink-0" aria-hidden="true" />
              {formatDurationLong(meeting.duration_ms)}
            </span>
          ) : null}
          {meeting.speaker_label ? (
            <span className="inline-flex min-w-0 max-w-[12rem] items-center gap-1">
              <Mic className="h-3 w-3 shrink-0" aria-hidden="true" />
              <TruncatedText text={t("people.rowAs", { label: meeting.speaker_label })} className="min-w-0" />
            </span>
          ) : null}
          {meeting.talk_ms ? (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <MessageSquare className="h-3 w-3 shrink-0" aria-hidden="true" />
              {t("people.rowSpoke", { time: formatDurationLong(meeting.talk_ms) })}
            </span>
          ) : null}
        </span>
        {learned && (
          <span className="mt-1.5 flex flex-wrap items-center gap-1">
            <StatusPill tone="primary" icon={AudioLines} label={t("people.voiceLearned")} help={t("people.voiceLearnedHelp")} />
          </span>
        )}
        </span>
      </button>
    </li>
  );
}

function RowsSkeleton() {
  const t = useT("audio");
  return (
    <div className="space-y-2" role="status" aria-label={t("people.meetingsLoading")}>
      {[0, 1, 2].map((i) => (
        <div key={i} className="rounded-lg py-2 pl-3.5 pr-2">
          <div className="h-3.5 w-2/3 animate-pulse rounded bg-foreground/10 motion-reduce:animate-none" />
          <div className="mt-2 h-3 w-1/2 animate-pulse rounded bg-foreground/10 motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  );
}

export interface PersonDialogProps {
  person: PersonInfo;
  label: string;
  canMerge: boolean;
  /** Open with the name already in edit mode (the menu's "Rename"). */
  startRenaming?: boolean;
  /** Reopened after Merge or Forget was cancelled: focus goes back to the button that opened it. */
  returnFocus?: "merge" | "forget";
  onClose: () => void;
  onRename: (name: string) => void;
  onMerge: () => void;
  onForget: () => void;
  onOpenMeeting: (meetingId: string) => void;
}

/**
 * The person in the middle of the screen: name (rename in place), how reliably the voice is recognized,
 * and the meetings they were in, each a row that opens that meeting. A modal, so the page behind keeps its place.
 */
export function PersonDialog({ person, label, canMerge, startRenaming = false, returnFocus, onClose, onRename, onMerge, onForget, onOpenMeeting }: PersonDialogProps) {
  const t = useT("audio");
  const self = person.is_self;
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const mergeRef = useRef<HTMLButtonElement | null>(null);
  const forgetRef = useRef<HTMLButtonElement | null>(null);
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [editing, setEditing] = useState(startRenaming && !self);
  const [name, setName] = useState(person.name);

  const fetchMeetings = useCallback(() => {
    let cancelled = false;
    setLoad({ state: "loading" });
    listPersonMeetings(person.id)
      .then((list) => {
        if (cancelled) return;
        const rows = Array.isArray(list) ? [...list] : [];
        rows.sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time));
        setLoad({ state: "ready", meetings: rows });
      })
      .catch(() => !cancelled && setLoad({ state: "error" }));
    return () => {
      cancelled = true;
    };
  }, [person.id]);
  useEffect(() => fetchMeetings(), [fetchMeetings, person.meetings]);

  const meetings = load.state === "ready" ? load.meetings : [];
  const saveName = () => {
    const next = name.trim();
    setEditing(false);
    if (next && next !== person.name) onRename(next);
  };
  const lastHeard = person.last_heard ? t("people.lastHeard", { date: formatRelativeTime(person.last_heard) }) : self ? t("people.youNeverMatched") : t("people.neverHeard");
  const empty = useMemo(() => (self ? t("people.meetingsNoneSelf") : t("people.meetingsNoneBody")), [self, t]);

  const header = (
    <div className="flex items-start gap-3.5">
      <PersonAvatar color={person.color} label={label} self={self} size="lg" />
      <div className="min-w-0 flex-1">
        {editing ? (
          <div className="flex items-center gap-1.5">
            <input
              autoFocus
              value={name}
              maxLength={80}
              aria-label={t("people.rename", { name: label })}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveName();
                else if (e.key === "Escape") {
                  e.stopPropagation();
                  setEditing(false);
                }
              }}
              className="ui-dialog-title min-w-0 flex-1 rounded-md border border-primary/40 bg-background px-2 py-0.5 text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
            <Tooltip content={t("people.saveName")}>
              <IconButton aria-label={t("people.saveName")} onClick={saveName}>
                <Check className="h-3.5 w-3.5" />
              </IconButton>
            </Tooltip>
            <Tooltip content={t("people.cancel")}>
              <IconButton aria-label={t("people.cancel")} onClick={() => setEditing(false)}>
                <X className="h-3.5 w-3.5" />
              </IconButton>
            </Tooltip>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-1">
            <h2 className="ui-dialog-title min-w-0 text-[1.0625rem]">
              <TruncatedText text={label} className="block" />
            </h2>
            {self ? (
              <HelpTip label={t("people.youTitle")} body={t("people.youHelp")} />
            ) : (
              <Tooltip content={t("people.rename", { name: label })}>
                <IconButton
                  aria-label={t("people.rename", { name: label })}
                  onClick={() => {
                    setName(person.name);
                    setEditing(true);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </IconButton>
              </Tooltip>
            )}
          </div>
        )}
        <p className="ui-meta mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-muted-foreground">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <CalendarDays className="h-3 w-3 shrink-0" aria-hidden="true" />
            {t("people.meetings", { count: person.meetings })}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            {lastHeard}
          </span>
        </p>
      </div>
    </div>
  );

  return (
    <ModalLayer
      open
      onClose={onClose}
      title={label}
      header={header}
      placement="center"
      initialFocusRef={returnFocus === "merge" ? mergeRef : returnFocus === "forget" ? forgetRef : closeRef}
      className="max-h-[min(46rem,100%)] max-w-2xl"
      footer={
        <>
          {!self && (
            <div className="mr-auto flex items-center gap-2">
              <Button ref={mergeRef} onClick={onMerge} disabled={!canMerge}>
                <GitMerge className="h-3.5 w-3.5" aria-hidden="true" />
                {t("people.menuMerge")}
              </Button>
              <Button ref={forgetRef} variant="ghost" className="hover:text-destructive" onClick={onForget}>
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t("people.forget", { name: label })}
              </Button>
            </div>
          )}
          <Button ref={closeRef} onClick={onClose}>
            {t("people.close")}
          </Button>
        </>
      }
    >
      <div className="rounded-xl border border-border/60 bg-card/60 p-3">
        <div className="flex items-start gap-2">
          <ConfidenceMeter person={person} help="none" className="min-w-0 flex-1" />
          <span className="-mr-1 mt-0.5 shrink-0">
            <ConfidenceHelpTip person={person} />
          </span>
        </div>
        <ConfidenceNumbers person={person} className="ui-meta mt-2 flex flex-wrap gap-x-4 gap-y-0.5 tabular-nums text-muted-foreground" />
      </div>

      <h3 className="ui-body mt-4 flex items-center gap-2 font-medium text-foreground">
        {t("people.meetingsHeading")}
        {load.state === "ready" && <span className="ui-meta rounded-full bg-secondary/60 px-1.5 text-muted-foreground tabular-nums">{meetings.length}</span>}
      </h3>
      <div className="mt-1.5">
        {load.state === "loading" && <RowsSkeleton />}
        {load.state === "error" && (
          <EmptyState
            title={t("people.meetingsFailed")}
            action={
              <Button size="sm" onClick={fetchMeetings}>
                {t("people.retry")}
              </Button>
            }
          />
        )}
        {load.state === "ready" && meetings.length === 0 && <EmptyState title={t("people.meetingsNone")} body={empty} />}
        {load.state === "ready" && meetings.length > 0 && (
          <ul data-testid="person-meetings" className="space-y-0.5">
            {meetings.map((m) => (
              <MeetingRow key={m.meeting_id} meeting={m} onOpen={() => onOpenMeeting(m.meeting_id)} />
            ))}
          </ul>
        )}
      </div>
    </ModalLayer>
  );
}
