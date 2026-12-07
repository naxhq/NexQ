import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import type { Meeting, SpeakerIdentity } from "../../lib/types";
import { Users, Mic, Volume2, Check, X, Pencil, UserCheck } from "lucide-react";
import { formatDurationLong } from "../../lib/utils";
import { effectiveSegments, effectiveText } from "../../lib/transcriptText";
import { SpeakerTimeline } from "./SpeakerTimeline";
import i18n, { useT, formatNumber, formatDate } from "../../i18n";
import { Button, IconButton, Tooltip } from "../../ui";
import { FIXED_SPEAKER_NAMES, remoteSpeakerDisplayName, speakerDisplayName } from "../../lib/displayNames";
import { defaultRemoteSpeakerName, effectiveSpeakerKey, remoteKeyOf, remoteSpeakerColor } from "../../lib/speakerLabels";
import {
  confirmSpeakerSuggestion,
  getMeetingPeople,
  rejectSpeakerSuggestion,
  renameSpeakerAs,
  resolvePersonForName,
  startRecognizePeople,
} from "../../lib/ipc";
import { onMeetingSpeakersUpdated, onSpeakersFound } from "../../lib/events";
import { openJobsOf, useJobStore } from "../../stores/jobStore";
import { LearnVoicePrompt, type LearnPrompt } from "./LearnVoicePrompt";
import { planRename, saveRename } from "./speakerRename";
import type { JobView, PersonCandidate, SpeakerPeople } from "../../lib/types";
import { showToast } from "../../stores/toastStore";
import { messageOf } from "../../lib/plainError";

interface SpeakersTabProps {
  meeting: Meeting;
  onSegmentClick?: (segmentIndex: number) => void;
  /** Called once a new name is saved, so the open meeting (and its Transcript tab) follows without a reload. */
  onSpeakerRenamed?: (speakerId: string, name: string) => void;
  /** False while the demo plays: nothing is saved, the name only changes on screen. */
  persist?: boolean;
}

const SPEAKER_COLORS = [
  "#4a6cf7", // blue
  "#a855f7", // purple
  "#22c55e", // green
  "#f59e0b", // amber
  "#ef4444", // red
  "#06b6d4", // cyan
  "#f97316", // orange
  "#ec4899", // pink
];

function speakerColorFor(index: number): string {
  return SPEAKER_COLORS[index % SPEAKER_COLORS.length];
}

/** Compute talk time share as a percentage (0–100) */
function talkTimePercent(speaker: SpeakerIdentity, allSpeakers: SpeakerIdentity[]): number {
  const total = allSpeakers.reduce((acc, s) => acc + (s.stats?.talk_time_ms ?? 0), 0);
  if (total === 0) return 0;
  return Math.round(((speaker.stats?.talk_time_ms ?? 0) / total) * 100);
}

/** A question about who a named speaker is: the people who share the name. */
interface PersonPrompt {
  name: string;
  candidates: PersonCandidate[];
  /** The name is typed but not saved yet (it is saved when a choice is made). */
  fresh: boolean;
}

interface SpeakerRowProps {
  speaker: SpeakerIdentity;
  color: string;
  allSpeakers: SpeakerIdentity[];
  onRename: (id: string, newName: string) => void;
  /** What speaker memory knows about this speaker (a person, a "John?" suggestion). */
  people?: SpeakerPeople;
  prompt?: PersonPrompt | null;
  onConfirmSuggestion: (id: string) => void;
  onRejectSuggestion: (id: string) => void;
  onChoosePerson: (id: string, prompt: PersonPrompt, choice: PersonCandidate | "new") => void;
  onDismissPrompt: (id: string) => void;
  /** "Remember Jill's voice?", "Update ...?" or "Find this voice" under the row, after a rename with speaker memory on. */
  learn?: LearnPrompt | null;
  meetingId: string;
  recognizeJob: JobView | null;
  onRemember: (id: string) => void;
  onUpdate: (id: string) => void;
  onNotNow: (id: string) => void;
  onFind: (id: string) => void;
}

/** "Same Jack as in Sync?": one button per person with that name, and a new person. */
function PersonPromptBox({ id, prompt, onChoose, onDismiss }: { id: string; prompt: PersonPrompt; onChoose: SpeakerRowProps["onChoosePerson"]; onDismiss: (id: string) => void }) {
  const t = useT("meeting");
  const only = prompt.candidates.length === 1 ? prompt.candidates[0] : null;
  const question = only
    ? only.last_meeting_title
      ? t("speakersTab.people.same", { name: prompt.name, meeting: only.last_meeting_title })
      : t("speakersTab.people.sameBefore", { name: prompt.name })
    : t("speakersTab.people.which", { name: prompt.name });
  return (
    <div role="group" aria-label={question} className="mt-1.5 rounded-lg border border-border/30 bg-secondary/20 px-2.5 py-2" data-testid="person-prompt">
      <p className="text-[11px] text-foreground">{question}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {prompt.candidates.map((c) => (
          <Tooltip key={c.person_id} content={t("speakersTab.people.candidateHelp", { name: c.name })}>
            <Button size="sm" variant="quiet" onClick={() => onChoose(id, prompt, c)}>
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: c.color }} aria-hidden="true" />
              <span>{c.name}</span>
              {c.last_meeting_title && c.last_meeting_date && (
                <span className="text-muted-foreground">
                  {t("speakersTab.people.candidateMeta", { meeting: c.last_meeting_title, date: formatDate(c.last_meeting_date) })}
                </span>
              )}
            </Button>
          </Tooltip>
        ))}
        <Tooltip content={t("speakersTab.people.newPersonHelp", { name: prompt.name })}>
          <Button size="sm" variant="quiet" onClick={() => onChoose(id, prompt, "new")}>
            {t("speakersTab.people.newPerson")}
          </Button>
        </Tooltip>
        <Tooltip content={t("speakersTab.people.dismiss")}>
          <IconButton aria-label={t("speakersTab.people.dismiss")} onClick={() => onDismiss(id)}>
            <X className="h-3 w-3" />
          </IconButton>
        </Tooltip>
      </div>
    </div>
  );
}

function SpeakerRow({ speaker, color, allSpeakers, onRename, people, prompt, onConfirmSuggestion, onRejectSuggestion, onChoosePerson, onDismissPrompt, learn, meetingId, recognizeJob, onRemember, onUpdate, onNotNow, onFind }: SpeakerRowProps) {
  const t = useT("meeting");
  // The saved name is English for the built-in and numbered speakers; the UI language shows its own text
  // until the person types a name. The rename field starts with, and compares against, what is shown.
  const shownName = speakerDisplayName(speaker.display_name, t, speaker.id, people?.person?.is_self);
  // The user's own voice is "You" in the interface language, wherever it is offered.
  const suggestedName = people?.suggested ? (people.suggested.is_self ? t("audio:party.you") : people.suggested.name) : "";
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(shownName);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleStartEdit = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setEditName(shownName);
    setIsEditing(true);
  }, [shownName]);

  const handleSave = useCallback(() => {
    const trimmed = editName.trim();
    if (trimmed && trimmed !== shownName) {
      onRename(speaker.id, trimmed);
    }
    setIsEditing(false);
  }, [editName, speaker.id, shownName, onRename]);

  const handleCancel = useCallback(() => {
    setEditName(shownName);
    setIsEditing(false);
  }, [shownName]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSave();
    else if (e.key === "Escape") handleCancel();
  }, [handleSave, handleCancel]);

  const pct = talkTimePercent(speaker, allSpeakers);
  const talkTime = speaker.stats?.talk_time_ms
    ? formatDurationLong(speaker.stats.talk_time_ms)
    : "—";

  // Detect if it's a built-in label (User/Them) vs a named speaker
  const isFixed = speaker.source === "fixed";
  const isRemote = speaker.source === "remote_tag";
  const remoteTag = isRemote ? speaker.id.replace(/^them:/, "") : null;
  const originalLabel = isFixed
    ? null
    : t("speakersTab.originally", { id: remoteTag ? remoteSpeakerDisplayName(remoteTag, t) : speaker.id });

  return (
    <div className="group flex items-start gap-3 rounded-xl px-3 py-3 hover:bg-secondary/20 transition-colors">
      {/* Color dot */}
      <div
        className="mt-0.5 h-3 w-3 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />

      {/* Name + edit */}
      <div className="min-w-0 flex-1">
        {isEditing ? (
          <div className="flex items-center gap-1.5">
            <input
              ref={inputRef}
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onKeyDown={handleKeyDown}
              onBlur={handleSave}
              maxLength={80}
              className="flex-1 rounded-md border border-primary/30 bg-background px-2 py-0.5 text-xs text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
            <Tooltip content={t("speakersTab.saveName")}>
              <button
                onClick={handleSave}
                className="rounded p-0.5 text-success hover:bg-success/10 cursor-pointer"
                aria-label={t("speakersTab.saveName")}
              >
                <Check className="h-3 w-3" />
              </button>
            </Tooltip>
            <Tooltip content={t("speakersTab.cancel")}>
              <button
                onClick={handleCancel}
                className="rounded p-0.5 text-muted-foreground hover:bg-secondary cursor-pointer"
                aria-label={t("speakersTab.cancel")}
              >
                <X className="h-3 w-3" />
              </button>
            </Tooltip>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-foreground">{shownName}</span>
            {people?.person && people.match_score != null && (
              <Tooltip content={t("speakersTab.people.recognized")}>
                <span className="text-muted-foreground/60" data-testid="speaker-recognized">
                  <UserCheck className="h-3 w-3" aria-label={t("speakersTab.people.recognized")} />
                </span>
              </Tooltip>
            )}
            {people?.suggested && !people.person && (
              <span className="ml-1 inline-flex items-center gap-0.5" data-testid="speaker-suggestion">
                <Tooltip content={t("speakersTab.people.maybeHelp", { name: suggestedName })}>
                  <span className="rounded px-1 text-[11px] font-medium" style={{ color: people.suggested.color }}>
                    {t("speakersTab.people.maybe", { name: suggestedName })}
                  </span>
                </Tooltip>
                <Tooltip content={t("speakersTab.people.yes", { name: suggestedName })}>
                  <button
                    onClick={() => onConfirmSuggestion(speaker.id)}
                    className="rounded p-0.5 text-success hover:bg-success/10 cursor-pointer"
                    aria-label={t("speakersTab.people.yes", { name: suggestedName })}
                  >
                    <Check className="h-3 w-3" />
                  </button>
                </Tooltip>
                <Tooltip content={t("speakersTab.people.no", { name: suggestedName })}>
                  <button
                    onClick={() => onRejectSuggestion(speaker.id)}
                    className="rounded p-0.5 text-muted-foreground hover:bg-secondary cursor-pointer"
                    aria-label={t("speakersTab.people.no", { name: suggestedName })}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Tooltip>
              </span>
            )}
            {!isFixed && (
              <Tooltip content={t("speakersTab.rename", { name: shownName })}>
                <button
                  onClick={handleStartEdit}
                  className="rounded p-0.5 text-muted-foreground/30 opacity-0 group-hover:opacity-100 hover:bg-secondary hover:text-foreground transition-opacity cursor-pointer"
                  aria-label={t("speakersTab.rename", { name: shownName })}
                >
                  <Pencil className="h-2.5 w-2.5" />
                </button>
              </Tooltip>
            )}
          </div>
        )}

        {prompt && <PersonPromptBox id={speaker.id} prompt={prompt} onChoose={onChoosePerson} onDismiss={onDismissPrompt} />}
        {learn && !prompt && (
          <LearnVoicePrompt
            prompt={learn}
            meetingId={meetingId}
            job={recognizeJob}
            onRemember={() => onRemember(speaker.id)}
            onUpdate={() => onUpdate(speaker.id)}
            onNotNow={() => onNotNow(speaker.id)}
            onFind={() => onFind(speaker.id)}
          />
        )}

        {/* History hint */}
        {originalLabel && !isEditing && speaker.display_name !== speaker.id && (!remoteTag || speaker.display_name !== defaultRemoteSpeakerName(remoteTag)) && (
          <p className="text-[10px] text-muted-foreground/40">{originalLabel}</p>
        )}

        {/* Stats bar */}
        <div className="mt-2 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-muted-foreground/50">
            <span>{t("speakersTab.talkTime", { time: talkTime })}</span>
            <span>{pct}%</span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-secondary/40">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${pct}%`, backgroundColor: color }}
            />
          </div>
          <div className="flex items-center gap-2.5 text-[10px] text-muted-foreground/40">
            {speaker.stats?.segment_count !== undefined && (
              <span>{t("speakersTab.segments", { count: speaker.stats.segment_count, formatted: formatNumber(speaker.stats.segment_count) })}</span>
            )}
            {speaker.stats?.word_count !== undefined && (
              <span>{t("speakersTab.words", { count: speaker.stats.word_count, formatted: formatNumber(speaker.stats.word_count) })}</span>
            )}
          </div>
        </div>
      </div>

      {/* Source icon */}
      <div className="shrink-0 text-muted-foreground/30 mt-0.5">
        {speaker.id === "User" || speaker.id === "Interviewer" ? (
          <Mic className="h-3.5 w-3.5" aria-label={t("speakersTab.microphone")} />
        ) : (
          <Volume2 className="h-3.5 w-3.5" aria-label={t("speakersTab.systemAudio")} />
        )}
      </div>
    </div>
  );
}

/** Synthesise speaker stats from the actual transcript segments, one row per person (a tagged remote voice is its own person). */
function syntheticSpeakersFromTranscript(meeting: Meeting): SpeakerIdentity[] {
  const counts: Record<string, { segments: number; words: number; talkMs: number; speaker: string; tag?: string }> = {};
  for (const seg of effectiveSegments(meeting.transcript)) {
    const key = effectiveSpeakerKey(seg);
    if (!counts[key]) counts[key] = { segments: 0, words: 0, talkMs: 0, speaker: seg.speaker, tag: remoteKeyOf(seg) ? seg.speaker_tag : undefined };
    counts[key].segments++;
    const wordCount = effectiveText(seg).split(/\s+/).filter(Boolean).length;
    counts[key].words += wordCount;
    counts[key].talkMs += wordCount * 200;
  }
  return Object.entries(counts).map(([id, stats]) => {
    const stat = {
      segment_count: stats.segments,
      word_count: stats.words,
      talk_time_ms: stats.talkMs,
      last_spoke_ms: 0,
    };
    if (stats.tag) {
      // A voice told apart on the other side of an online call: named "Speaker N" until renamed.
      return { id, display_name: defaultRemoteSpeakerName(stats.tag), source: "remote_tag" as const, color: remoteSpeakerColor(stats.tag), stats: stat };
    }
    return {
      id,
      display_name: id === "you" ? FIXED_SPEAKER_NAMES.you : id === "them" ? FIXED_SPEAKER_NAMES.them : stats.speaker,
      source: "fixed" as const,
      stats: stat,
    };
  });
}

export function SpeakersTab({ meeting, onSegmentClick, onSpeakerRenamed, persist = true }: SpeakersTabProps) {
  const t = useT("meeting");
  // Always recompute stats from transcript (stored talk_time_ms may be 0),
  // then merge display names/colors from stored speakers for renamed speakers.
  const [speakersState, setSpeakersState] = useState<SpeakerIdentity[]>(() => {
    const synthetic = meeting.transcript.length > 0
      ? syntheticSpeakersFromTranscript(meeting)
      : [];
    if (synthetic.length === 0) return (meeting.speakers ?? []).filter((s) => s.source !== "remote_tag");
    if (meeting.speakers && meeting.speakers.length > 0) {
      const storedMap = new Map(meeting.speakers.map(s => [s.id, s]));
      return synthetic.map(s => {
        const stored = storedMap.get(s.id);
        if (stored) {
          return { ...s, display_name: stored.display_name, color: stored.color, source: stored.source };
        }
        return s;
      });
    }
    return synthetic;
  });

  // Names being saved right now (Enter and the field losing focus can both ask for the same save).
  const saving = useRef(new Set<string>());
  const meetingId = meeting.id;

  // What speaker memory knows (people, "John?" suggestions, names that need a choice). Empty when it is off.
  const [people, setPeople] = useState<Record<string, SpeakerPeople>>({});
  // Questions about a name typed here ("Same Jack as in Sync?"), and the ones the person closed.
  const [prompts, setPrompts] = useState<Record<string, PersonPrompt>>({});
  const [dismissed, setDismissed] = useState<Record<string, boolean>>({});
  // Questions about the voice of a speaker just renamed ("Remember Jill's voice?"), kept while the person decides.
  const [learn, setLearn] = useState<Record<string, LearnPrompt>>({});
  const learnRef = useRef(learn);
  learnRef.current = learn;
  const jobs = useJobStore((s) => s.jobs);
  const recognizeJob = openJobsOf(jobs).find((j) => j.kind === "speakers" && j.meeting_id === meetingId && j.recognize) ?? null;
  const setLearnFor = useCallback((id: string, next: LearnPrompt | null) => {
    setLearn((prev) => {
      const rest = { ...prev };
      if (next) rest[id] = next;
      else delete rest[id];
      return rest;
    });
  }, []);

  const loadPeople = useCallback(() => {
    if (!persist) return;
    getMeetingPeople(meetingId)
      .then((list) => setPeople(Object.fromEntries((Array.isArray(list) ? list : []).map((p) => [p.speaker_id, p]))))
      .catch(() => {});
  }, [meetingId, persist]);
  useEffect(loadPeople, [loadPeople]);

  // The open meeting's speakers changed (a match after the meeting, a confirm, a merge): names and colors follow.
  useEffect(() => {
    const stored = meeting.speakers;
    if (!stored || stored.length === 0) return;
    const byId = new Map(stored.map((s) => [s.id, s]));
    setSpeakersState((prev) =>
      prev.map((s) => {
        const next = byId.get(s.id);
        return next && (next.display_name !== s.display_name || next.color !== s.color) ? { ...s, display_name: next.display_name, color: next.color } : s;
      }),
    );
    loadPeople();
  }, [meeting.speakers, loadPeople]);

  const finishRename = useCallback(
    (id: string, newName: string) => {
      setSpeakersState((prev) => prev.map((s) => (s.id === id ? { ...s, display_name: newName } : s)));
      onSpeakerRenamed?.(id, newName);
      loadPeople();
    },
    [onSpeakerRenamed, loadPeople],
  );

  const handleRename = useCallback((id: string, newName: string) => {
    const key = JSON.stringify([id, newName]);
    if (saving.current.has(key)) return;
    saving.current.add(key);
    const save = async () => {
      if (!persist) return finishRename(id, newName);
      // With speaker memory on, a name other people share is asked about before it is saved (the same plan as in the Transcript tab).
      const plan = await planRename(meetingId, id, newName, people[id]?.person?.name);
      if (plan.kind === "choose") {
        setPrompts((prev) => ({ ...prev, [id]: { name: newName, candidates: plan.candidates, fresh: true } }));
        return;
      }
      // For a known voice the name is saved now; the voice is learned only when the person says so.
      await saveRename(meetingId, id, newName, plan);
      finishRename(id, newName);
      setLearnFor(id, plan.kind === "learn" ? plan.learn : plan.find);
    };
    save()
      .catch((err) => {
        console.error("[SpeakersTab] Failed to save the speaker name:", err);
        showToast(i18n.t("meeting:container.speakerSaveFailed"), "error");
      })
      .finally(() => saving.current.delete(key));
  }, [meetingId, persist, finishRename, people, setLearnFor]);

  const closePrompt = useCallback((id: string) => {
    setPrompts((prev) => {
      const rest = { ...prev };
      delete rest[id];
      return rest;
    });
    setDismissed((prev) => ({ ...prev, [id]: true }));
  }, []);

  const handleChoosePerson = useCallback(
    (id: string, prompt: PersonPrompt, choice: PersonCandidate | "new") => {
      renameSpeakerAs(meetingId, id, prompt.name, choice === "new" ? { kind: "new" } : { kind: "person", person_id: choice.person_id })
        .then(() => {
          closePrompt(id);
          finishRename(id, prompt.name);
        })
        .catch((err) => {
          console.error("[SpeakersTab] Failed to link the speaker to a person:", err);
          showToast(i18n.t("meeting:container.speakerSaveFailed"), "error");
        });
    },
    [meetingId, finishRename, closePrompt],
  );

  const handleConfirmSuggestion = useCallback(
    (id: string) => {
      const name = people[id]?.suggested?.name;
      confirmSpeakerSuggestion(meetingId, id)
        .then(() => {
          if (name) finishRename(id, name);
          else loadPeople();
        })
        .catch(() => showToast(i18n.t("meeting:container.speakerSaveFailed"), "error"));
    },
    [meetingId, people, finishRename, loadPeople],
  );

  const handleRejectSuggestion = useCallback(
    (id: string) => {
      rejectSpeakerSuggestion(meetingId, id)
        .then(loadPeople)
        .catch(() => showToast(i18n.t("meeting:container.speakerSaveFailed"), "error"));
    },
    [meetingId, loadPeople],
  );

  const handleRemember = useCallback(
    (id: string) => {
      const prompt = learnRef.current[id];
      if (prompt?.kind !== "remember") return;
      renameSpeakerAs(meetingId, id, prompt.name, { kind: "new" })
        .then(() => {
          setLearnFor(id, null);
          loadPeople();
        })
        .catch(() => showToast(i18n.t("meeting:container.speakerSaveFailed"), "error"));
    },
    [meetingId, loadPeople, setLearnFor],
  );

  const handleUpdate = useCallback(
    (id: string) => {
      const prompt = learnRef.current[id];
      if (prompt?.kind !== "update") return;
      renameSpeakerAs(meetingId, id, prompt.name, { kind: "person", person_id: prompt.personId })
        .then(() => {
          setLearnFor(id, null);
          loadPeople();
        })
        .catch(() => showToast(i18n.t("meeting:container.speakerSaveFailed"), "error"));
    },
    [meetingId, loadPeople, setLearnFor],
  );

  // "Find this voice" runs Recognize people for this meeting; when it ends the question is asked again.
  const handleFind = useCallback(
    (id: string) => {
      const prompt = learnRef.current[id];
      if (prompt?.kind !== "find") return;
      setLearnFor(id, { ...prompt, waiting: true });
      startRecognizePeople(meetingId)
        .then((view) => useJobStore.getState().apply(view))
        .catch((e) => {
          setLearnFor(id, { ...prompt, waiting: false });
          showToast(messageOf(e), "error");
        });
    },
    [meetingId, setLearnFor],
  );

  // What speaker memory knows changed (a "Recognize people" run ended, it was undone, a person was linked from
  // another screen): the people shown follow, and so do the questions under the speakers. After a run, every
  // "Find this voice" is looked at again (not only the one that waited: the run may have started from the panel above).
  const refreshPrompts = useCallback(
    async (isCancelled: () => boolean, afterRecognize: boolean) => {
      loadPeople();
      for (const [id, prompt] of Object.entries(learnRef.current)) {
        // A "Find this voice" that waits for its run is settled when the run reports in, not by something else.
        if (prompt.kind === "find" && prompt.waiting && !afterRecognize) continue;
        // Recognize people also learns the speakers the person named: when it did this one, there is nothing left to ask.
        let linked = false;
        try {
          linked = (await getMeetingPeople(meetingId)).find((p) => p.speaker_id === id)?.person?.name.trim().toLowerCase() === prompt.name.trim().toLowerCase();
        } catch {
          /* ask below */
        }
        if (isCancelled()) return;
        if (linked) {
          setLearnFor(id, null);
          continue;
        }
        if (prompt.kind !== "find" || !afterRecognize) continue;
        let resolution = null;
        try {
          resolution = await resolvePersonForName(meetingId, id, prompt.name);
        } catch {
          /* the question goes away below */
        }
        if (isCancelled()) return;
        if (resolution?.enabled && resolution.has_print) {
          setLearnFor(id, resolution.auto_link ? { kind: "update", name: prompt.name, personId: resolution.auto_link } : { kind: "remember", name: prompt.name });
        } else if (prompt.waiting) {
          setLearnFor(id, { kind: "find", name: prompt.name, waiting: false, missed: true });
        }
      }
    },
    [meetingId, setLearnFor, loadPeople],
  );

  useEffect(() => {
    if (!persist) return;
    let cancelled = false;
    const stops: Array<() => void> = [];
    const keep = (p: Promise<() => void>) => p.then((fn) => { if (cancelled) fn(); else stops.push(fn); }).catch(() => {});
    const isCancelled = () => cancelled;
    keep(onSpeakersFound((outcome) => {
      if (outcome.meeting_id !== meetingId || !outcome.recognize) return;
      void refreshPrompts(isCancelled, true);
    }));
    // Also what happens behind this screen: Undo of a run, a person linked or merged elsewhere.
    keep(onMeetingSpeakersUpdated((e) => {
      if (e.meeting_id && e.meeting_id !== meetingId) return;
      void refreshPrompts(isCancelled, false);
    }));
    return () => { cancelled = true; stops.forEach((fn) => fn()); };
  }, [meetingId, persist, refreshPrompts]);

  // Compute meeting timing for the temporal timeline
  const meetingStartMs = useMemo(
    () => new Date(meeting.start_time).getTime(),
    [meeting.start_time]
  );

  const meetingDurationMs = useMemo(() => {
    if (meeting.duration_seconds) return meeting.duration_seconds * 1000;
    // Fallback: derive from transcript timestamps
    if (meeting.transcript.length >= 2) {
      const first = meeting.transcript[0].timestamp_ms;
      const last = meeting.transcript[meeting.transcript.length - 1].timestamp_ms;
      if (last > first) return last - first;
    }
    return 0;
  }, [meeting.duration_seconds, meeting.transcript]);

  if (speakersState.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground/50">
        <Users className="mb-3 h-6 w-6" />
        <p className="text-xs font-medium">{t("speakersTab.emptyTitle")}</p>
        <p className="mt-1 text-[11px] text-muted-foreground/40">
          {t("speakersTab.emptyBody")}
        </p>
      </div>
    );
  }

  return (
    <div className="p-3">
      {/* Temporal timeline */}
      {meeting.transcript.length >= 2 && meetingDurationMs > 0 && (
        <SpeakerTimeline
          segments={meeting.transcript}
          speakers={speakersState}
          meetingStartMs={meetingStartMs}
          meetingDurationMs={meetingDurationMs}
          onSegmentClick={onSegmentClick}
        />
      )}

      <div className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/40">
        {t("speakersTab.header", { count: speakersState.length })}
      </div>
      <div className="space-y-0.5">
        {speakersState.map((speaker, i) => {
          const known = people[speaker.id];
          // A name typed here that needs a choice, or a saved one (from the overlay) that does.
          const prompt: PersonPrompt | null =
            prompts[speaker.id] ??
            (known?.pending?.length && !dismissed[speaker.id]
              ? { name: speaker.display_name, candidates: known.pending, fresh: false }
              : null);
          return (
            <SpeakerRow
              key={speaker.id}
              speaker={speaker}
              // A person keeps one color in every meeting.
              color={known?.person?.color ?? speaker.color ?? speakerColorFor(i)}
              allSpeakers={speakersState}
              onRename={handleRename}
              people={known}
              prompt={prompt}
              onConfirmSuggestion={handleConfirmSuggestion}
              onRejectSuggestion={handleRejectSuggestion}
              onChoosePerson={handleChoosePerson}
              onDismissPrompt={closePrompt}
              learn={learn[speaker.id] ?? null}
              meetingId={meetingId}
              recognizeJob={recognizeJob}
              onRemember={handleRemember}
              onUpdate={handleUpdate}
              onNotNow={(sid) => setLearnFor(sid, null)}
              onFind={handleFind}
            />
          );
        })}
      </div>
    </div>
  );
}
