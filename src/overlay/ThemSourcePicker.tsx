import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Volume2 } from "lucide-react";
import { anchorOf, placeBox } from "../ui/portal";
import { AudioAppIcon } from "../components/AudioAppIcon";
import { useAudioApps, useThemSource } from "../hooks/useThemSource";
import { useT } from "../i18n";
import { useConfigStore } from "../stores/configStore";
import {
  ALL_SYSTEM_AUDIO,
  CALL_APP_AUTO,
  chipDescription,
  chipLabel,
  sourceEquals,
  statusNote,
} from "../lib/themSource";
import { Tooltip, TruncatedText } from "../ui";
import type { AudioApp, ThemAudioSource, ThemSourceStatus } from "../lib/types";

const POPOVER_WIDTH = 264;
const MAX_LIST_HEIGHT = 260;
/** Rows before the list of apps: All system audio, Call app (auto). */
const FIRST_APP_ROW = 2;

interface Row {
  key: string;
  label: string;
  hint?: string;
  source: ThemAudioSource;
  disabled?: boolean;
  /** An app row: shows its icon. */
  app?: AudioApp;
}

/** The source a status says is in force (its mode; for one app, that app). */
function sourceOfStatus(status: ThemSourceStatus | null, saved: ThemAudioSource): ThemAudioSource {
  if (!status) return saved;
  if (status.mode === "all") return ALL_SYSTEM_AUDIO;
  if (status.mode === "call_app_auto") return CALL_APP_AUTO;
  return status.exe ? { mode: "app", exe: status.exe, name: status.app_name } : saved;
}

/**
 * Chip beside the Them control: what "Them" listens to, and a switcher for
 * this meeting. Lists all system audio, Call app (auto), and the running call
 * apps and apps playing audio now (NexQ left out), with their icons. A choice
 * lasts for this meeting only (the saved one is in Settings) and replaces only
 * Them's capture: transcription and the recording keep running.
 */
export function ThemSourcePicker() {
  const t = useT("audio");
  const { saved, status, perApp, switchForMeeting } = useThemSource();
  // On a microphone there is nothing to switch here: the chip says so and points to Settings.
  const onMic = useConfigStore((s) => s.meetingAudioConfig?.them.is_input_device ?? false);
  const [open, setOpen] = useState(false);
  const [focusIdx, setFocusIdx] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight?: number }>({ top: 0, left: 0 });
  const chipRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const { apps, loaded } = useAudioApps(open);

  // What the backend is doing decides the check mark: a per-app mode that
  // captures everything (no call found) still shows its own mode as chosen.
  const chosen = sourceOfStatus(status, saved);

  const reason = perApp.supported ? undefined : (perApp.reason ?? t("listen.needsWindows11"));
  const rows: Row[] = [
    { key: "all", label: t("listen.allSound"), hint: t("listen.allSoundHint"), source: ALL_SYSTEM_AUDIO },
    {
      key: "auto",
      label: t("listen.callAppAuto"),
      hint: reason ?? t("listen.callAppAutoHint"),
      source: CALL_APP_AUTO,
      disabled: !perApp.supported,
    },
    ...apps.map<Row>((app) => ({
      key: `app:${app.exe}`,
      label: app.name,
      hint: reason ?? (app.playing ? t("listen.playing") : undefined),
      source: { mode: "app", exe: app.exe, name: app.name },
      disabled: !perApp.supported,
      app,
    })),
  ];

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) chipRef.current?.focus();
  }, []);

  const openPicker = () => {
    const idx = rows.findIndex((r) => sourceEquals(r.source, chosen));
    setFocusIdx(Math.max(0, idx));
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open || !chipRef.current) return;
    const p = placeBox(
      anchorOf(chipRef.current),
      { width: POPOVER_WIDTH, height: popRef.current?.offsetHeight ?? 0 },
      { align: "start", prefer: "above" },
    );
    setPos({ top: p.top, left: p.left, maxHeight: p.maxHeight });
  }, [open, apps.length]);

  useEffect(() => {
    if (open) optionRefs.current[focusIdx]?.focus();
  }, [open, focusIdx]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || chipRef.current?.contains(t)) return;
      close(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, close]);

  const choose = async (row: Row) => {
    if (row.disabled) return;
    close();
    if (sourceEquals(row.source, chosen)) return;
    await switchForMeeting(row.source);
  };

  const onPopoverKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation(); // keys in the list never reach the window-level shortcuts
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };

  const onOptionKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const last = rows.length - 1;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setFocusIdx(idx === last ? 0 : idx + 1);
        break;
      case "ArrowUp":
        e.preventDefault();
        setFocusIdx(idx === 0 ? last : idx - 1);
        break;
      case "Home":
        e.preventDefault();
        setFocusIdx(0);
        break;
      case "End":
        e.preventDefault();
        setFocusIdx(last);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        void choose(rows[idx]);
        break;
    }
  };

  const quiet = !onMic && (status?.state === "no_audio" || status?.state === "closed");
  const label = chipLabel(status, saved, onMic);
  const description = chipDescription(status, saved, onMic);

  return (
    <>
      <Tooltip content={t("listen.chipHelp")}>
      <button
        ref={chipRef}
        type="button"
        onClick={() => (open ? close() : openPicker())}
        onKeyDown={(e) => {
          // Keys on the chip never reach the window-level shortcuts (Space runs Assist).
          if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            e.stopPropagation();
            if (!open) openPicker();
          }
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t("listen.chipLabel", { description })}
        className={`flex max-w-[8.5rem] shrink-0 cursor-pointer items-center gap-1 rounded-full px-1.5 py-0.5 text-meta font-medium transition-colors duration-150 ${
          open
            ? "bg-accent/50 text-foreground"
            : quiet
              ? "text-amber-400 hover:bg-accent/40"
              : "text-muted-foreground/60 hover:bg-accent/40 hover:text-foreground/70"
        }`}
      >
        {quiet ? (
          <AlertTriangle className="h-3 w-3 shrink-0 text-amber-500" aria-hidden="true" />
        ) : (
          <Volume2 className="h-3 w-3 shrink-0" aria-hidden="true" />
        )}
        <TruncatedText text={label} />
      </button>
      </Tooltip>

      {open &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label={t("listen.popoverLabel")}
            onKeyDown={onPopoverKeyDown}
            style={{ top: pos.top, left: pos.left, width: POPOVER_WIDTH, maxHeight: pos.maxHeight, overflowY: "auto" }}
            className="scope-pop-enter fixed z-50 rounded-xl border border-border/30 bg-popover p-1.5 shadow-2xl"
          >
            <p className="px-2 pb-1 pt-0.5 text-[0.6rem] font-medium uppercase tracking-widest text-muted-foreground/45">
              {t("listen.header")}
            </p>
            {onMic ? (
              <p role="note" className="px-2 py-1.5 text-meta leading-snug text-muted-foreground/70">
                {t("listen.micNote")}
              </p>
            ) : (
            <div
              role="radiogroup"
              aria-label={t("listen.popoverLabel")}
              style={{ maxHeight: MAX_LIST_HEIGHT }}
              className="flex flex-col overflow-y-auto"
            >
              {rows.map((row, idx) => {
                const checked = sourceEquals(row.source, chosen);
                return (
                  <div key={row.key}>
                    {idx === FIRST_APP_ROW && (
                      <p className="px-2 pb-0.5 pt-1.5 text-[0.6rem] font-medium uppercase tracking-widest text-muted-foreground/45">
                        {t("listen.appsHeading")}
                      </p>
                    )}
                    <button
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      aria-disabled={row.disabled || undefined}
                      tabIndex={idx === focusIdx ? 0 : -1}
                      onClick={() => void choose(row)}
                      onKeyDown={(e) => onOptionKeyDown(e, idx)}
                      className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs transition-colors duration-150 ${
                        row.disabled
                          ? "cursor-not-allowed text-muted-foreground/40"
                          : checked
                            ? "cursor-pointer bg-accent/60 text-foreground"
                            : "cursor-pointer text-muted-foreground/70 hover:bg-accent/50 hover:text-foreground"
                      }`}
                    >
                      {row.app && <AudioAppIcon icon={row.app.icon} />}
                      <span className="min-w-0 flex-1">
                        <TruncatedText text={row.label} className="block" />
                        {row.hint && <span className="block break-words text-meta text-muted-foreground/55">{row.hint}</span>}
                      </span>
                      {row.app?.playing && !row.disabled && (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500/80" aria-hidden="true" />
                      )}
                      {checked && (
                        <span className="text-meta text-muted-foreground/60" aria-hidden="true">
                          ✓
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}
              {loaded && apps.length === 0 && (
                <p className="px-2 py-1.5 text-meta text-muted-foreground/55">
                  {t("listen.noAppsShort")}
                </p>
              )}
            </div>
            )}
            {status?.state === "all" && statusNote(status) && (
              <p role="note" className="px-2 pt-1.5 text-meta leading-snug text-muted-foreground/70">
                {statusNote(status)}
              </p>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
