import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Check, ChevronDown, Cloud, Loader2, MicOff } from "lucide-react";
import { useT } from "../i18n";
import { load } from "@tauri-apps/plugin-store";
import {
  getVoiceNoteStatus,
  listWorkspaces,
  voiceNoteCancel,
  voiceNoteDismiss,
  voiceNoteHide,
  voiceNoteHold,
  voiceNoteOpenSettings,
  voiceNoteRetry,
  voiceNoteSave,
  voiceNoteSetWorkspace,
} from "../lib/ipc";
import { onVoiceNoteLevel, onVoiceNoteStatus, onWorkspacesChanged } from "../lib/events";
import { backendTextNow } from "../lib/backendMessage";
import { workspaceDisplayName } from "../lib/displayNames";
import { meetingEngine } from "../lib/voiceNoteEngine";
import { cn } from "../lib/utils";
import { TruncatedText } from "../ui/TruncatedText";
import { useDismiss } from "../ui/portal";
import { VoiceprintMark } from "../voiceprint/VoiceprintMark";
import type { MeetingAudioConfig, VoiceNoteEngine, VoiceNoteRetry, VoiceNoteStatus, WorkspaceSummary } from "../lib/types";

/** Bars of the level meter, newest on the right. */
const BARS = 7;

/** The window's size (src-tauri/src/voice_note/window.rs): it grows downward while the workspace list is open, and for an error. */
const WINDOW_WIDTH = 500;
const WINDOW_HEIGHT = 64;
/** The space around the card, above and below together. */
const CARD_PADDING = 8;
/**
 * What Settings > STT Providers fixes (a key, a server address, a model, another engine): the card
 * offers it for these. Not for a service that is down or busy, no network or credit, or the microphone.
 */
export const SETTINGS_CODES: ReadonlySet<string> = new Set([
  "voiceNote.noLocalModel",
  "voiceNote.noModelOnPc",
  "voiceNote.engineGone",
  "voiceNote.noWords",
  "import.needKey",
  "import.needOfflineProgram",
  "import.languageEnglishOnly",
  "import.languageOne",
  "import.languageMany",
  "import.cannotTakeFile",
  "import.modelStartFailed",
  "import.modelStopped",
  "import.programFailed",
  "import.whisperLoadFailed",
  "import.whisperTranscribeFailed",
  "import.serviceKeyRejected",
  "model.notDownloaded",
  "model.filesUnreadable",
  "stt.keyMissing",
  "stt.openaiRefusedKey",
  "stt.serverRefusedKey",
  "stt.serverNotWhisper",
  "stt.serverNoTranscription",
  "stt.serverBadReply",
  "stt.serverUnreachable",
  "stt.endpointHost",
  "stt.endpointScheme",
]);
/** A model that wouldn't load: the backend's sentence carries paths and library errors (they are logged). */
const BROKEN_MODEL_CODES = new Set(["import.modelStartFailed", "import.whisperLoadFailed"]);
/** The list: where it starts under the card, its width, a row's height, and how many rows show before it scrolls. */
const LIST_TOP = 66;
const LIST_WIDTH = 264;
const ROW_HEIGHT = 36;
const MAX_ROWS = 6.5;
/** Its padding and border, and room for its shadow under it. */
const LIST_CHROME = 10;
const SHADOW_ROOM = 14;

/**
 * Resizes the window, one request after another: a close right after an open must not be
 * overtaken by the open's grow (an invisible box would then swallow clicks under the card).
 */
let resizing: Promise<unknown> = Promise.resolve();
function resizeWindow(height: number): Promise<unknown> {
  resizing = resizing
    .catch(() => {})
    .then(() => import("@tauri-apps/api/window"))
    .then(({ getCurrentWindow, LogicalSize }) => getCurrentWindow().setSize(new LogicalSize(WINDOW_WIDTH, height)));
  return resizing;
}

/**
 * A move to another workspace still on its way to the backend: Save waits for it, so a pick
 * followed at once by Save saves to the picked workspace.
 */
let moving: Promise<unknown> | null = null;
function moveNote(workspaceId: string) {
  const move = voiceNoteSetWorkspace(workspaceId)
    .catch(() => {})
    .finally(() => {
      if (moving === move) moving = null;
    });
  moving = move;
}
function saveNote() {
  const save = () => void voiceNoteSave().catch(() => {});
  if (moving) void moving.then(save);
  else save();
}

/**
 * The engine and language a retry uses: what is saved now, read from the settings file (this
 * window doesn't load the settings store). `null` when it can't be read.
 */
async function retrySettings(): Promise<VoiceNoteRetry | null> {
  try {
    const store = await load("config.json", { autoSave: true, defaults: {} });
    const engine = await store.get<VoiceNoteRetry["engine"]>("voiceNoteEngine");
    const meeting = await store.get<MeetingAudioConfig>("meetingAudioConfig");
    const language = meeting?.you?.language || (await store.get<string>("sttLanguage")) || "auto";
    const sttProvider = await store.get<string>("sttProvider");
    const activeModels = await store.get<Record<string, string>>("activeModelPerEngine");
    return {
      engine: engine?.id ? { id: engine.id, model: engine.model ?? null } : null,
      meeting_engine: meetingEngine(meeting?.you, sttProvider, activeModels),
      language,
    };
  } catch (e) {
    console.warn("[voiceNote] could not read the settings for the retry", e);
    return null;
  }
}
function retryNote() {
  void retrySettings()
    .then(voiceNoteRetry)
    .catch(() => {});
}

/** Pure: the time a note has been recorded, as m:ss. */
export function elapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** How long the microphone has been open. Not announced: it changes every second. */
function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);
  return <span className="shrink-0 text-[11px] font-medium tabular-nums text-muted-foreground/70">{elapsed(now - since)}</span>;
}

/** The service the note's audio is sent to, quietly, next to what is happening. */
function SentTo({ engine }: { engine: VoiceNoteEngine }) {
  const t = useT("app");
  return (
    <span className="flex min-w-0 items-center gap-1 text-[11px] font-medium text-muted-foreground/80">
      <Cloud className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span className="sr-only">{t("voiceNote.sentTo", { name: engine.name })}</span>
      {/* Bare: no room for a tooltip in the card-sized window. */}
      <span className="min-w-0" aria-hidden="true">
        <TruncatedText bare text={engine.name} />
      </span>
    </span>
  );
}

/** The default workspace's id (GENERAL_ID in workspaceStore; this window doesn't load the store). */
const GENERAL_ID = "general";

/** Pure: the workspaces a note can go to, in the rail's order (pinned, General, the rest). */
export function noteWorkspaces(all: WorkspaceSummary[]): WorkspaceSummary[] {
  const live = all.filter((w) => !w.archived);
  const bySort = (a: WorkspaceSummary, b: WorkspaceSummary) => a.sort - b.sort || a.name.localeCompare(b.name);
  const pinned = live.filter((w) => w.pinned).sort(bySort);
  const general = live.filter((w) => w.id === GENERAL_ID && !w.pinned);
  const others = live.filter((w) => !w.pinned && w.id !== GENERAL_ID).sort(bySort);
  return [...pinned, ...general, ...others];
}

/**
 * The workspace a note goes to, as a chip that opens a list of the others. The window doesn't
 * take the focus, so the list works with the mouse first; once clicked, the arrows, Enter and
 * Escape work too. A choice goes to the backend, whose status then names the new workspace.
 */
function WorkspacePicker({ current, workspaces }: { current: { id: string; name: string }; workspaces: WorkspaceSummary[] }) {
  const t = useT("app");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [left, setLeft] = useState(8);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const list = useRef<HTMLUListElement | null>(null);
  /** Bumped by every open and close: a grow that lands after a close doesn't open the list. */
  const turn = useRef(0);
  /** The list follows the active row only when the keyboard moved it (the mouse is already there). */
  const follow = useRef(false);
  const listId = useId();
  const name = workspaceDisplayName(current, t);
  const hue = workspaces.find((w) => w.id === current.id)?.color ?? null;
  const rows = Math.min(workspaces.length, MAX_ROWS);
  const listHeight = Math.round(rows * ROW_HEIGHT + LIST_CHROME);

  const close = useCallback(() => {
    turn.current += 1;
    setOpen(false);
    void resizeWindow(WINDOW_HEIGHT).catch(() => {});
  }, []);

  const show = (at: "current" | "first" | "last" = "current") => {
    const mine = ++turn.current;
    const x = trigger.current?.getBoundingClientRect().left ?? 8;
    setLeft(Math.max(6, Math.min(x - 6, WINDOW_WIDTH - LIST_WIDTH - 6)));
    const index = workspaces.findIndex((w) => w.id === current.id);
    setActive(at === "first" ? 0 : at === "last" ? workspaces.length - 1 : Math.max(0, index));
    follow.current = true;
    // The window grows first: the list would be drawn cut off in the card-sized window.
    void resizeWindow(LIST_TOP + listHeight + SHADOW_ROOM)
      .catch(() => {})
      .then(() => {
        if (turn.current === mine) setOpen(true);
      });
  };

  const choose = (id: string) => {
    if (id !== current.id) moveNote(id);
    close();
  };

  useDismiss(open, [trigger, list], close);
  // Escape wherever the focus is, and a click into another app.
  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    const onEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      close();
      trigger.current?.focus();
    };
    window.addEventListener("keydown", onEscape);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("keydown", onEscape);
      window.removeEventListener("blur", close);
    };
  }, [open, close]);
  // Gone with the take (the card unmounts): the window back to the card's size.
  useEffect(
    () => () => {
      turn.current += 1;
      void resizeWindow(WINDOW_HEIGHT).catch(() => {});
    },
    [],
  );
  useEffect(() => {
    if (open && follow.current) document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, active, listId]);

  const onTriggerKey = (e: KeyboardEvent) => {
    if (open || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
    e.preventDefault();
    show(e.key === "ArrowDown" ? "current" : "last");
  };

  const onKey = (e: KeyboardEvent) => {
    const last = workspaces.length - 1;
    const moves: Record<string, () => number> = {
      ArrowDown: () => Math.min(active + 1, last),
      ArrowUp: () => Math.max(active - 1, 0),
      Home: () => 0,
      End: () => last,
    };
    if (moves[e.key]) {
      e.preventDefault();
      follow.current = true;
      setActive(moves[e.key]());
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (workspaces[active]) choose(workspaces[active].id);
    } else if (e.key === "Tab") {
      // Back on the chip, so Tab goes on to Cancel and Save (the list sits outside the card).
      close();
      trigger.current?.focus();
    }
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={`${t("voiceNote.chooseWorkspace")}: ${name}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? close() : show())}
        onKeyDown={onTriggerKey}
        className={cn(
          "group inline-flex min-w-0 max-w-[13rem] cursor-pointer items-center gap-1.5 rounded-full border py-[3px] pl-1.5 pr-1 text-[11px] font-semibold text-foreground/90 outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring/60",
          open ? "border-white/20 bg-white/[0.14]" : "border-white/10 bg-white/[0.06] hover:border-white/20 hover:bg-white/[0.12]",
        )}
      >
        <VoiceprintMark id={current.id} hue={hue} size={12} className="shrink-0" />
        {/* Bare: a tooltip has no room in the card-sized window and would land on the chip. */}
        <TruncatedText bare text={name} className="min-w-0" />
        <ChevronDown
          className={cn("h-3 w-3 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:text-foreground", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open &&
        createPortal(
          <ul
            ref={list}
            id={listId}
            role="listbox"
            tabIndex={-1}
            aria-label={t("voiceNote.chooseWorkspace")}
            aria-activedescendant={`${listId}-${active}`}
            onKeyDown={onKey}
            style={{ left, top: LIST_TOP, width: LIST_WIDTH, maxHeight: listHeight }}
            className="voice-note-list-in dark fixed z-10 overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-[hsl(228_22%_9%/0.97)] p-1 text-foreground shadow-[0_10px_30px_-8px_rgba(0,0,0,0.6)] outline-none backdrop-blur-xl"
          >
            {workspaces.map((w, i) => {
              const selected = w.id === current.id;
              return (
                <li
                  key={w.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => {
                    follow.current = false;
                    setActive(i);
                  }}
                  onClick={() => choose(w.id)}
                  style={{ height: ROW_HEIGHT }}
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-[13px] transition-colors duration-100",
                    i === active && "bg-white/[0.08]",
                    selected ? "font-semibold text-foreground" : "font-medium text-foreground/80",
                  )}
                >
                  <VoiceprintMark id={w.id} hue={w.color} size={16} className="shrink-0" />
                  <TruncatedText bare text={workspaceDisplayName(w, t)} className="min-w-0 flex-1" />
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />}
                </li>
              );
            })}
          </ul>,
          document.body,
        )}
    </>
  );
}

/** "Note for <chip>": the sentence of the UI language, with the picker where the name goes. */
function NoteFor({ current, workspaces }: { current: { id: string; name: string }; workspaces: WorkspaceSummary[] }) {
  const t = useT("app");
  const slot = "\u0000";
  const [before = "", after = ""] = t("voiceNote.noteFor", { workspace: slot }).split(slot);
  return (
    <span className="flex min-w-0 items-center gap-1 text-[11px] font-medium text-muted-foreground/80">
      {/* The status line reads the whole sentence; the words around the chip are only seen. */}
      {before.trim() && (
        <span className="shrink-0" aria-hidden="true">
          {before.trim()}
        </span>
      )}
      <WorkspacePicker current={current} workspaces={workspaces} />
      {after.trim() && (
        <span className="shrink-0" aria-hidden="true">
          {after.trim()}
        </span>
      )}
    </span>
  );
}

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
export function VoiceNote({ status, workspaces = [] }: { status: VoiceNoteStatus; workspaces?: WorkspaceSummary[] }) {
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
        return [t("voiceNote.failed"), BROKEN_MODEL_CODES.has(status.error.code) ? t("voiceNote.modelStartFailed") : backendTextNow(status.error)];
      default:
        return ["", ""];
    }
  })();

  // While listening, the workspace can still be changed: when there is another one to pick.
  const picking = status.phase === "listening" && workspaces.length > 1;

  // An error's card is as tall as its message: the window follows it, and goes back afterwards.
  const errorCard = useRef<HTMLDivElement | null>(null);
  const grown = useRef(false);
  // A passive effect: it runs after the picker's own shrink when both change at once.
  useEffect(() => {
    const card = errorCard.current;
    if (!card) {
      if (grown.current) void resizeWindow(WINDOW_HEIGHT).catch(() => {});
      grown.current = false;
      return;
    }
    grown.current = true;
    const fit = () => void resizeWindow(Math.max(WINDOW_HEIGHT, card.offsetHeight + CARD_PADDING)).catch(() => {});
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(card);
    return () => observer.disconnect();
  }, [status]);

  if (status.phase === "error") {
    // During a meeting a kept note can't be retried, and Settings would cover the meeting.
    const later = status.retry && status.meeting;
    return (
      <div
        ref={errorCard}
        onMouseEnter={() => void voiceNoteHold(true).catch(() => {})}
        onMouseLeave={() => void voiceNoteHold(false).catch(() => {})}
        className="dark island-pill-in relative max-w-full rounded-2xl border border-white/10 bg-[hsl(228_22%_9%/0.96)] py-3 pl-4 pr-3 text-foreground shadow-[0_10px_30px_-8px_rgba(0,0,0,0.6)] backdrop-blur-xl"
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <div role="status" aria-live="polite" className="min-w-0 flex-1 leading-snug">
            <p className="text-[13px] font-semibold">{title}</p>
            {/* The whole message: there is no room here to read a cut one on hover. */}
            <p className="mt-0.5 max-h-40 overflow-y-auto text-xs text-foreground/80 [overflow-wrap:anywhere]">{detail}</p>
            {status.retry && (
              <p className="mt-1 text-[11px] font-medium text-muted-foreground/80">{t(later ? "voiceNote.keptForLater" : "voiceNote.kept")}</p>
            )}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-end gap-1">
          {!later && SETTINGS_CODES.has(status.error.code) && (
            <button type="button" onClick={() => void voiceNoteOpenSettings().catch(() => {})} className={cn(ghost, "mr-auto")}>
              {t("voiceNote.openSettings")}
            </button>
          )}
          {status.retry ? (
            <>
              <button type="button" onClick={() => void voiceNoteCancel().catch(() => {})} className={cn(ghost, "hover:text-destructive")}>
                {t("voiceNote.discard")}
              </button>
              <button type="button" onClick={later ? () => void voiceNoteHide().catch(() => {}) : retryNote} className={solid}>
                {t(later ? "voiceNote.hide" : "voiceNote.retry")}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => void voiceNoteDismiss().catch(() => {})} className={ghost}>
              {t("voiceNote.close")}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="dark island-pill-in relative flex h-14 max-w-full items-center gap-3 overflow-hidden rounded-full border border-white/10 bg-[hsl(228_22%_9%/0.96)] pl-4 pr-2 text-foreground shadow-[0_10px_30px_-8px_rgba(0,0,0,0.6)] backdrop-blur-xl"
    >
      {status.phase === "listening" && <LevelBars />}
      {status.phase === "saving" && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden="true" />}
      {status.phase === "saved" && <Check className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />}
      {status.phase === "nothing" && <MicOff className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}

      <div className="min-w-0 flex-1 leading-tight">
        <div role="status" aria-live="polite">
          <div className="flex min-w-0 items-center gap-2">
            <TruncatedText as="p" text={title} className="shrink-0 text-[13px] font-semibold" />
            {"engine" in status && status.engine?.uploads && <SentTo engine={status.engine} />}
          </div>
          {picking ? (
            // The chip shows it; screen readers still hear where the note goes, and each change.
            <span className="sr-only">{detail}</span>
          ) : (
            <TruncatedText text={detail} className="block text-[11px] font-medium text-muted-foreground/80" />
          )}
        </div>
        {picking && "workspace" in status && <NoteFor current={status.workspace} workspaces={workspaces} />}
      </div>

      {status.phase === "listening" && <Elapsed since={status.started_at} />}

      {(status.phase === "listening" || status.phase === "saving") && (
        <div className="ml-1 flex shrink-0 items-center gap-1">
          <button type="button" onClick={() => void voiceNoteCancel().catch(() => {})} className={ghost}>
            {t("voiceNote.cancel")}
          </button>
          {status.phase === "listening" && (
            <button type="button" onClick={saveNote} className={solid}>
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
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const listening = status.phase === "listening";

  // The workspaces to pick from: read when a note starts, and again when one is made, renamed or
  // archived meanwhile.
  useEffect(() => {
    if (!listening) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    const read = () =>
      listWorkspaces()
        .then((all) => {
          if (!cancelled) setWorkspaces(noteWorkspaces(all));
        })
        .catch(() => {});
    void read();
    onWorkspacesChanged(() => void read())
      .then((fn) => (cancelled ? fn() : (stop = fn)))
      .catch(() => {});
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [listening]);

  useEffect(() => {
    document.documentElement.classList.add("dark");
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";

    // Dev only: `?view=voice-note&demo=listening|saving|saved|nothing|error|retry` previews the pill in a browser.
    const demo = new URLSearchParams(window.location.search).get("demo");
    if (window.location.port === "5173" && demo) {
      const workspace = { id: "demo", name: "Acme" };
      const sample = (id: string, name: string, color: string | null, extra: Partial<WorkspaceSummary> = {}) =>
        ({ id, name, color, icon: null, archived: false, pinned: false, is_default: false, sort: 0, ...extra }) as WorkspaceSummary;
      setWorkspaces([
        sample("general", "General", null, { is_default: true }),
        sample("demo", "Acme", "violet"),
        sample("globex", "Globex rollout", "teal"),
        sample("hiring", "Hiring 2027", "rose"),
      ]);
      const failed = (code: string, retry: boolean): VoiceNoteStatus => ({ phase: "error", error: { code, params: {}, message: "" }, retry, meeting: false });
      const engine = { name: "Deepgram", uploads: true };
      setStatus(
        demo === "error"
          ? failed("voiceNote.noMicrophone", false)
          : demo === "retry"
            ? failed("voiceNote.noLocalModel", true)
            : demo === "nothing"
              ? { phase: "nothing" }
              : ({ phase: demo, workspace, engine, started_at: Date.now() } as VoiceNoteStatus),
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
    <div className="h-screen w-screen overflow-hidden p-1">
      <VoiceNote status={status} workspaces={workspaces} />
    </div>
  );
}
