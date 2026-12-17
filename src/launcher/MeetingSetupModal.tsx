import { useState, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useConfigStore } from "../stores/configStore";
import { setRecordingEnabled } from "../lib/ipc";
import { useMeetingScenarios, useScenarioStore } from "../stores/scenarioStore";
import { MODE_COLORS } from "../lib/speakerColors";
import { readableOn, useIsLight } from "../lib/themeText";
import { defaultWorkspaceOf, useWorkspaceStore, workspaceById } from "../stores/workspaceStore";
import { workspaceDisplayName } from "../lib/displayNames";
import { borrowBlocker } from "../workspace/meetingScope";
import { pickScenario } from "../workspace/scenarioOrder";
import { VoiceprintMark } from "../voiceprint";
import { Combobox, Tooltip, useFocusTrap } from "../ui";
import { useT } from "../i18n";
import { KeyActionTip } from "./KeyActionTip";
import { RoomMicPicker } from "./RoomMicPicker";
import { defaultRoomMic } from "../lib/audioMode";

/** Past this many workspaces the picker is a searchable field, not a row of chips. */
export const MANY_WORKSPACES = 6;
import type { AudioMode, AIScenario } from "../lib/types";
import {
  Monitor,
  Mic,
  X,
  Play,
  ChevronDown,
  RotateCcw,
  CheckSquare,
  Square,
} from "lucide-react";

/** Where the meeting is filed, what it also uses, and (in person) the microphone that records the room. */
export interface MeetingSetupChoice {
  workspaceId: string;
  borrowed: string[];
  roomMic?: string;
}

interface MeetingSetupModalProps {
  open: boolean;
  onStart: (audioMode: AudioMode, scenario: AIScenario, choice: MeetingSetupChoice) => void;
  onCancel: () => void;
  /** The workspace to file it in first: the open one (the shortcut and the tray use the default). */
  workspaceId?: string;
}

export function MeetingSetupModal({ open, onStart, onCancel, workspaceId }: MeetingSetupModalProps) {
  const t = useT("launcher");
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  // Never start in an archived workspace: the default one is selected, and the dialog says so.
  const requested = workspaceById(workspaces, workspaceId);
  const startWorkspace = requested && !requested.archived ? requested.id : defaultWorkspaceOf(workspaces).id;
  const startTarget = workspaceById(workspaces, startWorkspace);
  const archivedNote = requested?.archived
    ? t("setup.archivedNote", { name: workspaceDisplayName(requested, t), target: startTarget ? workspaceDisplayName(startTarget, t) : t("setup.defaultWorkspace") })
    : null;
  const [homeId, setHomeId] = useState(startWorkspace);
  const [borrowed, setBorrowed] = useState<string[]>([]);
  // A scenario picked here beats the workspace's own; until then the workspace decides.
  const [scenarioPicked, setScenarioPicked] = useState(false);
  const selectable = workspaces.filter((w) => !w.archived);
  const home = workspaceById(workspaces, homeId);
  const rememberedSetup = useConfigStore((s) => s.rememberedMeetingSetup);
  const setRememberedMeetingSetup = useConfigStore((s) => s.setRememberedMeetingSetup);
  const recordingEnabled = useConfigStore((s) => s.recordingEnabled);
  // In person: the microphone that records the room, for this meeting only (default: `defaultRoomMic`).
  const [roomMic, setRoomMic] = useState<string>(() => roomMicDefault());
  const setRecordingEnabledStore = useConfigStore((s) => s.setRecordingEnabled);

  // Local state — initialise from remembered or defaults
  const [audioMode, setAudioMode] = useState<AudioMode>(
    rememberedSetup?.audioMode ?? "online"
  );
  const [pickedScenario, setScenario] = useState<AIScenario>(
    pickScenario({ workspaceDefault: home?.default_scenario, remembered: rememberedSetup?.scenario, startAs: useScenarioStore.getState().activeScenarioId })
  );
  const scenarios = useMeetingScenarios();
  const scenario = useScenarioStore((s) => s.resolveScenario(pickedScenario));
  const scenarioName = scenarios.find((s) => s.id === scenario)?.name ?? scenario;
  const [remember, setRemember] = useState(rememberedSetup !== null);
  const [showScenarioPicker, setShowScenarioPicker] = useState(false);
  // When remembered setup exists, start in compact view; user can expand
  const [isExpanded, setIsExpanded] = useState(rememberedSetup === null);

  const backdropRef = useRef<HTMLDivElement>(null);
  const initialRef = useRef<HTMLElement | null>(null);

  // A dialog: focus goes into it (onto the chosen setup, not the close button), Tab stays inside,
  // and on close focus goes back to what opened it.
  useLayoutEffect(() => {
    if (!open) return;
    initialRef.current =
      backdropRef.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"], button[aria-pressed="true"]') ??
      backdropRef.current?.querySelector<HTMLElement>("button:not([data-setup-cancel])") ??
      null;
  }, [open, isExpanded]);
  useFocusTrap(backdropRef, open, initialRef);

  // Reset state whenever the modal opens or remembered setup changes
  useEffect(() => {
    if (!open) return;
    const hasRemembered = rememberedSetup !== null;
    setAudioMode(rememberedSetup?.audioMode ?? "online");
    const all = useWorkspaceStore.getState().workspaces;
    const asked = workspaceById(all, workspaceId);
    const start = asked && !asked.archived ? asked : defaultWorkspaceOf(all);
    setHomeId(start.id);
    setBorrowed([]);
    setScenarioPicked(false);
    setScenario(pickScenario({ workspaceDefault: start.default_scenario, remembered: rememberedSetup?.scenario, startAs: useScenarioStore.getState().activeScenarioId }));
    setRemember(hasRemembered);
    setIsExpanded(!hasRemembered);
    setShowScenarioPicker(false);
    setRoomMic(roomMicDefault());
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [open, onCancel]);

  const handleBackdropClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === backdropRef.current) onCancel();
    },
    [onCancel]
  );

  const handleStart = useCallback(() => {
    if (remember) {
      setRememberedMeetingSetup({ audioMode, scenario });
    } else {
      // If unchecked, clear any existing remembered setup
      setRememberedMeetingSetup(null);
    }
    onStart(audioMode, scenario, { workspaceId: homeId, borrowed, ...(audioMode === "in_person" ? { roomMic } : {}) });
  }, [audioMode, scenario, remember, setRememberedMeetingSetup, onStart, homeId, borrowed, roomMic]);

  // Another home: its scenario applies unless one was picked here, and what can be borrowed changes.
  const changeHome = useCallback(
    (id: string) => {
      const all = useWorkspaceStore.getState().workspaces;
      const next = workspaceById(all, id);
      setHomeId(id);
      setBorrowed((cur) =>
        cur.filter((b) => {
          const other = workspaceById(all, b);
          return b !== id && !!other && !borrowBlocker(next, other);
        })
      );
      if (!scenarioPicked) setScenario(pickScenario({ workspaceDefault: next?.default_scenario, remembered: rememberedSetup?.scenario, startAs: useScenarioStore.getState().activeScenarioId }));
    },
    [scenarioPicked, rememberedSetup]
  );

  const handleForget = useCallback(() => {
    setRememberedMeetingSetup(null);
    setRemember(false);
    setIsExpanded(true);
  }, [setRememberedMeetingSetup]);

  const themeMode = useIsLight() ? "light" : "dark";

  if (!open) return null;

  const onlineColors = { ...MODE_COLORS.online, text: readableOn(MODE_COLORS.online.text, themeMode, 5.6) };
  const inPersonColors = { ...MODE_COLORS.in_person, text: readableOn(MODE_COLORS.in_person.text, themeMode, 5.6) };
  const activeMode = audioMode === "online" ? onlineColors : inPersonColors;
  const startTip = <KeyActionTip name={t("setup.title")} effect={t("help.start")} />;

  return (
    <div
      ref={backdropRef}
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/70"
      role="dialog"
      aria-modal="true"
      aria-label={t("setup.dialog")}
    >
      <div className="flex max-h-[calc(100vh-2rem)] w-[420px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-border/40 bg-popover shadow-2xl">

        {/* ── HEADER ── */}
        <div className="flex shrink-0 items-center justify-between border-b border-border/20 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-lg"
              style={{ background: activeMode.bg }}
            >
              {audioMode === "online"
                ? <Monitor className="h-4 w-4" style={{ color: activeMode.text }} />
                : <Mic className="h-4 w-4" style={{ color: activeMode.text }} />
              }
            </div>
            <div>
              <h2 className="text-sm font-semibold text-foreground">{t("setup.title")}</h2>
              <p className="text-[11px] text-muted-foreground/60 leading-tight">
                {home ? t("setup.goesTo", { name: workspaceDisplayName(home, t) }) : t("setup.configure")}
              </p>
            </div>
          </div>
          <Tooltip content={t("setup.cancel")}>
            <button
              onClick={onCancel}
              data-setup-cancel=""
              className="rounded-lg p-1.5 text-muted-foreground/50 transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
              aria-label={t("setup.cancel")}
            >
              <X className="h-4 w-4" />
            </button>
          </Tooltip>
        </div>

        {/* ── COMPACT VIEW (remembered, not expanded) ── */}
        {!isExpanded && rememberedSetup !== null ? (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {/* Saved preferences summary */}
            <div className="rounded-xl border border-border/30 bg-secondary/20 px-4 py-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-muted-foreground/70">
                  {t("setup.savedPreferences")}
                </span>
                <Tooltip content={t("setup.clearSaved")}>
                  <button
                    onClick={handleForget}
                    className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-muted-foreground/50 transition-colors hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    {t("setup.forget")}
                  </button>
                </Tooltip>
              </div>
              <div className="flex items-center gap-3">
                {/* Audio mode badge */}
                <span
                  className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium"
                  style={{ background: activeMode.bg, color: activeMode.text }}
                >
                  {audioMode === "online"
                    ? <Monitor className="h-3 w-3" />
                    : <Mic className="h-3 w-3" />
                  }
                  {audioMode === "online" ? t("setup.online") : t("setup.inPerson")}
                </span>
                {/* Workspace */}
                {home &&
                  (selectable.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setIsExpanded(true)}
                      aria-label={t("setup.workspaceChange", { name: workspaceDisplayName(home, t) })}
                      className="flex cursor-pointer items-center gap-1.5 rounded-full border border-border/40 px-2.5 py-1 text-xs font-medium text-foreground/80 outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60"
                    >
                      <VoiceprintMark id={home.id} hue={home.color} size={11} />
                      {workspaceDisplayName(home, t)}
                      <span className="text-muted-foreground">{t("setup.change")}</span>
                    </button>
                  ) : (
                    <span className="flex items-center gap-1.5 rounded-full border border-border/30 px-2.5 py-1 text-xs font-medium text-foreground/80">
                      <VoiceprintMark id={home.id} hue={home.color} size={11} />
                      {workspaceDisplayName(home, t)}
                    </span>
                  ))}
                {/* Scenario badge */}
                <span className="rounded-full border border-border/30 bg-accent/20 px-2.5 py-1 text-xs font-medium text-foreground/80">
                  {scenarioName}
                </span>
                {/* REC badge */}
                {recordingEnabled && (
                  <span className="flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive ring-1 ring-destructive/20">
                    <span className="h-1 w-1 rounded-full bg-destructive animate-pulse" />
                    {t("setup.rec")}
                  </span>
                )}
              </div>
            </div>

            {audioMode === "in_person" && <RoomMicPicker value={roomMic} onChange={setRoomMic} />}

            {/* Big start button */}
            <Tooltip content={startTip}>
              <button
                onClick={handleStart}
                className="group w-full flex items-center justify-center gap-2.5 rounded-xl bg-primary py-3.5 font-semibold text-white shadow-md shadow-primary/20 transition-all duration-150 hover:bg-primary/90 hover:shadow-lg hover:shadow-primary/30 hover:-translate-y-px active:translate-y-px active:scale-[0.98] cursor-pointer"
              >
                <Play className="h-4 w-4 ml-0.5" fill="white" />
                <span className="text-sm">{t("setup.title")}</span>
              </button>
            </Tooltip>

            {/* Change settings link */}
            <button
              onClick={() => setIsExpanded(true)}
              className="w-full text-center text-xs text-muted-foreground/60 hover:text-muted-foreground transition-colors cursor-pointer"
            >
              {t("setup.changeSettings")}
            </button>
          </div>
        ) : (
          /* ── FULL SELECTION VIEW ── */
          <>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {/* ── Workspace and what it also uses ── */}
            {selectable.length > 1 && (
              <div>
                <p id="setup-workspace-label" className="mb-2.5 text-xs font-semibold text-foreground/80">
                  {t("setup.workspace")}
                </p>
                {archivedNote && (
                  <p className="mb-2 text-xs text-muted-foreground" role="note">
                    {archivedNote}
                  </p>
                )}
                {selectable.length > MANY_WORKSPACES ? (
                  // Many workspaces: one searchable field, so the dialog does not grow with them.
                  <Combobox
                    label={t("setup.workspace")}
                    value={homeId}
                    onChange={changeHome}
                    options={selectable.map((w) => ({ value: w.id, label: workspaceDisplayName(w, t) }))}
                    emptyText={t("setup.noWorkspaceMatch")}
                  />
                ) : (
                <div role="radiogroup" aria-labelledby="setup-workspace-label" className="flex flex-wrap gap-1.5">
                  {selectable.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      role="radio"
                      aria-checked={w.id === homeId}
                      onClick={() => changeHome(w.id)}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 cursor-pointer ${
                        w.id === homeId ? "border-primary/50 bg-primary/10 text-foreground" : "border-border/40 text-muted-foreground hover:bg-accent hover:text-foreground"
                      }`}
                    >
                      <VoiceprintMark id={w.id} hue={w.color} size={12} />
                      {workspaceDisplayName(w, t)}
                    </button>
                  ))}
                </div>
                )}
                {selectable.length > 1 && (
                  <fieldset className="mt-3">
                    <legend className="mb-1.5 text-xs font-medium text-muted-foreground">{t("setup.alsoUse")}</legend>
                    {home?.keep_separate ? (
                      // One line, not one disabled row per workspace.
                      <p className="text-xs text-muted-foreground">{t("setup.keptSeparate", { name: workspaceDisplayName(home, t) })}</p>
                    ) : (
                    <div className="max-h-28 space-y-1 overflow-y-auto pr-1">
                      {selectable
                        .filter((w) => w.id !== homeId)
                        .map((w) => {
                          const blocked = borrowBlocker(home, w);
                          const on = borrowed.includes(w.id);
                          return (
                            <label key={w.id} className={`flex items-center gap-2 text-xs ${blocked ? "opacity-60" : "cursor-pointer"}`}>
                              <input
                                type="checkbox"
                                checked={on}
                                disabled={!!blocked}
                                onChange={() => setBorrowed((cur) => (on ? cur.filter((b) => b !== w.id) : [...cur, w.id]))}
                                className="h-3.5 w-3.5 accent-[hsl(var(--primary))]"
                              />
                              <span className="text-foreground/80">{workspaceDisplayName(w, t)}</span>
                              {blocked && <span className="text-meta text-muted-foreground">{blocked}</span>}
                            </label>
                          );
                        })}
                    </div>
                    )}
                  </fieldset>
                )}
              </div>
            )}

            {/* ── Scenario Picker ── */}
            <div>
              <p className="mb-2.5 text-xs font-semibold text-foreground/80">
                {t("setup.scenario")}
              </p>
              <div className="relative">
                <button
                  onClick={() => setShowScenarioPicker((v) => !v)}
                  className="flex w-full items-center justify-between rounded-xl border border-border/30 bg-secondary/10 px-3.5 py-2.5 text-sm font-medium text-foreground transition-all duration-150 hover:bg-secondary/20 hover:border-border/50 cursor-pointer"
                >
                  <span>{scenarioName}</span>
                  <ChevronDown
                    className={`h-4 w-4 text-muted-foreground/60 transition-transform duration-150 ${showScenarioPicker ? "rotate-180" : ""}`}
                  />
                </button>

                {showScenarioPicker && (
                  <div className="absolute left-0 right-0 top-full z-10 mt-1 max-h-[224px] overflow-y-auto rounded-xl border border-border/40 bg-card shadow-xl">
                    {scenarios.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => {
                          setScenario(s.id as AIScenario);
                          setScenarioPicked(true);
                          setShowScenarioPicker(false);
                        }}
                        className={`flex w-full flex-col items-start px-4 py-2.5 text-left transition-colors duration-100 cursor-pointer ${
                          scenario === s.id
                            ? "bg-primary/10 text-primary"
                            : "hover:bg-accent/50 text-foreground"
                        }`}
                      >
                        <span className="text-xs font-semibold">{s.name}</span>
                        <span className="text-[10px] text-muted-foreground/70 leading-tight mt-0.5">
                          {s.description}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* ── Audio Mode Cards ── */}
            <div>
              <p className="mb-2.5 text-xs font-semibold text-foreground/80">
                {t("setup.audioMode")}
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {/* Online card */}
                <button
                  onClick={() => setAudioMode("online")}
                  className={`relative flex flex-col items-start gap-2 rounded-xl border p-3.5 text-left transition-all duration-150 cursor-pointer ${
                    audioMode === "online"
                      ? "border-[#4a6cf7]/40 bg-[rgba(74,108,247,0.08)] shadow-sm"
                      : "border-border/30 bg-secondary/10 hover:border-border/50 hover:bg-secondary/20"
                  }`}
                  aria-pressed={audioMode === "online"}
                >
                  {audioMode === "online" && (
                    <div
                      className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full"
                      style={{ background: onlineColors.text }}
                    />
                  )}
                  <div
                    className="flex h-8 w-8 items-center justify-center rounded-lg"
                    style={{
                      background: audioMode === "online" ? onlineColors.bg : "hsl(var(--muted))",
                    }}
                  >
                    <Monitor
                      className="h-4 w-4"
                      style={{ color: audioMode === "online" ? onlineColors.text : "currentColor" }}
                    />
                  </div>
                  <div>
                    <div className={`text-xs font-semibold ${audioMode === "online" ? "" : "text-foreground/80"}`}
                      style={audioMode === "online" ? { color: onlineColors.text } : undefined}
                    >
                      {t("setup.online")}
                    </div>
                    <div className="text-[10px] text-muted-foreground/60 leading-tight mt-0.5">
                      {t("setup.onlineHint")}
                    </div>
                  </div>
                </button>

                {/* In-Person card */}
                <button
                  onClick={() => setAudioMode("in_person")}
                  className={`relative flex flex-col items-start gap-2 rounded-xl border p-3.5 text-left transition-all duration-150 cursor-pointer ${
                    audioMode === "in_person"
                      ? "border-[#a855f7]/40 bg-[rgba(168,85,247,0.08)] shadow-sm"
                      : "border-border/30 bg-secondary/10 hover:border-border/50 hover:bg-secondary/20"
                  }`}
                  aria-pressed={audioMode === "in_person"}
                >
                  {audioMode === "in_person" && (
                    <div
                      className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full"
                      style={{ background: inPersonColors.text }}
                    />
                  )}
                  <div
                    className="flex h-8 w-8 items-center justify-center rounded-lg"
                    style={{
                      background: audioMode === "in_person" ? inPersonColors.bg : "hsl(var(--muted))",
                    }}
                  >
                    <Mic
                      className="h-4 w-4"
                      style={{ color: audioMode === "in_person" ? inPersonColors.text : "currentColor" }}
                    />
                  </div>
                  <div>
                    <div
                      className={`text-xs font-semibold ${audioMode === "in_person" ? "" : "text-foreground/80"}`}
                      style={audioMode === "in_person" ? { color: inPersonColors.text } : undefined}
                    >
                      {t("setup.inPerson")}
                    </div>
                    <div className="text-[10px] text-muted-foreground/60 leading-tight mt-0.5">
                      {t("setup.inPersonHint")}
                    </div>
                  </div>
                </button>
              </div>
              {audioMode === "in_person" && (
                <div className="mt-3">
                  <RoomMicPicker value={roomMic} onChange={setRoomMic} />
                </div>
              )}
            </div>

            {/* ── Recording Toggle ── */}
            <div className={`flex items-center justify-between rounded-xl border p-3 transition-all duration-150 ${
              recordingEnabled
                ? "border-destructive/20 bg-destructive/[0.04]"
                : "border-border/30 bg-secondary/10"
            }`}>
              <div className="flex items-center gap-2.5">
                <div className={`h-1.5 w-1.5 rounded-full transition-all duration-300 ${
                  recordingEnabled
                    ? "bg-destructive shadow-[0_0_6px_rgba(239,68,68,0.5)]"
                    : "bg-muted-foreground/30"
                }`} />
                <div>
                  <p className="text-xs font-semibold text-foreground/80">{t("setup.recordAudio")}</p>
                  <p className="text-[10px] text-muted-foreground/60 leading-tight mt-0.5">
                    {t("setup.recordHint")}
                  </p>
                </div>
              </div>
              <label className="relative inline-flex cursor-pointer items-center">
                <input
                  type="checkbox"
                  aria-label={t("setup.recordAudioLabel")}
                  checked={recordingEnabled}
                  onChange={async (e) => {
                    const enabled = e.target.checked;
                    setRecordingEnabledStore(enabled);
                    try {
                      await setRecordingEnabled(enabled);
                    } catch (err) {
                      console.error("Failed to toggle recording:", err);
                    }
                  }}
                  className="peer sr-only"
                />
                <div className={`h-5 w-9 rounded-full transition-colors duration-200 after:absolute after:left-[2px] after:top-[2px] after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-sm after:transition-all after:duration-200 peer-checked:after:translate-x-full ${
                  recordingEnabled ? "bg-destructive" : "bg-muted-foreground/20"
                }`} />
              </label>
            </div>

            </div>
            <div className="shrink-0 space-y-2.5 border-t border-border/20 px-5 py-3">
            {/* ── Remember checkbox ── */}
            <button
              onClick={() => setRemember((v) => !v)}
              className="flex items-center gap-2.5 w-full cursor-pointer group"
              role="checkbox"
              aria-checked={remember}
            >
              {remember
                ? <CheckSquare className="h-4 w-4 text-primary shrink-0" />
                : <Square className="h-4 w-4 text-muted-foreground/50 shrink-0 group-hover:text-foreground transition-colors" />
              }
              <span className="text-xs text-muted-foreground/70 group-hover:text-foreground transition-colors">
                {t("setup.remember")}
              </span>
            </button>

            {/* ── Action buttons ── */}
            <div className="flex flex-col gap-2 pt-1">
              <Tooltip content={startTip}>
                <button
                  onClick={handleStart}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary py-3 font-semibold text-white shadow-md shadow-primary/20 transition-all duration-150 hover:bg-primary/90 hover:shadow-lg hover:shadow-primary/30 hover:-translate-y-px active:translate-y-px active:scale-[0.98] cursor-pointer"
                >
                  <Play className="h-4 w-4 ml-0.5" fill="white" />
                  <span className="text-sm">{t("setup.title")}</span>
                </button>
              </Tooltip>
            </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** The room microphone the dialog starts on: Them's microphone if Them is on one, else the "You" microphone. */
function roomMicDefault(): string {
  const saved = useConfigStore.getState().meetingAudioConfig;
  return saved ? defaultRoomMic(saved) : "default";
}
