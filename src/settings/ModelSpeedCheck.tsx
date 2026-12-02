// "Check speed on this PC": runs a downloaded model on a bundled clip and says whether it keeps
// up with a live meeting here. Never during a meeting (the backend refuses too).

import { useState } from "react";
import { Gauge, Loader2 } from "lucide-react";
import { checkLocalModelSpeed } from "../lib/ipc";
import { describeSpeed } from "../lib/modelPicker";
import type { SpeedCheckResult } from "../lib/types";
import { useMeetingStore } from "../stores/meetingStore";

export function ModelSpeedCheck({
  engine,
  modelId,
  /** Another model check (or import) is running: only one runs at a time. */
  busyElsewhere = false,
  onBusyChange,
}: {
  engine: string;
  modelId: string;
  busyElsewhere?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SpeedCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inMeeting = useMeetingStore((s) => s.activeMeeting !== null || s.meetingStarting);

  const blockedReason = inMeeting
    ? "Not during a meeting: the check uses the processor at full speed."
    : busyElsewhere
      ? "Another model is being checked."
      : null;

  async function run() {
    setRunning(true);
    setError(null);
    onBusyChange?.(true);
    try {
      setResult(await checkLocalModelSpeed(engine, modelId));
    } catch (err) {
      setResult(null);
      setError(typeof err === "string" ? err : err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
      onBusyChange?.(false);
    }
  }

  const words = result ? describeSpeed(result) : null;
  const tone =
    words?.tone === "good" ? "text-success" : words?.tone === "bad" ? "text-red-500" : "text-foreground/80";

  return (
    <div className="mt-1 text-meta" data-testid="model-speed-check">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <button
          type="button"
          onClick={run}
          disabled={running || blockedReason !== null}
          title={blockedReason ?? "Runs the model on a 24-second sample (LibriSpeech, CC BY 4.0) and times it"}
          className="inline-flex items-center gap-1 rounded-md bg-accent px-2 py-1 font-medium text-foreground hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          {running ? <Loader2 className="h-3 w-3 animate-spin" /> : <Gauge className="h-3 w-3" />}
          {running ? "Checking…" : result ? "Check again" : "Check speed on this PC"}
        </button>
        {blockedReason && !running && <span className="text-muted-foreground">{blockedReason}</span>}
        {words && (
          <span role="status">
            <span className={`font-semibold ${tone}`}>{words.headline}</span>
            <span className="text-muted-foreground"> · {words.detail}</span>
          </span>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-0.5 text-red-500">
          {error}
        </p>
      )}
    </div>
  );
}
