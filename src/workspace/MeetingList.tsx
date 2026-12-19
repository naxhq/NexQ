import { useCallback, useEffect, useMemo, useState } from "react";
import { useRovingRows } from "./roving";
import { ListFilter, Search, X } from "lucide-react";
import { Button, ConfirmDialog, IconButton, Menu, Segmented, Tooltip } from "../ui";
import { useT } from "../i18n";
import { workspaceDisplayName } from "../lib/displayNames";
import { RecentMeetings } from "../launcher/RecentMeetings";
import { JobRows } from "../launcher/import/JobRows";
import { emitMeetingTitleChanged } from "../lib/events";
import { isBackendCode } from "../lib/backendMessage";
import { deleteMeeting, getMeetingScope, renameMeeting } from "../lib/ipc";
import { recognizePeopleIn } from "../lib/recognizePeople";
import { setMeetingAiPrivate } from "../lib/meetingPrivacy";
import { summarizeMeeting } from "../lib/postMeeting";
import { deleteAllInWorkspace, deleteMeetingsById, describeDeleteAll } from "./deleteAll";
import { useMeetingStore } from "../stores/meetingStore";
import { showToast } from "../stores/toastStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import type { MeetingSummary, WorkspaceSummary } from "../lib/types";
import { suggestForMeeting } from "../memory/suggestForMeeting";
import { SuggestMemoryAsk } from "../memory/SuggestMemoryAsk";
import { cn } from "../lib/utils";
import { useFavorites } from "./favorites";
import { MEETING_FILTERS, filterMeetings, type MeetingFilter } from "./meetingGroups";
import { useWorkspaceMeetings, type MeetingScopeChoice } from "./useWorkspaceMeetings";
import { fieldClass } from "./styles";
import { TruncatedText } from "../ui/TruncatedText";

/**
 * The open workspace's meetings: search (here or everywhere), the filters,
 * stars, rename, delete, delete all, date groups. Everything the old
 * dashboard's list did, per workspace.
 */
const FILTER_KEY = "nexq_meeting_filter";
/** The filter chosen last time (a saved value that is no longer a filter counts as All). */
function readFilter(): MeetingFilter {
  try {
    const v = localStorage.getItem(FILTER_KEY);
    return MEETING_FILTERS.some((f) => f.key === v) ? (v as MeetingFilter) : "all";
  } catch {
    return "all";
  }
}

export function MeetingList({
  workspace,
  onOpenMeeting,
  query,
  onQueryChange,
}: {
  workspace: WorkspaceSummary;
  onOpenMeeting: (id: string) => void;
  query: string;
  onQueryChange: (q: string) => void;
}) {
  const t = useT("workspace");
  const workspaceName = workspaceDisplayName(workspace, t);
  const [listEl, setListEl] = useState<HTMLDivElement | null>(null);
  useRovingRows(listEl);
  const [scope, setScope] = useState<MeetingScopeChoice>("here");
  const [filter, setFilterState] = useState<MeetingFilter>(readFilter);
  const setFilter = (f: MeetingFilter) => {
    setFilterState(f);
    try {
      localStorage.setItem(FILTER_KEY, f);
    } catch {
      /* not remembered */
    }
  };
  const [confirmAll, setConfirmAll] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const activeMeeting = useMeetingStore((s) => s.activeMeeting);
  // The meeting open in the reader beside this list.
  const selectedId = useMeetingStore((s) => s.selectedMeetingId);
  const loadRecent = useMeetingStore((s) => s.loadRecentMeetings);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const refresh = useWorkspaceStore((s) => s.refresh);
  const { favorites, toggleFavorite } = useFavorites();
  const { meetings, total, loading, error, hasMore, loadMore } = useWorkspaceMeetings(workspace.id, query, scope);

  const shown = useMemo(() => filterMeetings(meetings, filter, favorites), [meetings, filter, favorites]);

  // Reveal the row on selection or when arrivals move it down. Appending a
  // page or starring a different meeting must leave the user's scroll alone.
  const selectedIndex = selectedId ? shown.findIndex((m) => m.id === selectedId) : -1;
  useEffect(() => {
    if (!listEl || selectedIndex < 0) return;
    listEl.querySelector<HTMLElement>('[data-rove-row][aria-current="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [listEl, selectedId, selectedIndex]);

  const after = useCallback(async () => {
    await loadRecent();
    await refresh();
  }, [loadRecent, refresh]);

  const onDelete = useCallback(
    async (id: string) => {
      try {
        await deleteMeeting(id);
        const reader = useMeetingStore.getState();
        if (reader.selectedMeetingId === id) reader.setSelectedMeetingId(null);
        await after();
        showToast(t("meetings.deleted"), "info");
      } catch {
        showToast(t("meetings.deleteFailed"), "error");
      }
    },
    [after, t],
  );

  const onRename = useCallback(
    async (id: string, title: string) => {
      try {
        await renameMeeting(id, title);
        void emitMeetingTitleChanged({ meeting_id: id, title }).catch(() => {});
      } catch {
        showToast(t("meetings.renameFailed"), "error");
        return;
      }
      try {
        await after();
      } catch {
        /* the rename is saved; the list refreshes next time */
      }
    },
    [after, t],
  );

  const onSetPrivate = useCallback(
    async (id: string, value: boolean) => {
      try {
        await setMeetingAiPrivate(id, value);
      } catch (e) {
        showToast(t("meetings.privateFailed", { error: e instanceof Error ? e.message : String(e) }), "error");
        return;
      }
      showToast(value ? t("meetings.keptOutOfAi") : t("meetings.allowedForAi"), "info");
      try {
        await after();
      } catch {
        /* saved; the list refreshes next time */
      }
    },
    [after, t],
  );

  const onSummarize = useCallback(
    async (id: string) => {
      showToast(t("meetings.summaryStarted"), "info");
      try {
        await summarizeMeeting(id);
      } catch (e) {
        showToast(t("meetings.summaryFailed", { error: e instanceof Error ? e.message : String(e) }), "error");
        return;
      }
      try {
        await after();
      } catch {
        /* saved; the list refreshes next time */
      }
    },
    [after, t],
  );

  // Memory suggestions from a past meeting: a meeting kept out of AI asks first, naming the AI that would read it.
  const [askMemory, setAskMemory] = useState<MeetingSummary | null>(null);
  const onSuggestMemory = useCallback((meeting: MeetingSummary) => {
    if (meeting.ai_private) setAskMemory(meeting);
    else void suggestForMeeting(meeting.workspace_id ?? "general", meeting.id, { announce: true });
  }, []);

  // Recognize people: the job shows in the list above and in the meeting, and says who it recognized when it is done.
  const onRecognizePeople = recognizePeopleIn;

  const deleteAll = async () => {
    setDeletingAll(true);
    try {
      const result =
        scope === "here"
          ? await deleteAllInWorkspace(workspace.id, workspace.meeting_count || total)
          : await deleteMeetingsById(meetings.map((m) => m.id));
      // Bulk deletion may only partly succeed. The open meeting can also
      // belong to another workspace (an Everywhere search).
      const open = useMeetingStore.getState().selectedMeetingId;
      if (result.deleted && open) {
        await getMeetingScope(open).catch((error) => {
          const reader = useMeetingStore.getState();
          if (isBackendCode(error, "meeting.gone") && reader.selectedMeetingId === open) reader.setSelectedMeetingId(null);
        });
      }
      await after();
      showToast(describeDeleteAll(result), result.failed > 0 ? "warning" : "info");
    } catch (e) {
      showToast(t("meetings.deleteAllFailed", { error: e instanceof Error ? e.message : String(e) }), "error");
    } finally {
      setDeletingAll(false);
      setConfirmAll(false);
    }
  };

  const everywhere = scope === "everywhere";
  const deleteTargetCount = everywhere ? meetings.length : workspace.meeting_count || total;
  const countText = hasMore ? t("meetings.countSoFar", { count: shown.length }) : t("meetings.count", { count: shown.length });
  const emptyForFilter = filter !== "all" && meetings.length > 0;

  return (
    <section aria-label={t("meetings.label")} className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 px-3 pt-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={everywhere ? t("meetings.searchAll") : t("meetings.searchIn", { name: workspaceName })}
            aria-label={t("meetings.search")}
            className={cn(fieldClass, "h-8 pl-8 pr-8 [&::-webkit-search-cancel-button]:hidden")}
          />
          {query && (
            <Tooltip content={t("meetings.clearSearch")}>
              <IconButton onClick={() => onQueryChange("")} aria-label={t("meetings.clearSearch")} className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2">
                <X className="h-3 w-3" aria-hidden="true" />
              </IconButton>
            </Tooltip>
          )}
        </div>
        <Segmented<MeetingScopeChoice>
          label={t("meetings.searchInLabel")}
          value={scope}
          onChange={setScope}
          options={[
            { value: "here", label: t("meetings.here") },
            { value: "everywhere", label: t("meetings.everywhere") },
          ]}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <TruncatedText as="p" text={loading && meetings.length === 0 ? t("meetings.loading") : countText} className="ui-meta min-w-0 text-muted-foreground" aria-live="polite" />
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-0.5">
          <Menu
            label={t("meetings.filter")}
            align="end"
            items={[
              ...MEETING_FILTERS.map(({ key, label }) => ({
                id: key,
                label: key === "all" ? t("meetings.allMeetings") : label,
                checked: filter === key,
                onSelect: () => setFilter(key),
              })),
              {
                id: "delete-all",
                label: t("meetings.deleteAll"),
                danger: true,
                separatorBefore: true,
                disabled: meetings.length === 0,
                onSelect: () => setConfirmAll(true),
              },
            ]}
            renderTrigger={(props, state) => (
              <Tooltip content={t("help.filterMeetings")}>
                <Button
                  {...props}
                  variant="ghost"
                  size="sm"
                  aria-label={t("meetings.filter")}
                  className={cn(filter !== "all" && "text-foreground", state.open && "bg-accent text-foreground")}
                >
                  <ListFilter className="h-3 w-3" aria-hidden="true" />
                  {MEETING_FILTERS.find((f) => f.key === filter)?.label ?? t("meetings.filterShort")}
                </Button>
              </Tooltip>
            )}
          />
          </div>
        </div>
      </div>

      <div ref={setListEl} className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-1">
        <JobRows />
        {error && !loading && (
          <p role="alert" className="ui-meta px-2 py-2 text-destructive">
            {t("meetings.loadFailed", { error })}
          </p>
        )}
        <RecentMeetings
          meetings={shown}
          onSelect={onOpenMeeting}
          onDelete={onDelete}
          onRename={onRename}
          onSetPrivate={onSetPrivate}
          onSummarize={onSummarize}
          onSuggestMemory={onSuggestMemory}
          onRecognizePeople={onRecognizePeople}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          activeMeetingId={activeMeeting?.id ?? null}
          selectedMeetingId={selectedId}
          workspaces={everywhere ? workspaces : undefined}
          empty={
            query ? (
              <p className="ui-body text-muted-foreground">{everywhere ? t("meetings.noneMatchAll") : t("meetings.noneMatchHere", { name: workspaceName })}</p>
            ) : emptyForFilter ? (
              <p className="ui-body text-muted-foreground">{t("meetings.noneForFilter")}</p>
            ) : (
              <>
                <p className="ui-section text-foreground">{t("meetings.noneYet", { name: workspaceName })}</p>
                <p className="ui-meta mt-1 text-muted-foreground">{t("meetings.startOne")}</p>
              </>
            )
          }
        />
        {hasMore && (
          <Button variant="ghost" size="sm" onClick={loadMore} className="mx-2 mt-2">
            {t("meetings.showMore")}
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirmAll}
        tone="danger"
        title={everywhere ? t("meetings.deleteTitleAll") : t("meetings.deleteTitleHere", { name: workspaceName })}
        body={t("meetings.deleteBody", { count: deleteTargetCount })}
        confirmLabel={deletingAll ? t("meetings.deleting") : t("meetings.deleteConfirm", { count: deleteTargetCount })}
        onConfirm={deleteAll}
        onCancel={() => !deletingAll && setConfirmAll(false)}
      />
      {askMemory && (
        <SuggestMemoryAsk
          open
          onConfirm={() => {
            const m = askMemory;
            setAskMemory(null);
            void suggestForMeeting(m.workspace_id ?? "general", m.id, { confirmPrivate: true, announce: true });
          }}
          onCancel={() => setAskMemory(null)}
        />
      )}
    </section>
  );
}
