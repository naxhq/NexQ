import type { Ref } from "react";
import { Pause, Play } from "lucide-react";
import type { ReadingSettings, ScrollKind } from "../../stores/talkingPointsStore";
import { Kbd, Segmented, Tooltip } from "../../ui";
import type { PrompterState } from "./prompterTypes";
import type { FollowAvailability } from "./voice";
import { useT } from "../../i18n";
import { TipBody } from "../TipBody";

/** How the note moves (manual, auto, my voice), play and pause, what is left to say, and the progress line. */
export function ReaderControls({
  reading,
  availability,
  p,
  honesty,
  saidLabel,
  progressRef,
  onMode,
}: {
  reading: ReadingSettings;
  availability: FollowAvailability;
  p: Pick<PrompterState, "playing" | "play" | "pause" | "followState">;
  honesty: string | null;
  saidLabel: string | null;
  progressRef: Ref<HTMLSpanElement>;
  onMode: (mode: ScrollKind) => void;
}) {
  const t = useT("talkingPoints");
  const followText = (state: string): string | undefined => {
    switch (state) {
      case "following":
        return t("reader.following");
      case "unsure":
        return t("reader.unsure");
      case "lost":
        return t("reader.lost");
      case "paused":
        return t("reader.paused");
      default:
        return undefined;
    }
  };
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-2.5 pb-1.5 pt-1">
        <Segmented
          label={t("reader.howMoves")}
          className="[&_button]:px-2"
          value={reading.mode}
          onChange={onMode}
          options={[
            { value: "manual", label: t("reader.manual") },
            { value: "auto", label: t("reader.auto") },
            {
              value: "voice",
              label: t("reader.voice"),
              ariaLabel: availability.ok ? t("reader.followVoice") : t("reader.followVoiceUnavailable", { message: availability.message }),
            },
          ]}
        />
        {reading.mode === "auto" && (
          <Tooltip
            content={
              <TipBody
                name={p.playing ? t("reader.pause") : t("reader.play")}
                help={p.playing ? t("help.pause") : t("help.play")}
                keys={<Kbd>Space</Kbd>}
              />
            }
          >
            <button
              type="button"
              aria-label={p.playing ? t("reader.pauseAuto") : t("reader.startAuto")}
              onClick={() => (p.playing ? p.pause() : p.play())}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none transition-colors hover:bg-primary/90 ui-focus ui-focus-pill"
            >
              {p.playing ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
            </button>
          </Tooltip>
        )}
        {reading.mode === "auto" && <span className="ui-meta text-muted-foreground tabular-nums">{t("reader.wpm", { wpm: reading.wpm })}</span>}
        {saidLabel && (
          <span className="ui-meta ml-auto shrink-0 tabular-nums text-muted-foreground" aria-live="polite">
            {saidLabel}
          </span>
        )}
        {reading.mode === "voice" && availability.ok && p.followState !== "off" && (
          <span className="ui-meta text-muted-foreground" role="status">
            {followText(p.followState)}
          </span>
        )}
      </div>
      {reading.mode === "voice" && availability.ok && honesty && (
        <p className="ui-meta shrink-0 px-3 pb-1.5 text-muted-foreground">{honesty}</p>
      )}
      {reading.mode === "voice" && !availability.ok && (
        <p className="ui-meta shrink-0 px-3 pb-1.5 text-muted-foreground" role="status">
          {availability.message}
        </p>
      )}
      <div className="tp-progress shrink-0" aria-hidden>
        <span ref={progressRef} style={{ transform: "scaleX(0)" }} />
      </div>
    </>
  );
}
