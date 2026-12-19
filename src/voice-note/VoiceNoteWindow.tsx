import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Loader2, MicOff } from "lucide-react";
import { useT } from "../i18n";
import { getVoiceNoteStatus, voiceNoteCancel, voiceNoteSave } from "../lib/ipc";
import { onVoiceNoteLevel, onVoiceNoteStatus } from "../lib/events";
import { backendTextNow } from "../lib/backendMessage";
import { workspaceDisplayName } from "../lib/displayNames";
import { TruncatedText } from "../ui/TruncatedText";
import type { VoiceNoteStatus } from "../lib/types";

/** Bars of the level meter, newest on the right. */
const BARS = 7;

const ghost =
  "cursor-pointer rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground outline-none transition-colors duration-150 hover:bg-white/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60";
const solid =
  "cursor-pointer rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground shadow-sm shadow-primary/30 outline-none transition-all duration-150 hover:brightness-110 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring/60";

/**
 * The loudness of the last moments as a few bars. The levels are scaled by the loudest one heard
 * lately, so a quiet headset still moves them.
 */
function LevelBars() {
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0));
  const peak = useRef(0.02);
  const slice = useRef<number[]>([]);
  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;
    onVoiceNoteLevel((level) => {
      // About 30 levels a second; a bar moves every 3 of them.
      slice.current.push(level);
      if (slice.current.length < 3) return;
      const loudest = Math.max(...slice.current);
      slice.current = [];
      peak.current = Math.max(0.02, peak.current * 0.97, loudest);
      setLevels((prev) => [...prev.slice(1), Math.min(1, loudest / peak.current)]);
    })
      .then((fn) => (cancelled ? fn() : (stop = fn)))
      .catch(() => {});
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);
  return (
    <span className="flex h-5 w-8 shrink-0 items-center justify-between" aria-hidden="true">
      {levels.map((l, i) => (
        <span key={i} className="w-[3px] rounded-full bg-primary transition-[height] duration-100" style={{ height: `${Math.max(3, Math.round(l * 20))}px` }} />
      ))}
    </span>
  );
}

/**
 * The voice note window: a small pill at the top of the screen while a note is recorded
 * ("Listening", with Save and Cancel), then saved ("Saved to Acme"). It never takes the focus;
 * the backend closes it a moment after the note is saved.
 */
export function VoiceNote({ status }: { status: VoiceNoteStatus }) {
  const t = useT("app");
  const workspace = "workspace" in status ? workspaceDisplayName(status.workspace, t) : "";
  const [title, detail] = (() => {
    switch (status.phase) {
      case "listening":
        return [t("voiceNote.listening"), t("voiceNote.noteFor", { workspace })];
      case "saving":
        return [t("voiceNote.saving"), t("voiceNote.noteFor", { workspace })];
      case "saved":
        return [t("voiceNote.saved"), t("voiceNote.savedTo", { workspace })];
      case "nothing":
        return [t("voiceNote.nothing"), t("voiceNote.nothingSaved")];
      case "error":
        return [t("voiceNote.failed"), backendTextNow(status.error)];
      default:
        return ["", ""];
    }
  })();

  return (
    <div
      role="status"
      aria-live="polite"
      className="dark island-pill-in relative flex h-14 max-w-full items-center gap-3 overflow-hidden rounded-full border border-white/10 bg-[hsl(228_22%_9%/0.96)] pl-4 pr-2 text-foreground shadow-[0_10px_30px_-8px_rgba(0,0,0,0.6)] backdrop-blur-xl"
    >
      {status.phase === "listening" && <LevelBars />}
      {status.phase === "saving" && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden="true" />}
      {status.phase === "saved" && <Check className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />}
      {status.phase === "nothing" && <MicOff className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      {status.phase === "error" && <AlertCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />}

      <div className="min-w-0 flex-1 leading-tight">
        <TruncatedText as="p" text={title} className="text-[13px] font-semibold" />
        <TruncatedText text={detail} className="block text-[11px] font-medium text-muted-foreground/80" />
      </div>

      {(status.phase === "listening" || status.phase === "saving") && (
        <div className="ml-1 flex shrink-0 items-center gap-1">
          <button type="button" onClick={() => void voiceNoteCancel().catch(() => {})} className={ghost}>
            {t("voiceNote.cancel")}
          </button>
          {status.phase === "listening" && (
            <button type="button" onClick={() => void voiceNoteSave().catch(() => {})} className={solid}>
              {t("voiceNote.save")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** The window's root: follows the backend's status. */
export function VoiceNoteWindow() {
  const [status, setStatus] = useState<VoiceNoteStatus>({ phase: "idle" });

  useEffect(() => {
    document.documentElement.classList.add("dark");
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";

    // Dev only: `?view=voice-note&demo=listening|saving|saved|nothing|error` previews the pill in a browser.
    const demo = new URLSearchParams(window.location.search).get("demo");
    if (window.location.port === "5173" && demo) {
      const workspace = { id: "demo", name: "Acme" };
      const error = { code: "voiceNote.noMicrophone", params: {}, message: "" };
      setStatus(
        demo === "error" ? { phase: "error", error } : demo === "nothing" ? { phase: "nothing" } : ({ phase: demo, workspace } as VoiceNoteStatus),
      );
      return;
    }

    let cancelled = false;
    let heard = false;
    let stop: (() => void) | undefined;
    onVoiceNoteStatus((s) => {
      heard = true;
      setStatus(s);
    })
      .then((fn) => (cancelled ? fn() : (stop = fn)))
      .catch(() => {});
    // The status may have moved on before the page loaded (an event, once one came, is newer).
    getVoiceNoteStatus()
      .then((s) => {
        if (!cancelled && !heard) setStatus(s);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  if (status.phase === "idle") return null;
  return (
    <div className="h-screen w-screen p-1">
      <VoiceNote status={status} />
    </div>
  );
}
