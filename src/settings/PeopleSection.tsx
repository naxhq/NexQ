import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Check, GitMerge, Pencil, Trash2, X } from "lucide-react";
import { formatDate, useT } from "../i18n";
import { onPeopleChanged } from "../lib/events";
import { forgetEveryone, forgetPerson, listPeople, listPersonMeetings, mergePeople, renamePerson } from "../lib/ipc";
import { speakerMemoryWanted } from "../lib/speakers";
import { openMeetingFromSettings } from "./peopleSettings";
import { useConfigStore } from "../stores/configStore";
import { showToast } from "../stores/toastStore";
import type { PersonInfo, PersonMeeting } from "../lib/types";
import { Button, ConfirmDialog, EmptyState, HelpTip, IconButton, Select, Tooltip, TruncatedText } from "../ui";

/** "Jack" for the first Jack, "Jack · 2" for the next: two people can share a name. */
function labelOf(person: PersonInfo): string {
  return person.suffix ? `${person.name} · ${person.suffix}` : person.name;
}

type Level = "low" | "mid" | "high";

/** What each level of a person's bar asks: Strong needs both, Good needs either (voice samples, seconds of speech). */
export const MATCH_BAR = { high: { samples: 3, seconds: 60 }, mid: { samples: 2, seconds: 30 } } as const;
/** What each level of your own bar asks: voice samples only, one per online meeting. */
export const SELF_BAR = { high: 4, mid: 2 } as const;

/** How well the voice is known: more samples and more speech make a steadier match. */
export function matchLevel(person: Pick<PersonInfo, "positive_prints" | "seconds">): Level {
  if (person.positive_prints >= MATCH_BAR.high.samples && person.seconds >= MATCH_BAR.high.seconds) return "high";
  if (person.positive_prints >= MATCH_BAR.mid.samples || person.seconds >= MATCH_BAR.mid.seconds) return "mid";
  return "low";
}

/**
 * How well your own voice is known. It has its own bar: it grows one sample per online meeting where you
 * spoke for 10 seconds or more (the other bar counts people you named, with their speech in minutes).
 */
export function selfLevel(person: Pick<PersonInfo, "positive_prints">): Level {
  if (person.positive_prints >= SELF_BAR.high) return "high";
  if (person.positive_prints >= SELF_BAR.mid) return "mid";
  return "low";
}

const LEVEL_WIDTH: Record<Level, string> = { low: "33%", mid: "66%", high: "100%" };

interface PersonRowProps {
  person: PersonInfo;
  others: PersonInfo[];
  onChanged: () => void;
}

function PersonRow({ person, others, onChanged }: PersonRowProps) {
  const t = useT("audio");
  const self = person.is_self;
  // Your own voice is "You" in the interface language, and cannot be renamed, merged or forgotten alone.
  const label = self ? t("party.you") : labelOf(person);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(person.name);
  const [merging, setMerging] = useState(false);
  const [mergeInto, setMergeInto] = useState<string | null>(null);
  const [meetings, setMeetings] = useState<PersonMeeting[] | null>(null);
  const [confirmForget, setConfirmForget] = useState(false);
  const level = self ? selfLevel(person) : matchLevel(person);
  const levelName = (l: Level) => t(l === "high" ? "people.levelHigh" : l === "mid" ? "people.levelMid" : "people.levelLow");
  const levelText = levelName(level);
  // The numbers behind the bar, from the same thresholds that set it: what the voice has, and what the next level needs.
  const next =
    level === "high"
      ? null
      : self
        ? t("people.qualityNeedSamples", { next: levelName(level === "low" ? "mid" : "high"), count: level === "low" ? SELF_BAR.mid : SELF_BAR.high })
        : level === "low"
          ? t("people.qualityNeedEither", { next: levelName("mid"), count: MATCH_BAR.mid.samples, seconds: MATCH_BAR.mid.seconds })
          : t("people.qualityNeedBoth", { next: levelName("high"), count: MATCH_BAR.high.samples, seconds: MATCH_BAR.high.seconds });
  const qualityDetail = [t("people.qualityNow", { level: levelText, count: person.positive_prints, seconds: Math.round(person.seconds) }), next].filter(Boolean).join(" ");

  const failed = () => showToast(t("people.failed"), "error");

  const saveName = () => {
    const next = name.trim();
    setEditing(false);
    if (!next || next === person.name) return;
    renamePerson(person.id, next).then(onChanged).catch(failed);
  };

  const toggleMeetings = () => {
    if (meetings) {
      setMeetings(null);
      return;
    }
    listPersonMeetings(person.id)
      .then((list) => setMeetings(Array.isArray(list) ? list : []))
      .catch(failed);
  };

  const merge = () => {
    if (!mergeInto) return;
    mergePeople(person.id, mergeInto)
      .then(() => {
        setMerging(false);
        onChanged();
      })
      .catch(failed);
  };

  return (
    <li className="py-2.5" data-testid="person-row">
      <div className="flex items-start gap-3">
        <span className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: person.color }} aria-hidden="true" />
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
                  else if (e.key === "Escape") setEditing(false);
                }}
                className="min-w-0 flex-1 rounded-md border border-primary/30 bg-background px-2 py-0.5 text-xs text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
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
            <span className="flex min-w-0 items-center gap-1.5">
              <TruncatedText text={label} className="ui-body block min-w-0 text-foreground" />
              {self && <HelpTip label={t("people.youTitle")} body={t("people.youHelp")} />}
            </span>
          )}
          <p className="ui-meta text-muted-foreground">
            {self ? t("people.youSamples", { count: person.positive_prints }) : t("people.meetings", { count: person.meetings })}
            {" · "}
            {person.last_heard ? t("people.lastHeard", { date: formatDate(person.last_heard) }) : self ? t("people.youNeverMatched") : t("people.neverHeard")}
          </p>
          <div className="mt-1 flex items-center gap-1.5">
            <Tooltip content={qualityDetail}>
              <div className="flex items-center gap-1.5 rounded outline-none ui-focus" tabIndex={0} data-testid="person-quality">
                <div
                  role="img"
                  aria-label={t("people.qualityValue", { level: levelText })}
                  className="h-1 w-20 overflow-hidden rounded-full bg-secondary/40"
                >
                  <div className="h-full rounded-full" style={{ width: LEVEL_WIDTH[level], backgroundColor: person.color }} />
                </div>
                <span className="ui-meta text-muted-foreground">{levelText}</span>
              </div>
            </Tooltip>
            <HelpTip label={t("people.quality")} body={self ? t("people.youQualityHelp") : t("people.qualityHelp")} />
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {!self && (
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
          {!self && (
            <Tooltip content={t("people.merge", { name: label })}>
              <IconButton aria-label={t("people.merge", { name: label })} onClick={() => setMerging((m) => !m)} aria-expanded={merging}>
                <GitMerge className="h-3.5 w-3.5" />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip content={t("people.showMeetings", { name: label })}>
            <IconButton aria-label={t("people.showMeetings", { name: label })} onClick={toggleMeetings} aria-expanded={meetings !== null}>
              <CalendarDays className="h-3.5 w-3.5" />
            </IconButton>
          </Tooltip>
          {!self && (
            <Tooltip content={t("people.forget", { name: label })}>
              <IconButton aria-label={t("people.forget", { name: label })} onClick={() => setConfirmForget(true)}>
                <Trash2 className="h-3.5 w-3.5" />
              </IconButton>
            </Tooltip>
          )}
        </div>
      </div>

      {merging && (
        <div className="mt-2 flex flex-wrap items-center gap-2 pl-6" data-testid="person-merge">
          {others.length === 0 ? (
            <p className="ui-meta text-muted-foreground">{t("people.mergeNone")}</p>
          ) : (
            <>
              <span className="ui-meta text-muted-foreground">{t("people.mergeTitle")}</span>
              <Select
                value={mergeInto}
                onChange={setMergeInto}
                label={t("people.mergeTitle")}
                placeholder={t("people.mergePick")}
                options={others.map((o) => ({ value: o.id, label: labelOf(o) }))}
                className="min-w-[10rem]"
              />
              <Tooltip content={t("people.mergeHelp")}>
                <Button size="sm" variant="quiet" onClick={merge} disabled={!mergeInto}>
                  {t("people.mergeConfirm")}
                </Button>
              </Tooltip>
            </>
          )}
        </div>
      )}

      {meetings && (
        <ul className="mt-2 space-y-1 pl-6" data-testid="person-meetings">
          {meetings.length === 0 ? (
            <li className="ui-meta text-muted-foreground">{t("people.meetingsNone")}</li>
          ) : (
            meetings.map((m) => (
              <li key={m.meeting_id}>
                <Tooltip content={t("people.openMeeting", { title: m.title })}>
                  <button
                    type="button"
                    onClick={() => openMeetingFromSettings(m.meeting_id)}
                    className="flex w-full items-baseline gap-2 rounded px-1 py-0.5 text-left outline-none transition-colors hover:bg-accent ui-focus"
                  >
                    <TruncatedText text={m.title} className="ui-meta min-w-0 flex-1 text-foreground" />
                    <span className="ui-meta shrink-0 text-muted-foreground">{formatDate(m.start_time)}</span>
                  </button>
                </Tooltip>
              </li>
            ))
          )}
        </ul>
      )}

      <ConfirmDialog
        open={confirmForget}
        title={t("people.forgetTitle", { name: label })}
        body={t("people.forgetBody")}
        confirmLabel={t("people.forgetConfirm")}
        tone="danger"
        onConfirm={() => {
          setConfirmForget(false);
          forgetPerson(person.id).then(onChanged).catch(failed);
        }}
        onCancel={() => setConfirmForget(false)}
      />
    </li>
  );
}

/**
 * Speakers & People > People: the people NexQ remembers by voice. Shown when "Recognize people I've named"
 * is on, or while anybody is still remembered (so they can be forgotten after it is switched off).
 */
export function PeopleSection() {
  const t = useT("audio");
  const memoryOn = useConfigStore((s) => speakerMemoryWanted(s.speakers));
  const [people, setPeople] = useState<PersonInfo[] | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  const refresh = useCallback(() => {
    listPeople()
      .then((list) => setPeople(Array.isArray(list) ? list : []))
      .catch(() => setPeople((current) => current ?? []));
  }, []);
  useEffect(refresh, [refresh]);
  // Renames, merges and forgets from another window (or a meeting) keep this list current.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    onPeopleChanged(refresh)
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [refresh]);

  // Turning the switch on shows the (empty) list; turning it off may leave people to forget.
  useEffect(refresh, [memoryOn, refresh]);

  if (people === null || (people.length === 0 && !memoryOn)) return null;

  return (
    <section aria-label={t("people.title")} data-testid="people-section" className="rounded-xl border border-border/20 bg-card/40 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="ui-body font-medium text-foreground">{t("people.title")}</h3>
          <p className="ui-meta text-muted-foreground">{t("people.intro")}</p>
        </div>
        {people.length > 0 && (
          <Tooltip content={t("people.forgetAllHelp")}>
            <Button size="sm" variant="quiet" onClick={() => setConfirmAll(true)}>
              {t("people.forgetAll")}
            </Button>
          </Tooltip>
        )}
      </div>

      {people.length === 0 ? (
        <EmptyState title={t("people.emptyTitle")} body={t("people.emptyBody")} />
      ) : (
        <ul className="mt-1 divide-y divide-border/20">
          {people.map((person) => (
            <PersonRow key={person.id} person={person} others={people.filter((o) => o.id !== person.id && !o.is_self)} onChanged={refresh} />
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={confirmAll}
        title={t("people.forgetAllTitle")}
        body={t("people.forgetAllHelp")}
        confirmLabel={t("people.forgetAll")}
        tone="danger"
        onConfirm={() => {
          setConfirmAll(false);
          forgetEveryone()
            .then(refresh)
            .catch(() => showToast(t("people.failed"), "error"));
        }}
        onCancel={() => setConfirmAll(false)}
      />
    </section>
  );
}
