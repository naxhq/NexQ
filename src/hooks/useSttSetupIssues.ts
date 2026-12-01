import { useEffect, useMemo } from "react";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useSttSetupStore } from "../stores/sttSetupStore";
import { sttSetupIssues, type SttSetupIssues } from "../lib/sttSetup";

/**
 * The sides whose saved engine cannot run right now ("needs setup"), for the footer and the settings.
 * Reads the downloaded models again when a side's engine changes and when a download finishes.
 */
export function useSttSetupIssues(): SttSetupIssues {
  const config = useConfigStore((s) => s.meetingAudioConfig);
  const audioMode = useMeetingStore((s) => s.audioMode);
  const engines = useSttSetupStore((s) => s.engines);
  const you = config?.you.stt_provider;
  const them = config?.them.stt_provider;

  useEffect(() => {
    void useSttSetupStore.getState().refresh();
  }, [you, them]);

  useEffect(() => {
    let off: (() => void) | undefined;
    let cancelled = false;
    import("../lib/events")
      .then(({ onModelDownloadProgress }) =>
        onModelDownloadProgress((e) => {
          if (e.status === "complete") void useSttSetupStore.getState().refresh();
        }),
      )
      .then((unlisten) => {
        if (cancelled) unlisten();
        else off = unlisten;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      off?.();
    };
  }, []);

  return useMemo(() => sttSetupIssues(config, engines, audioMode), [config, engines, audioMode]);
}
