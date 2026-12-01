import { useCallback, useEffect, useState } from "react";
import { useConfigStore } from "../stores/configStore";
import { useModelDownload } from "../hooks/useModelDownload";
import { getSpeakerModelStatus } from "../lib/ipc";
import type { SpeakerModelStatus } from "../lib/types";

function megabytes(bytes: number): string {
  return `${Math.round(bytes / 1_000_000)} MB`;
}

/**
 * "Tell speakers apart on this PC": off until the user turns it on. Turning it
 * on fetches the small speaker model (once); the meeting then names who is
 * talking on the other side, using the PC alone.
 */
export function LocalDiarizationSetting() {
  const enabled = useConfigStore((s) => s.localDiarization);
  const setEnabled = useConfigStore((s) => s.setLocalDiarization);
  const setModelReady = useConfigStore((s) => s.setSpeakerModelReady);
  const { downloads, startDownload, cancelDownload } = useModelDownload();
  const [model, setModel] = useState<SpeakerModelStatus | null>(null);

  const refresh = useCallback(() => {
    getSpeakerModelStatus()
      .then((status) => {
        setModel(status);
        setModelReady(status.downloaded);
      })
      .catch(() => setModel(null));
  }, [setModelReady]);
  useEffect(refresh, [refresh]);

  const progress = model ? downloads[`${model.engine}:${model.model_id}`] : undefined;
  const status = progress?.status;
  const busy = status === "downloading" || status === "verifying" || status === "extracting";
  useEffect(() => {
    if (status === "complete") refresh();
  }, [status, refresh]);

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    if (next && model && !model.downloaded && !busy) void startDownload(model.engine, model.model_id);
  };

  const needsModel = enabled && model !== null && !model.downloaded;

  return (
    <div className="rounded-xl border border-border/20 bg-card/40 px-4 py-3">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-foreground">Tell speakers apart on this PC</p>
          <p className="mt-0.5 text-meta text-muted-foreground/70">
            Names who is talking on the other side of the call, or in the room, with a small model that runs on your PC.
            Nothing is uploaded. With Deepgram speaker detection on, it keeps the names steady.
          </p>
        </div>
        <button
          onClick={toggle}
          role="switch"
          aria-checked={enabled}
          aria-label="Tell speakers apart on this PC"
          className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-all duration-200 ${
            enabled ? "bg-primary shadow-[0_0_0_3px_hsl(var(--primary)/0.12)]" : "bg-muted"
          }`}
        >
          <span
            className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-all duration-200 ${
              enabled ? "translate-x-4 scale-105" : "translate-x-0"
            }`}
          />
        </button>
      </div>
      {enabled && model && (
        <p className="mt-2 text-meta text-muted-foreground/70" role="status">
          {busy ? (
            <>
              Downloading the speaker model ({megabytes(model.size_bytes)}){progress && progress.percent > 0 ? `, ${Math.round(progress.percent)}%` : ""}{" "}
              <button className="underline" onClick={() => void cancelDownload(model.engine, model.model_id)}>
                Cancel
              </button>
            </>
          ) : needsModel ? (
            <>
              {status === "error" ? "The download did not finish. " : "Speakers are told apart once the speaker model is on this PC. "}
              <button className="underline" onClick={() => void startDownload(model.engine, model.model_id)}>
                {status === "error" ? "Try again" : `Download (${megabytes(model.size_bytes)})`}
              </button>
            </>
          ) : (
            "Speaker model ready. It starts with your next meeting."
          )}
        </p>
      )}
    </div>
  );
}
