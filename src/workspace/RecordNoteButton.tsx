import { useEffect, useState } from "react";
import { Mic } from "lucide-react";
import { IconButton, Tooltip } from "../ui";
import { KeyActionTip } from "../launcher/KeyActionTip";
import { useShortcutLabel } from "../hooks/useShortcutLabel";
import { useT } from "../i18n";
import { getVoiceNoteStatus, voiceNoteSave } from "../lib/ipc";
import { onVoiceNoteStatus } from "../lib/events";
import { globalShortcutOn } from "../lib/shortcuts";
import { recordVoiceNote } from "../lib/voiceNote";
import { useConfigStore } from "../stores/configStore";
import { cn } from "../lib/utils";

/** Is a voice note being recorded, from here or with the key? */
function useRecordingNote(): boolean {
  const [recording, setRecording] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let heard = false;
    let stop: (() => void) | undefined;
    onVoiceNoteStatus((s) => {
      heard = true;
      setRecording(s.phase === "listening");
    })
      .then((fn) => (cancelled ? fn() : (stop = fn)))
      .catch(() => {});
    // One may be running already (an event, once one came, is newer).
    getVoiceNoteStatus()
      .then((s) => !cancelled && !heard && setRecording(s?.phase === "listening"))
      .catch(() => {});
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);
  return recording;
}

/**
 * The microphone beside a Library's "+": records a voice note into that workspace, and stops and
 * saves the one being recorded. `off`: a meeting is running, so notes are off (the tooltip says so).
 */
export function RecordNoteButton({ workspaceId, off }: { workspaceId: string; off: boolean }) {
  const t = useT("workspace");
  const shortcut = useShortcutLabel("voiceNote");
  const keyOn = useConfigStore((s) => globalShortcutOn("voiceNote", s.globalShortcutsOff, s.globalShortcutsOn));
  const recording = useRecordingNote();
  const name = recording ? t("library.stopNote") : t("library.recordNote");
  const effect = off ? t("help.recordNoteMeeting") : recording ? t("help.stopNote") : t("help.recordNote");
  return (
    <Tooltip
      content={
        <>
          <KeyActionTip name={name} shortcut={keyOn && !off ? shortcut : undefined} effect={effect} />
          {/* The key is off until turned on: said here, instead of showing a key that does nothing. */}
          {!keyOn && !off && shortcut && <span className="mt-1 block text-muted-foreground">{t("help.recordNoteKeyOff", { shortcut })}</span>}
        </>
      }
    >
      <IconButton
        aria-label={name}
        aria-pressed={recording}
        aria-disabled={off || undefined}
        onClick={() => {
          if (off) return;
          if (recording) void voiceNoteSave().catch(() => {});
          else void recordVoiceNote(workspaceId);
        }}
        className={cn(recording && "bg-primary/15 text-primary hover:text-primary", off && "cursor-default opacity-50")}
      >
        <Mic className="h-3.5 w-3.5" aria-hidden="true" />
      </IconButton>
    </Tooltip>
  );
}
