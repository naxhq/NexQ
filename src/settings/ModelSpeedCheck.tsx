// "Check speed on this PC": runs a downloaded model on a bundled clip and says whether it keeps
// up with a live meeting here. Never during a meeting (the backend refuses too).

import { useState } from "react";
import { Gauge, Loader2 } from "lucide-react";
import { checkLocalModelSpeed } from "../lib/ipc";
import { describeSpeed } from "../lib/modelPicker";
import type { SpeedCheckResult } from "../lib/types";
import { useMeetingStore } from "../stores/meetingStore";
import { useT } from "../i18n";
import { Term, Tooltip } from "../ui";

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
  const t = useT("models");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SpeedCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inMeeting = useMeetingStore((s) => s.activeMeeting !== null || s.meetingStarting);

  const blockedReason = inMeeting
    ? t("speed.inMeeting")
    : busyElsewhere
      ? t("speed.busy")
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
        <Tooltip content={blockedReason ?? t("speed.help")}>
          <span className="inline-flex">
          <button
            type="button"
            onClick={run}
            disabled={running || blockedReason !== null}
            className="inline-flex items-center gap-1 rounded-md bg-accent px-2 py-1 font-medium text-foreground hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {running ? <Loader2 className="h-3 w-3 animate-spin" /> : <Gauge className="h-3 w-3" />}
            {running ? t("speed.checking") : result ? t("speed.again") : t("speed.check")}
            </button>
          </span>
        </Tooltip>
        {blockedReason && !running && <span className="text-muted-foreground">{blockedReason}</span>}
        {words && (
          <span role="status">
            <span className={`font-semibold ${tone}`}>{words.headline}</span>
            <span className="text-muted-foreground"> · {withRtfTerm(words.detail)}</span>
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

/** "RTF 0.20 (...)": the RTF word explains itself. */
function withRtfTerm(detail: string) {
  const at = detail.indexOf("RTF");
  if (at < 0) return detail;
  return (
    <>
      {detail.slice(0, at)}
      <Term id="speed">RTF</Term>
      {detail.slice(at + 3)}
    </>
  );
}
