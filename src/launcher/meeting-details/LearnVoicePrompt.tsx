import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button, Tooltip } from "../../ui";
import { getRecognizeInfo } from "../../lib/ipc";
import type { JobView, SpeakersInfo } from "../../lib/types";
import { jobStatusText } from "../import/importForm";
import { JobProgressBar } from "../import/JobRows";
import { useT } from "../../i18n";
import { speakersReason } from "../../lib/recognizePeople";

/** The question under a speaker the person has just renamed, while speaker memory is on. */
export type LearnPrompt =
  /** A new name with a voice signature in this meeting: "Remember Jill's voice?" */
  | { kind: "remember"; name: string }
  /** The name of a person NexQ knows, and the voice agrees: "Update Jill's voice with this meeting?" */
  | { kind: "update"; name: string; personId: string }
  /** This speaker has no voice signature in this meeting: "Find this voice". */
  | { kind: "find"; name: string; waiting: boolean; missed: boolean };

interface Props {
  prompt: LearnPrompt;
  meetingId: string;
  /** The "Recognize people" job of this meeting, while there is one. */
  job: JobView | null;
  onRemember: () => void;
  onUpdate: () => void;
  onNotNow: () => void;
  onFind: () => void;
}

/**
 * Inline under the speaker's row (no window): "Remember Jill's voice?", "Update Jill's voice with this meeting?",
 * or, when there is no voice yet, "Find this voice", which runs Recognize people for this meeting.
 */
export function LearnVoicePrompt({ prompt, meetingId, job, onRemember, onUpdate, onNotNow, onFind }: Props) {
  const t = useT("meeting");
  const [info, setInfo] = useState<SpeakersInfo | null>(null);
  const finding = prompt.kind === "find";
  useEffect(() => {
    if (!finding) return;
    getRecognizeInfo(meetingId).then(setInfo).catch(() => setInfo(null));
  }, [finding, meetingId, job?.status]);

  if (prompt.kind === "find") {
    const reason = speakersReason(info);
    const blocked = !info || !info.available;
    const busy = prompt.waiting || job !== null;
    return (
      <div role="group" aria-label={t("speakersTab.people.noPrint")} className="mt-1.5 rounded-lg border border-border/30 bg-secondary/20 px-2.5 py-2" data-testid="learn-prompt-find">
        <p className="text-[11px] text-foreground">{prompt.missed ? t("speakersTab.people.notFound") : t("speakersTab.people.noPrint")}</p>
        {busy ? (
          <div className="mt-1.5" data-testid="learn-prompt-progress">
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground" role="status">
              <Loader2 className="h-3 w-3 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              <span>{job ? jobStatusText(job) : t("speakersTab.people.finding")}</span>
            </p>
            {job?.status === "running" && <JobProgressBar job={job} />}
          </div>
        ) : (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {!prompt.missed && (
              <Tooltip content={reason ?? t("speakersTab.people.findVoiceHelp")}>
                <Button size="sm" variant="primary" aria-disabled={blocked || undefined} className={blocked ? "opacity-60" : undefined} onClick={() => !blocked && onFind()}>
                  {t("speakersTab.people.findVoice")}
                </Button>
              </Tooltip>
            )}
            <Tooltip content={t("speakersTab.people.notNowHelp")}>
              <Button size="sm" variant="quiet" onClick={onNotNow}>
                {t("speakersTab.people.notNow")}
              </Button>
            </Tooltip>
          </div>
        )}
        {!busy && reason && !prompt.missed && <p className="mt-1 text-[11px] text-muted-foreground">{reason}</p>}
      </div>
    );
  }

  const remember = prompt.kind === "remember";
  const question = t(remember ? "speakersTab.people.remember" : "speakersTab.people.update", { name: prompt.name });
  return (
    <div role="group" aria-label={question} className="mt-1.5 rounded-lg border border-border/30 bg-secondary/20 px-2.5 py-2" data-testid={remember ? "learn-prompt-remember" : "learn-prompt-update"}>
      <p className="text-[11px] text-foreground">{question}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <Tooltip content={t(remember ? "speakersTab.people.rememberHelp" : "speakersTab.people.updateHelp", { name: prompt.name })}>
          <Button size="sm" variant="primary" onClick={remember ? onRemember : onUpdate}>
            {t(remember ? "speakersTab.people.rememberYes" : "speakersTab.people.updateYes")}
          </Button>
        </Tooltip>
        <Tooltip content={t("speakersTab.people.notNowHelp")}>
          <Button size="sm" variant="quiet" onClick={onNotNow}>
            {t("speakersTab.people.notNow")}
          </Button>
        </Tooltip>
      </div>
    </div>
  );
}
