import { useMemo, type ReactNode } from "react";
import { Check, GitMerge, Pause, Play, UserCheck } from "lucide-react";
import { Button, Combobox, IconButton, Tooltip, TruncatedText, type SelectOption } from "../../ui";
import { cn } from "../../lib/utils";
import { formatDurationLong } from "../../lib/utils";
import { speakerDisplayName } from "../../lib/displayNames";
import { backendTextNow } from "../../lib/backendMessage";
import {
  DIFFERENT_PERSON,
  NEW_PERSON,
  isActionable,
  isUnanswered,
  mergeTarget,
  sameNameQuestion,
  topCandidates,
  type RowState,
} from "../../lib/recognizeReview";
import type { PersonInfo, RecognizeReview, ReviewSpeaker } from "../../lib/types";
import { formatPercent, useT } from "../../i18n";

/** What the row says its speaker is called: the saved name in the UI language ("Speaker 3", "You"). */
export function shownLabel(speaker: ReviewSpeaker, t: ReturnType<typeof useT>): string {
  return speakerDisplayName(speaker.label, t as never, speaker.speaker_id, speaker.status === "you" || speaker.speaker_id === "you");
}

/** The people a row can be set to, A to Z, with "New person" first. */
export function personOptions(people: PersonInfo[], review: RecognizeReview, newLabel: string): SelectOption[] {
  const known = new Map<string, SelectOption>();
  for (const p of people) {
    if (p.is_self) continue;
    known.set(p.id, {
      value: p.id,
      label: p.suffix ? `${p.name} · ${p.suffix}` : p.name,
      icon: <Dot color={p.color} />,
    });
  }
  // The people a voice sounded like are always offered, even before the list of people has arrived.
  for (const s of review.speakers) {
    for (const c of s.candidates) {
      if (!known.has(c.person_id)) known.set(c.person_id, { value: c.person_id, label: c.name, icon: <Dot color={c.color} /> });
    }
  }
  const sorted = [...known.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
  return [{ value: NEW_PERSON, label: newLabel }, ...sorted];
}

function Dot({ color }: { color: string }) {
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />;
}

/** A small checkbox for "apply this row": a button with the checkbox role (no native control to restyle). */
function RowCheck({ checked, label, onChange, disabled }: { checked: boolean; label: string; onChange: (next: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "ui-focus mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded border outline-none transition-colors duration-150 disabled:opacity-40",
        checked ? "border-primary bg-primary text-primary-foreground" : "border-input bg-transparent hover:border-muted-foreground",
      )}
    >
      {checked && <Check className="h-3 w-3" aria-hidden="true" />}
    </button>
  );
}

interface RowProps {
  speaker: ReviewSpeaker;
  review: RecognizeReview;
  row: RowState;
  people: PersonInfo[];
  options: SelectOption[];
  /** The sample of this voice plays now. */
  playing: boolean;
  /** There is a recording to play a sample from. */
  canPlay: boolean;
  onPlay: () => void;
  onChange: (patch: Partial<RowState>) => void;
}

/** One speaker of the review: who it is now, a sample of the voice, and what NexQ proposes. */
export function ReviewRow({ speaker, review, row, people, options, playing, canPlay, onPlay, onChange }: RowProps) {
  const t = useT("meeting");
  const label = shownLabel(speaker, t);
  const actionable = isActionable(speaker);
  const merge = actionable ? mergeTarget(review, speaker) : null;
  const unanswered = isUnanswered(speaker, row, people);
  const muted = speaker.status === "no_voice";

  return (
    <li
      data-testid={`review-row-${speaker.speaker_id}`}
      data-status={speaker.status}
      className={cn(
        "grid grid-cols-[1rem_1.75rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2 rounded-xl px-2 py-2.5 transition-colors duration-150 sm:grid-cols-[1rem_1.75rem_minmax(0,13rem)_minmax(0,1fr)]",
        actionable && "hover:bg-secondary/30",
        muted && "opacity-80",
      )}
    >
      {actionable ? (
        <RowCheck
          checked={row.include}
          label={t("recognize.review.apply", { name: label })}
          onChange={(next) => onChange({ include: next })}
        />
      ) : (
        <span aria-hidden="true" />
      )}
      <PlayButton clip={speaker.clip} canPlay={canPlay} playing={playing} onPlay={onPlay} name={label} />
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <Dot color={speaker.color} />
          <TruncatedText text={label} className="ui-body min-w-0 font-medium text-foreground" />
        </div>
        <p className="ui-meta mt-0.5 pl-[1.125rem] text-muted-foreground">{t("speakersTab.talkTime", { time: formatDurationLong(speaker.talk_ms) })}</p>
      </div>
      <div className="col-span-3 min-w-0 pl-[3.75rem] sm:col-span-1 sm:pl-0">
        {row.mergeInto ? (
          <MergedNote speaker={speaker} review={review} onUndo={() => onChange({ mergeInto: null })} />
        ) : (
          <Proposal speaker={speaker} row={row} people={people} options={options} label={label} unanswered={unanswered} onChange={onChange} />
        )}
        {merge && !row.mergeInto && (
          <p className="ui-meta mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground" data-testid="review-same-voice">
            <span>{t("recognize.review.sameVoice", { a: label, b: shownLabel(merge, t) })}</span>
            <Button size="sm" variant="quiet" onClick={() => onChange({ mergeInto: merge.speaker_id, include: true })}>
              <GitMerge className="h-3 w-3" aria-hidden="true" />
              {t("recognize.review.mergeInto", { name: shownLabel(merge, t) })}
            </Button>
          </p>
        )}
      </div>
    </li>
  );
}

function PlayButton({ clip, canPlay, playing, onPlay, name }: { clip: ReviewSpeaker["clip"]; canPlay: boolean; playing: boolean; onPlay: () => void; name: string }) {
  const t = useT("meeting");
  const disabled = !clip || !canPlay;
  const tip = !clip ? t("recognize.review.noClip") : !canPlay ? t("recognize.review.noRecording") : playing ? t("recognize.review.stopClip") : t("recognize.review.playClip");
  return (
    <Tooltip content={tip}>
      <IconButton
        aria-label={playing ? t("recognize.review.stopClipFor", { name }) : t("recognize.review.playClipFor", { name })}
        aria-disabled={disabled || undefined}
        aria-pressed={playing}
        className={cn("shrink-0", disabled && "opacity-40")}
        onClick={() => {
          if (!disabled) onPlay();
        }}
      >
        {playing ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
      </IconButton>
    </Tooltip>
  );
}

function MergedNote({ speaker, review, onUndo }: { speaker: ReviewSpeaker; review: RecognizeReview; onUndo: () => void }) {
  const t = useT("meeting");
  const target = mergeTarget(review, speaker);
  return (
    <p className="ui-body flex flex-wrap items-center gap-x-2 gap-y-1 text-foreground" data-testid="review-merged">
      <GitMerge className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span>{t("recognize.review.merged", { name: target ? shownLabel(target, t) : "" })}</span>
      <Button size="sm" variant="ghost" onClick={onUndo}>
        {t("recognize.review.undoMerge")}
      </Button>
    </p>
  );
}

interface ProposalProps {
  speaker: ReviewSpeaker;
  row: RowState;
  people: PersonInfo[];
  options: SelectOption[];
  label: string;
  unanswered: boolean;
  onChange: (patch: Partial<RowState>) => void;
}

function Proposal({ speaker, row, people, options, label, unanswered, onChange }: ProposalProps) {
  const t = useT("meeting");
  const candidates = topCandidates(speaker);

  switch (speaker.status) {
    case "you":
      return (
        <p className="ui-body flex items-center gap-2 text-foreground" data-testid="review-you">
          <UserCheck className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="font-medium">{t("recognize.review.you")}</span>
          <span className="text-muted-foreground">{t("recognize.review.youNote")}</span>
        </p>
      );
    case "no_voice":
      return (
        <p className="ui-body text-muted-foreground" data-testid="review-no-voice">
          {noVoiceText(speaker, t)}
        </p>
      );
    case "confirmed": {
      const c = candidates.find((x) => x.person_id === speaker.person_id) ?? candidates[0];
      const person = people.find((p) => p.id === speaker.person_id);
      return (
        <p className="ui-body flex min-w-0 items-center gap-2 text-foreground" data-testid="review-confirmed">
          <Check className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
          <TruncatedText text={c?.name ?? person?.name ?? label} className="min-w-0 font-medium" />
          {c && <span className="shrink-0 tabular-nums text-muted-foreground">{formatPercent(c.pct / 100)}</span>}
        </p>
      );
    }
    case "close":
      return (
        <div className="space-y-1.5">
          <div role="group" aria-label={t("recognize.review.whichOne", { name: label })} className="flex flex-wrap items-center gap-1.5">
            {candidates.map((c) => {
              const on = row.pick === c.person_id;
              return (
                <Button
                  key={c.person_id}
                  variant="quiet"
                  aria-pressed={on}
                  className={cn("max-w-full", on && "border-primary bg-primary/10")}
                  onClick={() => onChange({ pick: c.person_id, include: true })}
                >
                  <Dot color={c.color} />
                  <TruncatedText text={c.name} className="min-w-0" />
                  <span className="tabular-nums text-muted-foreground">{formatPercent(c.pct / 100)}</span>
                </Button>
              );
            })}
            <PersonPicker
              label={t("recognize.review.otherFor", { name: label })}
              placeholder={t("recognize.review.someoneElse")}
              value={candidates.some((c) => c.person_id === row.pick) ? null : row.pick}
              options={options}
              onChange={(pick) => onChange({ pick, include: true })}
            />
          </div>
          <p className="ui-meta text-muted-foreground">{t("recognize.review.closeNote")}</p>
          {row.pick === NEW_PERSON && <NewPersonFields speaker={speaker} row={row} people={people} unanswered={unanswered} label={label} onChange={onChange} />}
        </div>
      );
    case "clear": {
      const picked = candidates.find((c) => c.person_id === row.pick);
      return (
        <div className="space-y-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <PersonPicker
              label={t("recognize.review.personFor", { name: label })}
              placeholder={t("recognize.review.choosePerson")}
              value={row.pick}
              options={options}
              onChange={(pick) => onChange({ pick, include: true })}
            />
            {picked && <span className="ui-body tabular-nums text-muted-foreground">{formatPercent(picked.pct / 100)}</span>}
          </div>
          {row.pick === NEW_PERSON && <NewPersonFields speaker={speaker} row={row} people={people} unanswered={unanswered} label={label} onChange={onChange} />}
        </div>
      );
    }
    default:
      return (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="ui-meta rounded-md bg-secondary px-1.5 py-0.5 font-medium text-foreground">{t("recognize.review.newVoice")}</span>
          </div>
          <NewPersonFields speaker={speaker} row={row} people={people} unanswered={unanswered} label={label} onChange={onChange} />
        </div>
      );
  }
}

/** The Combobox that is the person chip: type to filter, A to Z, "New person" first. */
function PersonPicker({ label, placeholder, value, options, onChange }: { label: string; placeholder: string; value: string | null; options: SelectOption[]; onChange: (value: string) => void }) {
  const t = useT("meeting");
  return (
    <Combobox
      label={label}
      value={value}
      onChange={onChange}
      options={options}
      placeholder={placeholder}
      emptyText={t("recognize.review.noPersonMatch")}
      className="min-w-[11rem] max-w-[18rem]"
    />
  );
}

/** A new voice: the name field (starts as the speaker's name) and, when the name may be someone NexQ knows, the question. */
function NewPersonFields({ speaker, row, people, unanswered, label, onChange }: { speaker: ReviewSpeaker; row: RowState; people: PersonInfo[]; unanswered: boolean; label: string; onChange: (patch: Partial<RowState>) => void }) {
  const t = useT("meeting");
  const question = useMemo(() => sameNameQuestion(speaker, row, people), [speaker, row, people]);
  return (
    <div className="space-y-1.5">
      <input
        type="text"
        value={row.name}
        maxLength={80}
        aria-label={t("recognize.review.nameFor", { name: label })}
        placeholder={t("recognize.review.namePlaceholder")}
        onChange={(e) => onChange({ name: e.target.value, same: null, include: e.target.value.trim().length > 0 })}
        className="ui-field ui-body ui-focus h-8 w-full max-w-[18rem] rounded-lg border border-input px-2.5 text-foreground outline-none placeholder:text-muted-foreground"
      />
      {question && (
        <div
          role="group"
          aria-label={t("recognize.review.sameQuestionLabel")}
          data-testid="review-same-name"
          className={cn("rounded-lg border px-2.5 py-2", unanswered ? "border-warning/60 bg-warning/10" : "border-border bg-secondary/30")}
        >
          <p className="ui-body text-foreground">
            {question.length === 1
              ? t("recognize.review.sameName", { name: question[0].name })
              : t("recognize.review.sameNameMany", { name: row.name.trim() })}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {question.map((m) => (
              <Button
                key={m.person_id}
                size="sm"
                variant={row.same === m.person_id ? "primary" : "quiet"}
                aria-pressed={row.same === m.person_id}
                onClick={() => onChange({ same: m.person_id, include: true })}
              >
                {question.length === 1 ? t("recognize.review.samePerson") : m.name}
              </Button>
            ))}
            <Button
              size="sm"
              variant={row.same === DIFFERENT_PERSON ? "primary" : "quiet"}
              aria-pressed={row.same === DIFFERENT_PERSON}
              onClick={() => onChange({ same: DIFFERENT_PERSON, include: true })}
            >
              {t("recognize.review.differentPerson")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Why this voice cannot be compared: the backend's own message for the code, else a general sentence. */
function noVoiceText(speaker: ReviewSpeaker, t: ReturnType<typeof useT>): ReactNode {
  const fallback = t("recognize.review.noVoice");
  if (!speaker.reason?.code) return fallback;
  return backendTextNow({ code: speaker.reason.code, params: speaker.reason.params ?? {}, message: fallback });
}
