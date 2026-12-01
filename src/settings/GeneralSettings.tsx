import { useCallback, useEffect } from "react";
import { useConfigStore } from "../stores/configStore";
import { FolderOpen, Sun, Moon, Monitor } from "lucide-react";
import type { ThemeMode } from "../lib/types";
import { Eye } from "lucide-react";
import { StealthSettings } from "./StealthSettings";
import { MeetingDetectionSettings } from "./MeetingDetectionSettings";
import { NetworkSettings } from "./NetworkSettings";
import { RetentionSettings } from "./RetentionSettings";
import { resetWindowPositions } from "../lib/windowReset";
import type { AutoExportFormat } from "../lib/types";

const EXPORT_FORMAT_LABELS: { id: AutoExportFormat; label: string }[] = [
  { id: "markdown", label: "Markdown" },
  { id: "srt", label: "SRT" },
  { id: "vtt", label: "WebVTT" },
  { id: "json", label: "JSON" },
];

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-all duration-200 ${
        checked ? "bg-primary shadow-[0_0_0_3px_hsl(var(--primary)/0.12)]" : "bg-muted"
      }`}
    >
      <span
        className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all duration-200 ${
          checked ? "translate-x-5 scale-[1.05]" : "translate-x-0"
        }`}
      />
    </button>
  );
}

export function GeneralSettings() {
  const theme = useConfigStore((s) => s.theme);
  const setTheme = useConfigStore((s) => s.setTheme);
  const autoSummary = useConfigStore((s) => s.autoSummary);
  const setAutoSummary = useConfigStore((s) => s.setAutoSummary);
  const aiTitles = useConfigStore((s) => s.aiTitles);
  const setAiTitles = useConfigStore((s) => s.setAiTitles);
  const autoExport = useConfigStore((s) => s.autoExport);
  const setAutoExport = useConfigStore((s) => s.setAutoExport);
  const startOnLogin = useConfigStore((s) => s.startOnLogin);
  const setStartOnLogin = useConfigStore((s) => s.setStartOnLogin);
  const dataDirectory = useConfigStore((s) => s.dataDirectory);
  const overlayOpacity = useConfigStore((s) => s.overlayOpacity);
  const setOverlayOpacity = useConfigStore((s) => s.setOverlayOpacity);

  const exportFolderNeedsRepick = useConfigStore((s) => s.exportFolderNeedsRepick);
  const pickExportFolder = useConfigStore((s) => s.pickExportFolder);

  // the folder is kept by the backend: ask it what it holds whenever this page opens
  useEffect(() => {
    void useConfigStore.getState().refreshExportFolder();
  }, []);

  const handlePickExportFolder = useCallback(() => pickExportFolder(), [pickExportFolder]);

  const toggleExportFormat = useCallback((format: AutoExportFormat) => {
    const current = useConfigStore.getState().autoExport.formats;
    const next = current.includes(format) ? current.filter((f) => f !== format) : [...current, format];
    useConfigStore.getState().setAutoExport({ formats: next });
  }, []);

  const handleChangeDataDir = useCallback(async () => {
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const selected = await open({ directory: true, title: "Select Data Directory" });
      if (selected && typeof selected === "string") {
        useConfigStore.getState().setDataDirectory(selected);
      }
    } catch (err) {
      console.error("Failed to open directory picker:", err);
    }
  }, []);

  const themeOptions: { value: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { value: "dark", label: "Dark", icon: <Moon className="h-3.5 w-3.5" /> },
    { value: "light", label: "Light", icon: <Sun className="h-3.5 w-3.5" /> },
    {
      value: "system",
      label: "System",
      icon: <Monitor className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Theme Toggle */}
      <div className="rounded-xl border border-border/30 bg-card/50 p-5">
        <div className="flex items-center justify-between">
          <div>
            <label className="text-sm font-medium text-foreground">Theme</label>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Choose your preferred appearance
            </p>
          </div>
          <div className="flex rounded-lg border border-border/50 bg-secondary/30 p-0.5">
            {themeOptions.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setTheme(opt.value)}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-150 cursor-pointer ${
                  theme === opt.value
                    ? "bg-primary text-primary-foreground shadow-sm shadow-primary/20"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary/50 active:scale-95"
                }`}
              >
                {opt.icon}
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Stealth mode */}
      <StealthSettings />

      {/* Meeting detection */}
      <MeetingDetectionSettings />

      {/* Network / proxy */}
      <NetworkSettings />

      {/* Toggle Options */}
      <div className="rounded-xl border border-border/30 bg-card/50 p-5 space-y-5">
        <h3 className="text-sm font-semibold text-primary/80">Behavior</h3>

        {/* Auto-Summary Toggle */}
        <div className="flex items-center justify-between">
          <div>
            <label className="text-sm font-medium text-foreground">
              Auto-Summary
            </label>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Generate meeting summary when meeting ends
            </p>
          </div>
          <button
            onClick={() => setAutoSummary(!autoSummary)}
            role="switch"
            aria-checked={autoSummary}
            aria-label="Toggle auto-summary"
            className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-all duration-200 ${
              autoSummary ? "bg-primary shadow-[0_0_0_3px_hsl(var(--primary)/0.12)]" : "bg-muted"
            }`}
          >
            <span
              className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all duration-200 ${
                autoSummary ? "translate-x-5 scale-[1.05]" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        <div className="h-px bg-border/20" />

        {/* AI titles */}
        <div className="flex items-center justify-between">
          <div>
            <label className="text-sm font-medium text-foreground">
              AI titles
            </label>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Name each meeting from what is said. A title you typed is never changed.
            </p>
          </div>
          <Switch checked={aiTitles} onChange={setAiTitles} label="Toggle AI titles" />
        </div>

        <div className="h-px bg-border/20" />

        {/* Start on Login Toggle */}
        <div className="flex items-center justify-between">
          <div>
            <label className="text-sm font-medium text-foreground">
              Start on Login
            </label>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Launch NexQ automatically when you log in
            </p>
          </div>
          <button
            onClick={() => setStartOnLogin(!startOnLogin)}
            role="switch"
            aria-checked={startOnLogin}
            aria-label="Toggle start on login"
            className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-all duration-200 ${
              startOnLogin ? "bg-primary shadow-[0_0_0_3px_hsl(var(--primary)/0.12)]" : "bg-muted"
            }`}
          >
            <span
              className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all duration-200 ${
                startOnLogin ? "translate-x-5 scale-[1.05]" : "translate-x-0"
              }`}
            />
          </button>
        </div>
      </div>

      {/* Auto-export */}
      <div className="rounded-xl border border-border/30 bg-card/50 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <label className="text-sm font-medium text-foreground">
              Save meetings to a folder
            </label>
            <p className="mt-0.5 text-xs text-muted-foreground">
              After each meeting, write it to a folder you choose
            </p>
          </div>
          <Switch
            checked={autoExport.enabled}
            onChange={(enabled) => setAutoExport({ enabled })}
            label="Toggle saving meetings to a folder"
          />
        </div>
        {autoExport.enabled && (
          <>
            <div className="flex items-center gap-2">
              <div className="flex-1 rounded-lg border border-border/50 bg-secondary/30 px-3.5 py-2.5">
                <p className="truncate text-xs text-muted-foreground">
                  {autoExport.folder || "No folder chosen yet"}
                </p>
              </div>
              <button
                onClick={handlePickExportFolder}
                className="flex shrink-0 items-center gap-1.5 rounded-lg border border-border/50 bg-secondary/30 px-3.5 py-2.5 text-xs font-medium text-muted-foreground transition-all duration-150 hover:bg-secondary hover:text-foreground cursor-pointer"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Choose
              </button>
            </div>
            <div>
              <p className="mb-2 text-xs text-muted-foreground">Formats</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Export formats">
                {EXPORT_FORMAT_LABELS.map(({ id, label }) => {
                  const on = autoExport.formats.includes(id);
                  return (
                    <button
                      key={id}
                      onClick={() => toggleExportFormat(id)}
                      aria-pressed={on}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-all duration-150 cursor-pointer ${
                        on
                          ? "border-primary/40 bg-primary/10 text-primary"
                          : "border-border/50 bg-secondary/30 text-muted-foreground hover:bg-secondary hover:text-foreground"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {(!autoExport.folder || autoExport.formats.length === 0) && (
                <p className="mt-2 text-xs text-warning/80">
                  {!autoExport.folder
                    ? exportFolderNeedsRepick
                      ? "Pick the folder again to keep saving copies."
                      : "Choose a folder to start saving."
                    : "Pick at least one format."}
                </p>
              )}
            </div>
          </>
        )}
      </div>

      {/* Moved notice */}
      <div className="rounded-xl border border-info/20 bg-info/5 px-5 py-3">
        <p className="text-xs text-info/80">
          Context Window, Question Detection, Auto-Answer, and AI instructions have moved to the <strong className="text-info">AI Actions</strong> tab.
        </p>
      </div>

      {/* Overlay Opacity */}
      <div className="rounded-xl border border-border/30 bg-card/50 p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Eye className="h-3.5 w-3.5 text-muted-foreground" />
            <div>
              <label className="text-sm font-medium text-foreground">Overlay Transparency</label>
              <p className="mt-0.5 text-xs text-muted-foreground">
                How much of the meeting window you can see through
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Lower values really show what is behind, panels included. Text keeps a thin outline of the window colour so it stays readable. The eye button in the meeting window steps through 100, 85, 65, 45 and 30%.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-muted-foreground w-10 text-right">
            {Math.round(overlayOpacity * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0.1}
          max={1}
          step={0.01}
          value={overlayOpacity}
          onChange={(e) => setOverlayOpacity(parseFloat(e.target.value))}
          className="w-full h-1.5 rounded-full appearance-none bg-secondary cursor-pointer accent-primary"
        />
        <div className="flex justify-between mt-1">
          <span className="text-[10px] text-muted-foreground/50">Transparent</span>
          <span className="text-[10px] text-muted-foreground/50">Solid</span>
        </div>
      </div>

      {/* Window positions */}
      <div className="rounded-xl border border-border/30 bg-card/50 p-5">
        <div className="mb-3">
          <label className="text-sm font-medium text-foreground">Window positions</label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            NexQ remembers where each window was for every monitor setup. If a window ended up out of reach, put both back on your main screen.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void resetWindowPositions("primary")}
          className="rounded-lg border border-border/50 bg-secondary/30 px-3.5 py-2.5 text-xs font-medium text-muted-foreground transition-all duration-150 hover:bg-secondary hover:text-foreground cursor-pointer"
        >
          Reset window positions
        </button>
      </div>

      {/* How long recordings and transcripts are kept (next to where they are stored) */}
      <RetentionSettings />

      {/* Data Directory */}
      <div className="rounded-xl border border-border/30 bg-card/50 p-5">
        <div className="mb-3">
          <label className="text-sm font-medium text-foreground">
            Data Directory
          </label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Where meeting data and recordings are stored
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex-1 rounded-lg border border-border/50 bg-secondary/30 px-3.5 py-2.5">
            <p className="truncate text-xs text-muted-foreground">
              {dataDirectory || "Default app data directory"}
            </p>
          </div>
          <button
            onClick={handleChangeDataDir}
            className="flex items-center gap-1.5 rounded-lg border border-border/50 bg-secondary/30 px-3.5 py-2.5 text-xs font-medium text-muted-foreground transition-all duration-150 hover:bg-secondary hover:text-foreground hover:-translate-y-px active:translate-y-px active:scale-[0.97] cursor-pointer"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Change
          </button>
        </div>
      </div>
    </div>
  );
}
