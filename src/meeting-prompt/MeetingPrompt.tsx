import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Play, X } from "lucide-react";
import {
  dismissMeetingPrompt,
  endDetectedMeetingNow,
  getDetectedMeeting,
  getMeetingIsland,
  keepMeetingGoing,
  meetingPromptAccepted,
  setMeetingPromptHitArea,
} from "../lib/ipc";
import {
  emitOpenDetectedMeeting,
  emitStartDetectedMeeting,
  emitUndoDetectedMeeting,
  onDetectedMeetingEnded,
  onMeetingDetected,
  onMeetingIsland,
  onMeetingIslandClosed,
} from "../lib/events";
import { MeetingPill, PILL_WINDOW_HEIGHT } from "./MeetingPill";
import { composeMeetingTitle } from "../lib/meetingTitle";
import { useMeetingScenarios, useScenarioStore } from "../stores/scenarioStore";
import { defaultWorkspaceOf, useWorkspaceStore } from "../stores/workspaceStore";
import { workspaceDisplayName } from "../lib/displayNames";
import { pickScenario } from "../workspace/scenarioOrder";
import { VoiceprintMark } from "../voiceprint";
import type { AIScenario, IslandPill, MeetingPromptInfo } from "../lib/types";
import { useT } from "../i18n";
import { Tooltip } from "../ui";
import { KeyActionTip } from "../launcher/KeyActionTip";
import { TruncatedText } from "../ui/TruncatedText";

/** Window height with the card alone, and with the meeting-type menu open below it. */
export const PROMPT_HEIGHT = 104;
export const PROMPT_HEIGHT_WITH_MENU = 390;

type MenuKind = "scenario" | "workspace";

/**
 * The meeting-detection prompt: a small always-on-top card at the top of the
 * screen when Zoom, Teams, Meet… start a call. Start opens a NexQ meeting
 * named after the call; it goes away on its own after a while.
 */
export function MeetingPrompt({
  info,
  onStart,
  onDismiss,
  onMenuToggle,
}: {
  info: MeetingPromptInfo;
  /** `workspaceId` only when one was picked here; otherwise the meeting goes to the default workspace. */
  onStart: (title: string, scenario: AIScenario, workspaceId?: string) => void;
  onDismiss: () => void;
  /** The meeting-type menu opened or closed (the window makes room for it). */
  onMenuToggle?: (open: boolean) => void;
}) {
  const t = useT("launcher");
  const { meeting } = info;
  const [title, setTitle] = useState(meeting.title ?? "");
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const defaultWorkspace = defaultWorkspaceOf(workspaces);
  const [pickedWorkspace, setPickedWorkspace] = useState<string | null>(null);
  const [scenarioChosen, setScenarioChosen] = useState<AIScenario | null>(null);
  const workspace = workspaces.find((w) => w.id === pickedWorkspace) ?? defaultWorkspace;
  // What was picked here beats the workspace's scenario, which beats "Start as".
  const pickedScenario = pickScenario({ explicit: scenarioChosen, workspaceDefault: workspace.default_scenario, startAs: info.default_scenario });
  const choices = workspaces.filter((w) => !w.archived);
  const scenarios = useMeetingScenarios();
  const scenario = useScenarioStore((s) => s.resolveScenario(pickedScenario));
  const [hovered, setHovered] = useState(false);
  const [menu, setMenu] = useState<MenuKind | null>(null);
  const menuOpen = menu !== null;
  const [focusIdx, setFocusIdx] = useState(0);
  const chevronRef = useRef<HTMLButtonElement>(null);
  const workspaceRef = useRef<HTMLButtonElement>(null);
  const options: Array<{ id: string; name: string; description: string }> =
    menu === "workspace"
      ? choices.map((w) => ({ id: w.id, name: workspaceDisplayName(w, t), description: w.description }))
      : scenarios.map((sc) => ({ id: sc.id, name: sc.name, description: sc.description }));
  const selectedId = menu === "workspace" ? workspace.id : scenario;
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const scenarioName = scenarios.find((s) => s.id === scenario)?.name ?? t("prompt.meeting");

  const start = useCallback(() => {
    const name = composeMeetingTitle(title.trim() || meeting.app_name);
    if (pickedWorkspace) onStart(name, scenario, pickedWorkspace);
    else onStart(name, scenario);
  }, [meeting.app_name, onStart, pickedWorkspace, scenario, title]);

  const openMenu = useCallback((kind: MenuKind) => {
    const list = kind === "workspace" ? choices.map((w) => w.id) : scenarios.map((sc) => sc.id as string);
    const idx = Math.max(0, list.indexOf(kind === "workspace" ? workspace.id : scenario));
    setFocusIdx(idx);
    setMenu(kind);
    onMenuToggle?.(true);
  }, [choices, onMenuToggle, scenario, scenarios, workspace.id]);

  const closeMenu = useCallback(() => {
    const kind = menu;
    setMenu(null);
    onMenuToggle?.(false);
    (kind === "workspace" ? workspaceRef : chevronRef).current?.focus();
  }, [menu, onMenuToggle]);

  const choose = useCallback((id: string) => {
    if (menu === "workspace") {
      setPickedWorkspace(id);
    } else {
      setScenarioChosen(id as AIScenario);
    }
    closeMenu();
  }, [closeMenu, menu]);

  // The open menu takes focus on its current option.
  useEffect(() => {
    if (menuOpen) optionRefs.current[focusIdx]?.focus();
  }, [focusIdx, menuOpen]);

  // Unanswered: goes away after auto_dismiss_secs (paused while hovered or the menu is open).
  const total = info.auto_dismiss_secs * 1000;
  const paused = hovered || menuOpen;
  const [left, setLeft] = useState(total);
  useEffect(() => {
    if (total <= 0 || paused) return;
    const step = 100;
    const id = window.setInterval(() => setLeft((l) => Math.max(0, l - step)), step);
    return () => window.clearInterval(id);
  }, [paused, total]);
  useEffect(() => {
    if (total > 0 && left === 0) onDismiss();
  }, [left, onDismiss, total]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (menuOpen) {
        const count = options.length;
        if (e.key === "Escape") closeMenu();
        else if (e.key === "ArrowDown") setFocusIdx((i) => (i + 1) % count);
        else if (e.key === "ArrowUp") setFocusIdx((i) => (i - 1 + count) % count);
        else if (e.key === "Home") setFocusIdx(0);
        else if (e.key === "End") setFocusIdx(count - 1);
        else if (e.key === "Enter" || e.key === " ") choose(options[focusIdx].id);
        else return;
        e.preventDefault();
        return;
      }
      if (e.key === "Escape") onDismiss();
      else if (e.key === "Enter" && e.target !== chevronRef.current) start();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choose, closeMenu, focusIdx, menuOpen, onDismiss, options, start]);

  return (
    <div
      className="h-screen w-screen p-2"
      // A click beside the open menu closes it.
      onMouseDown={(e) => {
        if (menuOpen && e.target === e.currentTarget) closeMenu();
      }}
    >
      <div
        className="relative"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <div
          role="dialog"
          aria-label={t("prompt.detected", { app: meeting.app_name })}
          className="dark meeting-prompt-enter relative w-full overflow-hidden rounded-[18px] border border-white/10 bg-[hsl(228_22%_9%/0.96)] text-foreground shadow-[0_10px_30px_-8px_rgba(0,0,0,0.6)] backdrop-blur-xl"
        >
          <Tooltip content={t("prompt.dismiss")}>
            <button
              type="button"
              onClick={onDismiss}
              aria-label={t("prompt.dismiss")}
              className="absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground/60 transition-colors hover:bg-white/10 hover:text-foreground cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </Tooltip>

          <div className="flex items-center gap-3 py-3 pl-8 pr-3">
            <img src="/nexq-icon.png" alt="" className="h-9 w-9 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11px] font-medium text-muted-foreground">
                <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60 motion-reduce:hidden" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
                </span>
                <TruncatedText text={`${t("prompt.detected", { app: meeting.app_name })}${t("prompt.scenarioSuffix", { name: scenarioName })}`} className="min-w-0">
                  {t("prompt.detected", { app: meeting.app_name })}
                  <span className="text-muted-foreground/50">{t("prompt.scenarioSuffix", { name: scenarioName })}</span>
                </TruncatedText>
              </p>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("prompt.namePlaceholder", { app: meeting.app_name })}
                aria-label={t("prompt.nameLabel")}
                maxLength={120}
                className="mt-0.5 w-full truncate bg-transparent text-sm font-semibold text-foreground placeholder:font-medium placeholder:text-muted-foreground/50 focus:outline-none"
              />
            </div>

            {/* Split button: Start, and the meeting type behind the chevron */}
            <div className="flex shrink-0 items-stretch overflow-hidden rounded-xl bg-primary text-primary-foreground shadow-sm shadow-primary/30">
              <Tooltip content={<KeyActionTip name={t("prompt.start")} shortcut="Enter" effect={t("help.promptStart")} />}>
                <button
                  type="button"
                  onClick={start}
                  className="flex items-center gap-1.5 py-2 pl-3.5 pr-3 text-xs font-semibold transition-all duration-150 hover:brightness-110 active:scale-[0.97] cursor-pointer"
                >
                  <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                  {t("prompt.start")}
                </button>
              </Tooltip>
              <button
                ref={chevronRef}
                type="button"
                onClick={() => (menu === "scenario" ? closeMenu() : openMenu("scenario"))}
                aria-haspopup="listbox"
                aria-expanded={menu === "scenario"}
                aria-label={t("prompt.meetingTypeIs", { name: scenarioName })}
                className={`flex w-7 items-center justify-center border-l border-primary-foreground/20 transition-colors cursor-pointer ${
                  menu === "scenario" ? "bg-black/15" : "hover:bg-black/10"
                }`}
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${menu === "scenario" ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          <div className="-mt-1.5 flex items-center gap-2 pb-2.5 pl-8 pr-3">
            {choices.length > 1 && (
              <button
                ref={workspaceRef}
                type="button"
                onClick={() => (menu === "workspace" ? closeMenu() : openMenu("workspace"))}
                aria-haspopup="listbox"
                aria-expanded={menu === "workspace"}
                aria-label={t("prompt.workspaceIs", { name: workspaceDisplayName(workspace, t) })}
                className="flex max-w-[9rem] shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground outline-none transition-colors hover:bg-white/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                <VoiceprintMark id={workspace.id} hue={workspace.color} size={11} />
                <TruncatedText text={workspaceDisplayName(workspace, t)} />
                <ChevronDown className="h-3 w-3 shrink-0" aria-hidden="true" />
              </button>
            )}
            <TruncatedText as="p" text={t("prompt.notice")} className="text-[10px] text-muted-foreground/45" />
          </div>

          {total > 0 && (
            <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/5" aria-hidden="true">
              <div className="h-full bg-primary/50 transition-[width] duration-100 ease-linear" style={{ width: `${(left / total) * 100}%` }} />
            </div>
          )}
        </div>

        {menuOpen && (
          <div
            role="listbox"
            aria-label={menu === "workspace" ? t("prompt.workspace") : t("prompt.meetingType")}
            className="dark scope-pop-enter absolute right-0 top-full z-10 mt-1.5 max-h-[288px] w-64 overflow-y-auto rounded-2xl border border-white/10 bg-[hsl(228_22%_9%/0.97)] p-1.5 shadow-[0_14px_36px_-10px_rgba(0,0,0,0.7)] backdrop-blur-xl"
          >
            <p className="px-2.5 pb-1 pt-1 text-[11px] font-medium text-muted-foreground/60">
              {menu === "workspace" ? t("prompt.fileIn") : t("prompt.startAs")}
            </p>
            {options.map((s, idx) => {
              const selected = s.id === selectedId;
              return (
                <button
                  key={s.id}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  tabIndex={idx === focusIdx ? 0 : -1}
                  onMouseEnter={() => setFocusIdx(idx)}
                  onClick={() => choose(s.id)}
                  className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left outline-none transition-colors duration-100 cursor-pointer ${
                    idx === focusIdx ? "bg-white/[0.07]" : ""
                  }`}
                >
                  <span className="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                    {selected && <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />}
                  </span>
                  <span className="min-w-0">
                    <span className={`block text-xs ${selected ? "font-semibold text-foreground" : "font-medium text-foreground/85"}`}>
                      {s.name}
                    </span>
                    <TruncatedText text={s.description} className="block text-[10px] text-muted-foreground/55" />
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/** What the `meeting-prompt` window shows now. */
type View =
  | { kind: "offer"; info: MeetingPromptInfo }
  /** Start was pressed: the meeting is starting. */
  | { kind: "starting"; appName: string }
  | { kind: "pill"; pill: IslandPill };

/** Start was pressed but no meeting reported back: the window gives up after this long. */
export const STARTING_TIMEOUT_MS = 12_000;
/** The pill is smaller than the card: the window shrinks once the card has turned into it. */
const MORPH_MS = 450;

/** Root of the `meeting-prompt` window: the offer card, and the pill it turns into. */
export function MeetingPromptWindow() {
  const [view, setView] = useState<View | null>(null);
  // Remount the card (fresh title, timer) for every new call.
  const [generation, setGeneration] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.add("dark");
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";

    // Dev only: `?view=meeting-prompt&demo` previews the card in a browser, `&demo=started|ending` the pill.
    if (window.location.port === "5173" && new URLSearchParams(window.location.search).has("demo")) {
      const demo = new URLSearchParams(window.location.search).get("demo");
      const meeting = { app: "zoom", app_name: "Zoom", title: "Weekly design sync" };
      if (demo === "started" || demo === "ending") {
        setView({ kind: "pill", pill: { phase: demo, meeting_id: "demo", ...meeting, ends_in_ms: demo === "ending" ? 30_000 : null } });
      } else {
        setView({ kind: "offer", info: { meeting, auto_dismiss_secs: 60, default_scenario: "team_meeting" } });
      }
      return;
    }
    // This window stays open between calls: the scenarios and the workspaces can change meanwhile.
    const readScenarios = async () => {
      void useWorkspaceStore.getState().load();
      await useScenarioStore.getState().loadScenarioConfig();
    };
    // Opened for a pill ("Meeting started", "Call ended") or for the offer.
    getMeetingIsland()
      .then(async (pill) => {
        if (pill) {
          setView({ kind: "pill", pill });
          return;
        }
        const current = await getDetectedMeeting();
        if (!current) return;
        await readScenarios();
        setView({ kind: "offer", info: current });
      })
      .catch(() => {});
    const unlisteners: Array<() => void> = [];
    onMeetingDetected(async (next) => {
      await readScenarios();
      setView({ kind: "offer", info: next });
      setGeneration((g) => g + 1);
    }).then((fn) => unlisteners.push(fn));
    // The call is over: the offer goes, a pill about a meeting does not.
    onDetectedMeetingEnded(() => setView((v) => (v?.kind === "offer" ? null : v))).then((fn) => unlisteners.push(fn));
    onMeetingIsland((pill) => {
      setView({ kind: "pill", pill });
      setGeneration((g) => g + 1);
    }).then((fn) => unlisteners.push(fn));
    onMeetingIslandClosed(() => setView(null)).then((fn) => unlisteners.push(fn));
    return () => unlisteners.forEach((fn) => fn());
  }, []);

  const resizeTo = useCallback((height: number) => {
    import("@tauri-apps/api/window")
      .then(async ({ getCurrentWindow, LogicalSize }) => {
        await getCurrentWindow().setSize(new LogicalSize(window.innerWidth, height));
      })
      .catch(() => {});
  }, []);

  // The window is just the card's size; it grows downward while the menu is open.
  const resize = useCallback(
    (open: boolean) => {
      setMenuOpen(open);
      resizeTo(open ? PROMPT_HEIGHT_WITH_MENU : PROMPT_HEIGHT);
    },
    [resizeTo],
  );

  // The pill is shorter than the card: the window follows once the card has turned into it
  // (sooner, and the growing pill would be cut off).
  const isPill = view?.kind === "pill" || view?.kind === "starting";
  useEffect(() => {
    if (view?.kind !== "offer") setMenuOpen(false);
  }, [view?.kind]);
  useEffect(() => {
    if (!isPill) return;
    const id = window.setTimeout(() => resizeTo(PILL_WINDOW_HEIGHT), MORPH_MS);
    return () => window.clearTimeout(id);
  }, [isPill, resizeTo]);

  // Keep transparent gutters around the card and centered pill click-through.
  useEffect(() => {
    if (!view) return;
    const HIT_SLACK = 4;
    let raf = 0;
    let lastKey = "";
    const report = () => {
      if (menuOpen) {
        const area = { x: 0, y: 0, width: Math.max(window.innerWidth || 0, 480), height: PROMPT_HEIGHT_WITH_MENU };
        const key = `${area.x},${area.y},${area.width},${area.height}`;
        if (key === lastKey) return;
        lastKey = key;
        setMeetingPromptHitArea(area).catch(() => {});
        return;
      }
      const surface = rootRef.current?.querySelector('[role="dialog"], [role="status"]') as HTMLElement | null;
      const rect = surface?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const area = {
        x: Math.max(0, Math.floor(rect.left - HIT_SLACK)),
        y: Math.max(0, Math.floor(rect.top - HIT_SLACK)),
        width: Math.ceil(rect.width + HIT_SLACK * 2),
        height: Math.ceil(rect.height + HIT_SLACK * 2),
      };
      const key = `${area.x},${area.y},${area.width},${area.height}`;
      if (key === lastKey) return;
      lastKey = key;
      setMeetingPromptHitArea(area).catch(() => {});
    };
    const schedule = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        raf = 0;
        report();
      });
    };
    report();
    const surface = rootRef.current?.querySelector('[role="dialog"], [role="status"]') as HTMLElement | null;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    if (surface) ro?.observe(surface);
    const settleId = window.setTimeout(report, MORPH_MS + 60);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(settleId);
      ro?.disconnect();
    };
  }, [view, menuOpen]);

  const dismiss = useCallback(() => {
    setView(null);
    dismissMeetingPrompt().catch(() => {});
  }, []);

  const start = useCallback((title: string, scenario: AIScenario, workspaceId?: string) => {
    const info = view?.kind === "offer" ? view.info : null;
    // The backend keeps the window for the pill, then the launcher starts the meeting
    // and says when it runs (`meeting_island`).
    meetingPromptAccepted()
      .catch(() => {})
      .then(() =>
        emitStartDetectedMeeting({
          title,
          scenario,
          ...(workspaceId ? { workspace_id: workspaceId } : {}),
          ...(info ? { detected: info.meeting } : {}),
        }),
      )
      .catch(() => {});
    setView({ kind: "starting", appName: info?.meeting.app_name ?? "" });
  }, [view]);

  // A start that never reports back (the meeting could not start) must not leave the window up.
  useEffect(() => {
    if (view?.kind !== "starting") return;
    const id = window.setTimeout(dismiss, STARTING_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [dismiss, view?.kind]);

  if (!view) return null;
  if (view.kind === "offer") {
    return (
      <div ref={rootRef} className="contents">
        <MeetingPrompt key={generation} info={view.info} onStart={start} onDismiss={dismiss} onMenuToggle={resize} />
      </div>
    );
  }
  const pill = view.kind === "pill" ? view.pill : null;
  return (
    <div ref={rootRef} className="contents">
      <div className="flex h-screen w-screen items-start justify-center p-2">
        <MeetingPill
          key={`${view.kind}-${generation}`}
          phase={pill ? pill.phase : "starting"}
          appName={pill ? pill.app_name : view.kind === "starting" ? view.appName : ""}
          endsInMs={pill?.ends_in_ms ?? undefined}
          onUndo={() => {
            if (pill) emitUndoDetectedMeeting({ meetingId: pill.meeting_id }).catch(() => {});
            dismiss();
          }}
          onOpen={() => {
            emitOpenDetectedMeeting().catch(() => {});
            dismiss();
          }}
          onKeepGoing={() => {
            setView(null);
            keepMeetingGoing().catch(() => {});
          }}
          onEndNow={() => {
            setView(null);
            endDetectedMeetingNow().catch(() => {});
          }}
          onDone={dismiss}
        />
      </div>
    </div>
  );
}
