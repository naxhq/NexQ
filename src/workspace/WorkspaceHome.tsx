import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { FilePlus2, X } from "lucide-react";
import { SlideOver, IconButton } from "../ui";
import { useTauriFileDrop, describeAdd } from "../context/FileUpload";
import { showToast } from "../stores/toastStore";
import { matchesHotkey } from "../lib/hotkeys";
import { useConfigStore } from "../stores/configStore";
import { useT } from "../i18n";
import { workspaceDisplayName } from "../lib/displayNames";
import { CONTEXT_CARD_REQUEST_MS, defaultWorkspaceOf, shouldShowGeneralNote, useWorkspaceStore, workspaceById } from "../stores/workspaceStore";
import { lazyNamed } from "../lib/lazyNamed";
import { dropOverlayFor, isMediaPath } from "../launcher/import/importForm";

const AllWorkspaces = lazyNamed(() => import("./AllWorkspaces"), "AllWorkspaces");
const StatsView = lazyNamed(() => import("../stats/StatsView"), "StatsView");
import { addFilesToWorkspace } from "./addMaterial";
import {
  LIBRARY_DEFAULT,
  LIBRARY_MAX,
  LIBRARY_MIN,
  NARROW_RAIL,
  RAIL_DEFAULT,
  RAIL_MAX,
  RAIL_MIN,
  shellModeFor,
  useElementWidth,
} from "./layout";
import { LibraryPanel } from "./LibraryPanel";
import { UnfiledMeetings } from "./UnfiledMeetings";
import { MeetingList } from "./MeetingList";
import { MiddlePane } from "./MiddlePane";
import { ResizeHandle } from "./ResizeHandle";
import { useWorkspaceActions } from "./WorkspaceActions";
import { WorkspaceRail } from "./WorkspaceRail";
import { OpenFocusLayer } from "./OpenFocusLayer";
import { WorkspaceSwitcher } from "./WorkspaceSwitcher";

/**
 * The launcher's home: the rail (workspaces, then the open one's meetings), the
 * middle (header and chat) and the Library. Three panels from 1100 px wide, the
 * Library as a sheet from 820, a rail of marks below that: measured on this
 * element, not on the window.
 *
 * A past meeting opens in the middle as the reader (`reader`): the rail and its meeting list stay, with
 * their scroll, search and filter, and the Library steps aside so the meeting gets the width. Going to
 * another workspace or view from the rail closes the reader.
 */
export function WorkspaceHome({
  starting,
  onStart,
  onOpenMeeting,
  reader = null,
  readingId = null,
  onCloseReader,
}: {
  starting: boolean;
  onStart: () => void;
  onOpenMeeting: (meetingId: string, atMs?: number | null) => void;
  /** The open meeting, shown in the middle in place of the chat. */
  reader?: ReactNode;
  /** The id of the meeting in `reader`. */
  readingId?: string | null;
  onCloseReader?: () => void;
}) {
  const t = useT("workspace");
  const box = useRef<HTMLDivElement | null>(null);
  const width = useElementWidth(box);
  const mode = shellModeFor(width);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const openId = useWorkspaceStore((s) => s.openId);
  const view = useWorkspaceStore((s) => s.view);
  const setView = useWorkspaceStore((s) => s.setView);
  const railWidth = useWorkspaceStore((s) => s.railWidth);
  const libraryWidth = useWorkspaceStore((s) => s.libraryWidth);
  const setRailWidth = useWorkspaceStore((s) => s.setRailWidth);
  const setLibraryWidth = useWorkspaceStore((s) => s.setLibraryWidth);
  const sheetOpen = useWorkspaceStore((s) => s.librarySheetOpen);
  const setSheetOpen = useWorkspaceStore((s) => s.setLibrarySheetOpen);
  const cardRequest = useWorkspaceStore((s) => s.contextCardRequest);
  const noteVisible = useWorkspaceStore(shouldShowGeneralNote);
  const dismissNote = useWorkspaceStore((s) => s.dismissNote);
  const openWorkspace = useWorkspaceStore((s) => s.openWorkspace);
  const actions = useWorkspaceActions();
  const [switcher, setSwitcher] = useState(false);
  const [meetingsSheet, setMeetingsSheet] = useState(false);
  const [meetingQuery, setMeetingQuery] = useState("");

  const open = workspaceById(workspaces, openId) ?? defaultWorkspaceOf(workspaces);
  const openName = workspaceDisplayName(open, t);

  // The strip over the chat asked for the context card: the sheet opens when the panel is not beside the chat.
  useEffect(() => {
    if (!cardRequest || mode === "wide" || Date.now() - cardRequest > CONTEXT_CARD_REQUEST_MS) return;
    setSheetOpen(true);
  }, [cardRequest, mode, setSheetOpen]);

  // Another workspace: a fresh search.
  useEffect(() => setMeetingQuery(""), [openId]);

  // Going somewhere else (another workspace, Stats, All workspaces) closes the reader, unless a meeting was
  // opened in the same step (a hit from All workspaces opens its workspace and the meeting together).
  const reading = !!reader;
  const place = `${openId}|${view}`;
  const last = useRef({ place, readingId });
  useEffect(() => {
    const prev = last.current;
    last.current = { place, readingId };
    if (prev.place !== place && readingId && readingId === prev.readingId) onCloseReader?.();
  }, [place, readingId, onCloseReader]);

  // Files dropped on the window go to the open workspace (Tauri's drop event: `File.path` is empty in WebView2).
  const { dragging, paths: dragPaths } = useTauriFileDrop(
    useCallback(
      (paths, allSkipped) => {
        // Audio and video belong to "Add a meeting from a recording" (MediaDropLayer), not here.
        const skipped = allSkipped.filter((p) => !isMediaPath(p));
        if (paths.length === 0 && skipped.length === 0) return;
        addFilesToWorkspace(paths, open.id).then((r) => {
          const said = describeAdd(r.added, r.failed.length, skipped.length, r.failed[0]);
          if (r.added > 0) showToast(t("shell.added", { count: r.added, name: openName }), "success");
          if (said) showToast(said, "warning");
        });
      },
      [open.id, openName, t],
    ),
    view === "home" && !reading,
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The keys are the ones in Settings > Hotkeys, read as the key is pressed.
      const keys = useConfigStore.getState().appShortcuts;
      if (matchesHotkey(e, keys.workspaceSwitcher)) setSwitcher((v) => !v);
      else if (matchesHotkey(e, keys.workspaceCreate)) actions.create();
      else if (matchesHotkey(e, keys.workspaceLibrary)) {
        // Wide: the Library is beside the chat. Reading a meeting: the Library is out of the way.
        if (mode === "wide" || reading) return;
        setSheetOpen(!useWorkspaceStore.getState().librarySheetOpen);
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions, mode, reading, setSheetOpen]);

  const narrow = mode === "narrow";
  const railPx = narrow ? NARROW_RAIL : railWidth;
  const openMeetingFromAll = (workspaceId: string, meetingId: string) => {
    openWorkspace(workspaceId);
    onOpenMeeting(meetingId);
  };

  return (
    <div ref={box} className="relative flex h-full min-h-0 flex-col" data-shell-mode={mode}>
      {noteVisible && (
        <div role="note" className="ui-body flex items-center justify-between gap-3 border-b border-border bg-accent/50 px-6 py-2 text-foreground">
          <span>{t("shell.note")}</span>
          <IconButton onClick={dismissNote} aria-label={t("shell.dismissNote")}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </IconButton>
        </div>
      )}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside id="region-rail" data-region tabIndex={-1} style={{ width: railPx }} className="shrink-0 overflow-hidden bg-card/40 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60" aria-label={t("shell.railRegion")}>
          <WorkspaceRail
            narrow={narrow}
            onNavigate={reading ? onCloseReader : undefined}
            onOpenMeeting={onOpenMeeting}
            onShowMeetings={() => setMeetingsSheet(true)}
            meetingQuery={meetingQuery}
            onMeetingQuery={setMeetingQuery}
          />
        </aside>
        {!narrow && (
          <ResizeHandle label={t("shell.resizeRail")} value={railWidth} min={RAIL_MIN} max={RAIL_MAX} fallback={RAIL_DEFAULT} grow={1} onChange={setRailWidth} />
        )}
        {narrow && <div className="w-px shrink-0 bg-border" aria-hidden="true" />}

        <main id="region-main" data-region tabIndex={-1} aria-label={t("shell.mainRegion")} className="min-h-0 min-w-0 flex-1 overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60">
          {reading ? (
            reader
          ) : view === "unfiled" ? (
            <UnfiledMeetings onOpenMeeting={onOpenMeeting} />
          ) : view === "stats" ? (
            <Suspense fallback={null}>
              <StatsView workspace={open} onOpenMeeting={(id) => onOpenMeeting(id)} />
            </Suspense>
          ) : view === "all" ? (
            <Suspense fallback={null}>
              <AllWorkspaces onOpenMeeting={openMeetingFromAll} />
            </Suspense>
          ) : (
            <MiddlePane
              workspace={open}
              starting={starting}
              onStart={onStart}
              onOpenMeeting={onOpenMeeting}
              showLibraryToggle={mode !== "wide"}
              onToggleLibrary={() => setSheetOpen(!sheetOpen)}
              onShowLibrary={() => mode !== "wide" && setSheetOpen(true)}
              onGoAll={() => setView("all")}
              switcherOpen={switcher}
              onSwitcherOpenChange={setSwitcher}
            />
          )}
        </main>

        {mode === "wide" && view === "home" && !reading && (
          <>
            <ResizeHandle label={t("shell.resizeLibrary")} value={libraryWidth} min={LIBRARY_MIN} max={LIBRARY_MAX} fallback={LIBRARY_DEFAULT} grow={-1} onChange={setLibraryWidth} />
            <aside id="region-library" data-region tabIndex={-1} style={{ width: libraryWidth }} className="shrink-0 bg-card/40 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60" aria-label={t("shell.libraryRegion")}>
              <LibraryPanel workspaceId={open.id} />
            </aside>
          </>
        )}
      </div>

      {mode !== "wide" && (
        <SlideOver open={sheetOpen && view === "home" && !reading} onClose={() => setSheetOpen(false)} title={t("shell.librarySheet", { name: openName })}>
          <div className="-mx-5 -my-3 h-[calc(100vh-7rem)]">
            <LibraryPanel workspaceId={open.id} inSheet />
          </div>
        </SlideOver>
      )}
      {narrow && (
        <SlideOver side="left" open={meetingsSheet} onClose={() => setMeetingsSheet(false)} title={t("shell.meetingsSheet", { name: openName })}>
          <div className="-mx-5 -my-3 flex h-[calc(100vh-7rem)] flex-col">
            <MeetingList
              workspace={open}
              query={meetingQuery}
              onQueryChange={setMeetingQuery}
              onOpenMeeting={(id) => {
                setMeetingsSheet(false);
                onOpenMeeting(id);
              }}
            />
          </div>
        </SlideOver>
      )}

      {/* The switcher key works while a meeting is open too (the middle pane, which also opens it, is not on screen then). */}
      {reading && <WorkspaceSwitcher open={switcher} onChoose={onCloseReader} onClose={() => setSwitcher(false)} />}

      <OpenFocusLayer />

      {dragging && dropOverlayFor(dragPaths) !== "meeting" && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-2 z-40 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary bg-background/85"
        >
          <FilePlus2 className="h-6 w-6 text-primary" aria-hidden="true" />
          <p className="ui-section text-foreground">{t("shell.dropTitle", { name: openName })}</p>
          <p className="ui-meta text-muted-foreground">{t("shell.dropHint")}</p>
        </div>
      )}
    </div>
  );
}
