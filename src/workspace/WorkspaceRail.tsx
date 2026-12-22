import { useMemo, useState, type ReactElement } from "react";
import { useRovingRows } from "./roving";
import { Archive, BarChart3, Inbox, LayoutList, MoreHorizontal, Pin, Plus, MessagesSquare } from "lucide-react";
import { Menu, Tooltip, IconButton } from "../ui";
import { VoiceprintMark } from "../voiceprint";
import { useT } from "../i18n";
import { workspaceDisplayName } from "../lib/displayNames";
import { cn } from "../lib/utils";
import { railOrder, useWorkspaceStore, type WorkspaceView } from "../stores/workspaceStore";
import type { WorkspaceSummary } from "../lib/types";
import { useWorkspaceActions } from "./WorkspaceActions";
import { MeetingList } from "./MeetingList";
import { useUnfiledCount } from "./unfiled";
import { TruncatedText } from "../ui/TruncatedText";

/** A few bars, drawn small: says "numbers" at a glance. Decorative; the name next to it is the label. */
function MiniBars({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 12" className={cn("h-3 w-5 shrink-0", className)} aria-hidden="true">
      {[4, 8, 5, 11, 7].map((h, i) => (
        <rect key={i} x={i * 4 + 0.5} y={12 - h} width="3" height={h} rx="1" fill="currentColor" />
      ))}
    </svg>
  );
}

/**
 * One tip around a whole rail row (so keyboard focus gets it too). The row's label is a bare `TruncatedText`
 * that reports whether it is cut: then the tip starts with the full label and adds the help under it, so
 * only one bubble ever shows.
 */
function CutTip({ text, help, children }: { text: string; help: string; children: (onCutChange: (cut: boolean) => void) => ReactElement }) {
  const [cut, setCut] = useState(false);
  return (
    <Tooltip
      content={
        cut ? (
          <>
            <span className="block">{text}</span>
            <span className="mt-1 block text-muted-foreground">{help}</span>
          </>
        ) : (
          help
        )
      }
    >
      {children(setCut)}
    </Tooltip>
  );
}

function WorkspaceRow({ workspace, active, onOpen }: { workspace: WorkspaceSummary; active: boolean; onOpen: () => void }) {
  const t = useT("workspace");
  const actions = useWorkspaceActions();
  return (
    <li data-rove-row className={cn("group relative", workspace.archived && "opacity-70")}>
      <button
        type="button"
        onClick={onOpen}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg py-1.5 pl-2.5 pr-9 text-left outline-none transition-colors ui-focus ui-r-lg",
          active ? "bg-accent text-foreground" : "text-foreground/80 hover:bg-accent/60 hover:text-foreground",
        )}
      >
        <VoiceprintMark id={workspace.id} hue={workspace.color} size={18} />
        <TruncatedText text={workspaceDisplayName(workspace, t)} className={cn("ui-body min-w-0 flex-1", active ?"font-semibold" :"font-medium")} />
        {workspace.pinned && <Pin className="h-3 w-3 shrink-0 text-muted-foreground" aria-label={t("shell.rail.pinned")} />}
      </button>
      <span
        className="ui-meta pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 tabular-nums text-muted-foreground transition-opacity group-focus-within:opacity-0 group-hover:opacity-0"
        aria-hidden="true"
      >
        {workspace.meeting_count || ""}
      </span>
      <div className="absolute right-1 top-1/2 -translate-y-1/2 opacity-0 transition-opacity focus-within:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100">
        <Menu
          label={t("shell.rail.actionsMenu", { name: workspaceDisplayName(workspace, t) })}
          items={actions.menuFor(workspace)}
          align="end"
          renderTrigger={(props) => (
            <IconButton {...props}  aria-label={t("allWorkspaces.actionsFor", { name: workspaceDisplayName(workspace, t) })}>
              <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </IconButton>
          )}
        />
      </div>
    </li>
  );
}

/**
 * The left rail. Wide: the workspaces, then the open workspace's meetings.
 * Narrow (under 820 px): only the voiceprints, with the names in tooltips.
 */
export function WorkspaceRail({
  narrow,
  onNavigate,
  onOpenMeeting,
  onShowMeetings,
  meetingQuery,
  onMeetingQuery,
}: {
  narrow: boolean;
  onNavigate?: () => void;
  onOpenMeeting: (id: string) => void;
  onShowMeetings: () => void;
  meetingQuery: string;
  onMeetingQuery: (q: string) => void;
}) {
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const openId = useWorkspaceStore((s) => s.openId);
  const view = useWorkspaceStore((s) => s.view);
  const showArchived = useWorkspaceStore((s) => s.showArchived);
  const setShowArchived = useWorkspaceStore((s) => s.setShowArchived);
  // Choosing the current destination again also leaves an open reader.
  const openWorkspace = (id: string) => {
    onNavigate?.();
    useWorkspaceStore.getState().openWorkspace(id);
  };
  const setView = (next: WorkspaceView) => {
    onNavigate?.();
    useWorkspaceStore.getState().setView(next);
  };
  const actions = useWorkspaceActions();
  const t = useT("stats");
  const [navEl, setNavEl] = useState<HTMLElement | null>(null);
  useRovingRows(navEl);

  const rows = useMemo(() => railOrder(workspaces, showArchived), [workspaces, showArchived]);
  const unfiled = useUnfiledCount();
  const archivedCount = workspaces.filter((w) => w.archived).length;
  const open = workspaces.find((w) => w.id === openId) ?? workspaces[0];
  const openName = open ? workspaceDisplayName(open, t) : t("rail.general");

  if (narrow) {
    return (
      <nav aria-label={t("workspace:shell.rail.nav")} className="flex h-full flex-col items-center gap-1 overflow-y-auto py-3">
        {rows
          .filter((w) => !w.archived)
          .map((w) => {
            const active = view === "home" && w.id === openId;
            return (
              <Tooltip key={w.id} content={workspaceDisplayName(w, t)}>
                <button
                  type="button"
                  onClick={() => openWorkspace(w.id)}
                  aria-label={workspaceDisplayName(w, t)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-9 w-10 items-center justify-center rounded-lg outline-none transition-colors ui-focus ui-r-lg",
                    active ? "bg-accent" : "hover:bg-accent/60",
                  )}
                >
                  <VoiceprintMark id={w.id} hue={w.color} size={18} />
                </button>
              </Tooltip>
            );
          })}
        <div className="mt-1 flex flex-col items-center gap-1 border-t border-border pt-2">
          <Tooltip content={t("rail.newHelp")}>
            <IconButton onClick={actions.create} aria-label={t("rail.new")}>
              <Plus className="h-4 w-4" aria-hidden="true" />
            </IconButton>
          </Tooltip>
          {unfiled > 0 && (
            <Tooltip content={t("rail.notFiledHelp")}>
              <IconButton onClick={() => setView("unfiled")} aria-label={t("rail.notFiledCount", { count: unfiled })} aria-current={view === "unfiled" ? "page" : undefined}>
                <Inbox className="h-4 w-4" aria-hidden="true" />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip content={t("rail.help")}>
            <IconButton onClick={() => setView("stats")} aria-label={t("rail.stats")} aria-current={view === "stats" ? "page" : undefined} className={cn("text-primary hover:text-primary", view === "stats" && "bg-accent")}>
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
            </IconButton>
          </Tooltip>
          <Tooltip content={t("rail.allHelp")}>
            <IconButton onClick={() => setView("all")} aria-label={t("rail.all")} aria-current={view === "all" ? "page" : undefined}>
              <LayoutList className="h-4 w-4" aria-hidden="true" />
            </IconButton>
          </Tooltip>
          <Tooltip content={t("rail.meetingsInHelp", { name: openName })}>
            <IconButton onClick={onShowMeetings} aria-label={t("rail.meetingsIn", { name: openName })}>
              <MessagesSquare className="h-4 w-4" aria-hidden="true" />
            </IconButton>
          </Tooltip>
        </div>
      </nav>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <nav ref={setNavEl} aria-label={t("workspace:shell.rail.nav")} className="flex max-h-[34%] shrink-0 flex-col border-b border-border">
        <div className="flex items-center justify-between px-4 pb-1 pt-3">
          <h2 className="ui-section text-foreground">{t("rail.heading")}</h2>
          <div className="flex items-center gap-0.5">
            <Tooltip content={t("rail.seeAllHelp")}>
              <button
                type="button"
                onClick={() => setView("all")}
                className="ui-meta rounded-md px-1.5 py-1 font-medium text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground ui-focus ui-r-md"
                aria-current={view === "all" ? "page" : undefined}
              >
                {t("rail.seeAll")}
              </button>
            </Tooltip>
            <Tooltip content={t("rail.newHelp")}>
              <IconButton onClick={actions.create} aria-label={t("rail.new")}>
                <Plus className="h-4 w-4" aria-hidden="true" />
              </IconButton>
            </Tooltip>
          </div>
        </div>
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
          {rows.map((w) => (
            <WorkspaceRow key={w.id} workspace={w} active={view === "home" && w.id === openId} onOpen={() => openWorkspace(w.id)} />
          ))}
        </ul>
        {unfiled > 0 && (
          // Always in view, not at the end of the scrolling list.
          <div className="shrink-0 px-2 pb-1">
            <CutTip text={t("rail.notFiled")} help={t("rail.notFiledHelp")}>
            {(onCutChange) => (
            <button
              type="button"
              data-rove-row
              onClick={() => setView("unfiled")}
              aria-current={view === "unfiled" ? "page" : undefined}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg py-1.5 pl-2.5 pr-2.5 text-left outline-none transition-colors ui-focus",
                view === "unfiled" ? "bg-accent text-foreground" : "text-foreground/80 hover:bg-accent/60 hover:text-foreground",
              )}
            >
              <Inbox className="h-[18px] w-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
              <TruncatedText bare onCutChange={onCutChange} text={t("rail.notFiled")} className="ui-body min-w-0 flex-1 font-medium" />
              <span className="ui-meta tabular-nums text-muted-foreground">{unfiled}</span>
            </button>
            )}
            </CutTip>
          </div>
        )}
        {archivedCount > 0 && (
          <button
            type="button"
            onClick={() => setShowArchived(!showArchived)}
            aria-expanded={showArchived}
            className="ui-meta mx-2 mb-2 flex items-center gap-1.5 rounded-md px-2 py-1 text-left text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground ui-focus ui-r-md"
          >
            <Archive className="h-3 w-3" aria-hidden="true" />
            {showArchived ? t("workspace:shell.rail.hideArchived") : t("workspace:shell.rail.showArchived", { count: archivedCount })}
          </button>
        )}
        {/* Not a workspace: its own section under a rule. An accent icon tile and a few bars, so it is found without being mistaken for one. */}
        <div className="shrink-0 border-t border-border/70 px-2 py-1.5">
          <CutTip text={t("rail.stats")} help={t("rail.help")}>
            {(onCutChange) => (
            <button
              type="button"
              data-rove-row
              onClick={() => setView("stats")}
              aria-current={view === "stats" ? "page" : undefined}
              className={cn(
                "group/stats flex w-full items-center gap-2.5 rounded-lg py-1.5 pl-2.5 pr-3 text-left outline-none transition-colors ui-focus ui-r-lg",
                view === "stats" ? "bg-accent text-foreground" : "text-foreground/80 hover:bg-accent/60 hover:text-foreground",
              )}
            >
              <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md bg-primary/15 text-primary transition-colors group-hover/stats:bg-primary/25">
                <BarChart3 className="h-3 w-3" aria-hidden="true" />
              </span>
              <TruncatedText bare onCutChange={onCutChange} text={t("rail.stats")} className="ui-body min-w-0 flex-1 font-medium" />
              <MiniBars className="text-primary/60 transition-colors group-hover/stats:text-primary" />
            </button>
            )}
          </CutTip>
        </div>
      </nav>
      {open && <MeetingList workspace={open} onOpenMeeting={onOpenMeeting} query={meetingQuery} onQueryChange={onMeetingQuery} />}
    </div>
  );
}
