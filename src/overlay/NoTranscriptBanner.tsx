import { AlertTriangle, X } from "lucide-react";
import { STT_LABELS } from "../components/ServiceStatusBar";
import { useNoTranscriptWarning } from "../hooks/useNoTranscriptWarning";
import { NO_TRANSCRIPT_AFTER_MS } from "../lib/sttWatchdog";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useT } from "../i18n";

/** "Audio is coming in but this party's provider returns nothing" (per party). */
export function NoTranscriptBanner({ onOpenDevLog }: { onOpenDevLog?: () => void }) {
  const t = useT("overlay");
  const { parties, dismiss } = useNoTranscriptWarning();
  const meetingAudioConfig = useConfigStore((s) => s.meetingAudioConfig);
  if (parties.length === 0) return null;

  return (
    <div className="mx-1 mb-1.5 space-y-1">
      {parties.map((party) => {
        const id = meetingAudioConfig?.[party].stt_provider ?? "";
        const provider = STT_LABELS[id] ?? (id || t("noTranscript.theProvider"));
        const who = party === "you" ? t("noTranscript.you") : t("noTranscript.them");
        return (
          <div
            key={party}
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-2.5 py-2"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-meta leading-relaxed text-amber-200/80">
                <span className="font-semibold text-amber-400">{t("noTranscript.title", { who })}</span>{" "}
                {t("noTranscript.body", { seconds: NO_TRANSCRIPT_AFTER_MS / 1000, provider })}
              </p>
              <div className="mt-1 flex gap-3 text-meta font-medium">
                {onOpenDevLog && (
                  <button onClick={onOpenDevLog} className="text-amber-400 hover:text-amber-300">
                    {t("noTranscript.openDevLog")}
                  </button>
                )}
                <button
                  onClick={() => useMeetingStore.getState().openSettings("meeting_audio")}
                  className="text-amber-400 hover:text-amber-300"
                >
                  {t("noTranscript.changeProvider")}
                </button>
              </div>
            </div>
            <button
              onClick={() => dismiss(party)}
              className="rounded p-0.5 text-amber-200/50 hover:text-amber-200"
              aria-label={t("noTranscript.dismiss", { who })}
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
