import { useState, useEffect, useRef } from "react";
import { useSpeakerStore } from "../stores/speakerStore";
import { useTranscriptStore } from "../stores/transcriptStore";
import { joinPerson, peopleForKind, type LinePerson } from "../lib/lineSpeaker";
import { UserPlus, X } from "lucide-react";
import { useT } from "../i18n";
import { Tooltip } from "../ui";
import { speakerDisplayName } from "../lib/displayNames";
import { TruncatedText } from "../ui/TruncatedText";
import { LiveSuggestion, usePersonName } from "./LiveSuggestion";
import type { LivePersonRef } from "../lib/types";

/**
 * "Is Speaker 2 Alice?": speaker memory heard a voice close to a person you named before. One card at a time,
 * with yes and no. Closing it keeps the question on the speaker's name ("Alice?") for later.
 */
function SuggestionCard() {
  const t = useT("overlay");
  const speakers = useSpeakerStore((s) => s.speakers);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  // A speaker all of whose lines went to another person is not asked about.
  const asked = Object.values(speakers).find((s) => s.live_suggestion && !s.joined_into && !closed.has(`${s.id}:${s.live_suggestion.id}`));
  if (!asked?.live_suggestion) return null;
  const suggestion = asked.live_suggestion;
  const key = `${asked.id}:${suggestion.id}`;
  return (
    <SuggestionCardBody
      speakerId={asked.id}
      speakerName={speakerDisplayName(asked.display_name, t, asked.id)}
      suggestion={suggestion}
      onClose={() => setClosed((c) => new Set(c).add(key))}
    />
  );
}

function SuggestionCardBody({ speakerId, speakerName, suggestion, onClose }: { speakerId: string; speakerName: string; suggestion: LivePersonRef; onClose: () => void }) {
  const t = useT("overlay");
  const name = usePersonName(suggestion);
  return (
    <div className="mx-1 mb-1.5 flex items-center gap-2 rounded-lg border border-purple-400/20 bg-purple-400/5 px-3 py-2 animate-in slide-in-from-bottom-2 duration-200" data-testid="live-suggestion-card">
      <UserPlus className="h-3.5 w-3.5 shrink-0 text-purple-400" />
      <TruncatedText text={t("liveNames.question", { speaker: speakerName, name })} className="min-w-0 flex-1 text-xs text-muted-foreground/80" />
      <LiveSuggestion speakerId={speakerId} suggestion={suggestion} showName={false} />
      <Tooltip content={t("liveNames.dismissHelp")}>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-md p-0.5 text-muted-foreground/50 hover:text-muted-foreground/80 hover:bg-white/5 transition-colors cursor-pointer"
          aria-label={t("speakerNaming.dismiss")}
        >
          <X className="h-3 w-3" />
        </button>
      </Tooltip>
    </div>
  );
}

export function SpeakerNamingBanner() {
  return (
    <>
      <SuggestionCard />
      <NamingCard />
    </>
  );
}

function NamingCard() {
  const t = useT("overlay");
  const pendingNaming = useSpeakerStore((s) => s.pendingNaming);
  const renameSpeaker = useSpeakerStore((s) => s.renameSpeaker);
  const dismissNaming = useSpeakerStore((s) => s.dismissNaming);
  const speakers = useSpeakerStore((s) => s.speakers);
  const speakerOrder = useSpeakerStore((s) => s.speakerOrder);
  const segments = useTranscriptStore((s) => s.segments);

  const [name, setName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startTimeRef = useRef(0);
  const [timerProgress, setTimerProgress] = useState(100);
  // Ref to guard against stale closures during rapid speaker detection
  const pendingRef = useRef(pendingNaming);
  pendingRef.current = pendingNaming;

  // Reset input and restart auto-dismiss timer when pendingNaming changes
  useEffect(() => {
    if (!pendingNaming) return;
    setName("");
    setTimerProgress(100);
    startTimeRef.current = Date.now();
    inputRef.current?.focus();

    const TIMEOUT_MS = 10000;

    // Animate timer bar
    const interval = setInterval(() => {
      const elapsed = Date.now() - startTimeRef.current;
      const remaining = Math.max(0, 100 - (elapsed / TIMEOUT_MS) * 100);
      setTimerProgress(remaining);
    }, 100);

    timerRef.current = setTimeout(() => {
      dismissNaming();
    }, TIMEOUT_MS);

    return () => {
      clearInterval(interval);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [pendingNaming, dismissNaming]);

  if (!pendingNaming) return null;

  const pendingSpeaker = speakers[pendingNaming];
  const defaultName = speakerDisplayName(pendingSpeaker?.display_name ?? pendingNaming, t, pendingNaming);

  // The people this speaker's lines can go to ("Actually this is..."): not itself, not anyone already joined away, and
  // only people told apart by voice or added by hand (the lines of "Room" or "You" have no popover to undo it from).
  const people = peopleForKind("person", speakers, segments);
  const mergeTargets = speakerOrder.flatMap((id) => people.filter((p) => p.key === id && id !== pendingNaming));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const current = pendingRef.current;
    if (!current) return;
    const trimmed = name.trim();
    if (trimmed) {
      renameSpeaker(current, trimmed);
    } else {
      dismissNaming();
    }
  };

  // All lines of this speaker, and what it says later, go to the person picked. The speaker is hidden, not deleted,
  // so the line popover's Undo can bring it back.
  const handleMerge = (target: LinePerson) => {
    const current = pendingRef.current;
    if (!current) return;
    joinPerson(current, target);
  };

  return (
    <div className="mx-1 mb-1.5 rounded-lg border border-purple-400/20 bg-purple-400/5 px-3 py-2 animate-in slide-in-from-bottom-2 duration-200">
      {/* Header row */}
      <div className="flex items-center gap-2 mb-2">
        <UserPlus className="h-3.5 w-3.5 shrink-0 text-purple-400" />
        <span className="min-w-0 text-xs text-muted-foreground/80">
          {t("speakerNaming.detected")}
          <span className="ml-1 break-words font-semibold text-purple-400">{defaultName}</span>
        </span>
        <Tooltip content={t("speakerNaming.dismissHelp")}>
          <button
            type="button"
            onClick={dismissNaming}
            className="ml-auto shrink-0 rounded-md p-0.5 text-muted-foreground/50 hover:text-muted-foreground/80 hover:bg-white/5 transition-colors cursor-pointer"
            aria-label={t("speakerNaming.dismiss")}
          >
            <X className="h-3 w-3" />
          </button>
        </Tooltip>
      </div>

      {/* Two-action row */}
      <div className="flex flex-wrap gap-2">
        {/* Left: Name this speaker */}
        <div className="min-w-0 flex-1 basis-44 rounded-md bg-white/[0.03] border border-white/[0.06] p-2">
          <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground/50 mb-1.5">
            {t("speakerNaming.nameThis")}
          </div>
          <form onSubmit={handleSubmit} className="flex gap-1.5">
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("speakerNaming.placeholder")}
              maxLength={40}
              className="flex-1 min-w-0 rounded-md bg-white/5 border border-purple-400/20 px-2 py-1 text-xs text-foreground/90 placeholder:text-muted-foreground/40 outline-none focus:border-purple-400/40"
            />
            <button
              type="submit"
              className="shrink-0 rounded-md bg-purple-400/15 px-2.5 py-1 text-xs font-medium text-purple-400 hover:bg-purple-400/25 transition-colors cursor-pointer"
            >
              {t("speakerNaming.save")}
            </button>
          </form>
        </div>

        {/* Right: Merge into existing */}
        {mergeTargets.length > 0 && (
          <div className="min-w-0 flex-1 basis-44 rounded-md bg-white/[0.03] border border-white/[0.06] p-2">
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground/50 mb-1.5">
              {t("speakerNaming.actuallyThis")}
            </div>
            <div className="flex flex-wrap gap-1">
              {mergeTargets.map((target) => {
                const targetName = speakerDisplayName(target.name, t, target.key);
                return (
                  <Tooltip key={target.key} content={t("speakerNaming.actuallyHelp", { name: defaultName, target: targetName })}>
                    <button
                      type="button"
                      onClick={() => handleMerge(target)}
                      className="flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-xs text-muted-foreground/70 hover:bg-white/[0.08] hover:text-foreground/80 transition-colors cursor-pointer"
                    >
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: target.color ?? "#6b7280" }} />
                      {targetName}
                    </button>
                  </Tooltip>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Timer bar */}
      <div className="mt-2 h-[2px] rounded-full bg-white/5 overflow-hidden">
        <div
          className="h-full rounded-full bg-purple-400/30 transition-all duration-100"
          style={{ width: `${timerProgress}%` }}
        />
      </div>
    </div>
  );
}
