import { useState } from "react";
import { AudioAppIcon } from "../components/AudioAppIcon";
import { useAudioApps, useThemSource } from "../hooks/useThemSource";
import { ALL_SYSTEM_AUDIO, CALL_APP_AUTO, NEEDS_WINDOWS_11, appLabel } from "../lib/themSource";
import { useConfigStore } from "../stores/configStore";
import type { AudioApp, ThemAudioSource } from "../lib/types";

type Choice = "all" | "call_app_auto" | "app";

const CHOICES: { id: Choice; label: string; description: string }[] = [
  {
    id: "all",
    label: "All system audio",
    description: "Everything this PC plays. The default, and the right choice if you are unsure.",
  },
  {
    id: "call_app_auto",
    label: "Call app (auto)",
    description:
      "Only the app NexQ sees the call in (Zoom, Teams, a browser tab). Captures all system audio while no call is found.",
  },
  {
    id: "app",
    label: "A specific app",
    description: "Only this app, picked by name. NexQ finds it again when it restarts.",
  },
];

/**
 * Settings > Audio: which audio "Them" listens to. Capturing one app keeps
 * music, notifications and other tabs out of the transcript. Needs Windows 11;
 * on anything older the options are off and say why.
 */
export function ThemAudioSourceSettings() {
  const saved = useConfigStore((s) => s.themAudioSource);
  const setSource = useConfigStore((s) => s.setThemAudioSource);
  const { perApp } = useThemSource();
  const [picking, setPicking] = useState(false);
  const choice: Choice = picking ? "app" : saved.mode;
  const { apps, loaded } = useAudioApps(choice === "app" && perApp.supported);
  const reason = perApp.supported ? null : (perApp.reason ?? NEEDS_WINDOWS_11);

  const choose = (id: Choice) => {
    if (id !== "all" && !perApp.supported) return;
    if (id === "app") {
      setPicking(true);
      return;
    }
    setPicking(false);
    setSource(id === "all" ? ALL_SYSTEM_AUDIO : CALL_APP_AUTO);
  };

  const chooseApp = (source: ThemAudioSource) => {
    setPicking(false);
    setSource(source);
  };

  // The saved app is listed even while it isn't running.
  const savedApp = saved.mode === "app" ? saved : null;
  const rows: AudioApp[] = [...apps];
  if (savedApp && !rows.some((a) => a.exe === savedApp.exe)) {
    rows.unshift({ exe: savedApp.exe, name: appLabel(savedApp), call_app: false, playing: false, icon: null });
  }

  return (
    <div className="rounded-xl border border-border/20 bg-card/40 px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xs font-medium text-foreground" id="them-source-heading">
          Audio from the other side
        </p>
        {reason && <span className="text-meta text-muted-foreground/70">{reason}</span>}
      </div>
      <p className="mt-0.5 text-meta text-muted-foreground/70">
        Choose what "Them" listens to. Changing it in a meeting applies at once; transcription keeps running.
      </p>

      <div role="radiogroup" aria-labelledby="them-source-heading" className="mt-2 flex flex-col gap-1">
        {CHOICES.map((c) => {
          const disabled = c.id !== "all" && !perApp.supported;
          const checked = choice === c.id;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-disabled={disabled || undefined}
              onClick={() => choose(c.id)}
              className={`flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors duration-150 ${
                disabled
                  ? "cursor-not-allowed border-transparent opacity-50"
                  : checked
                    ? "cursor-pointer border-primary/40 bg-primary/5"
                    : "cursor-pointer border-transparent hover:bg-accent/40"
              }`}
            >
              <span
                aria-hidden="true"
                className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                  checked ? "border-primary" : "border-muted-foreground/40"
                }`}
              >
                {checked && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-medium text-foreground">
                  {c.label}
                  {c.id === "app" && saved.mode === "app" && !picking && (
                    <span className="ml-1.5 font-normal text-muted-foreground/70">· {appLabel(saved)}</span>
                  )}
                </span>
                <span className="block text-meta text-muted-foreground/70">{c.description}</span>
              </span>
            </button>
          );
        })}
      </div>

      {choice === "app" && perApp.supported && (
        <div role="radiogroup" aria-label="App to listen to" className="mt-2 flex max-h-48 flex-col overflow-y-auto rounded-lg border border-border/20 p-1">
          {rows.map((app) => {
            const checked = savedApp?.exe === app.exe && !picking;
            return (
              <button
                key={app.exe}
                type="button"
                role="radio"
                aria-checked={checked}
                onClick={() => chooseApp({ mode: "app", exe: app.exe, name: app.name })}
                className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors duration-150 ${
                  checked ? "bg-accent/60 text-foreground" : "text-muted-foreground/80 hover:bg-accent/40 hover:text-foreground"
                }`}
              >
                <AudioAppIcon icon={app.icon} />
                <span className="min-w-0 flex-1 truncate">{app.name}</span>
                <span className="shrink-0 text-meta text-muted-foreground/60">
                  {app.playing ? "Playing audio" : apps.some((a) => a.exe === app.exe) ? "Running" : "Not running"}
                </span>
              </button>
            );
          })}
          {loaded && rows.length === 0 && (
            <p className="px-2 py-1.5 text-meta text-muted-foreground/60">
              No call app is running and nothing else is playing audio. Start the app, then pick it here.
            </p>
          )}
        </div>
      )}

      <p className="mt-2 text-meta text-muted-foreground/60">
        Echo cancellation keeps using all system audio, so your microphone stays clean whichever you choose. If the
        app goes quiet or closes, NexQ tells you in the meeting; it never switches on its own.
      </p>
    </div>
  );
}
