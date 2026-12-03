import { useEffect, useMemo, useState } from "react";
import { Inbox, MoreHorizontal, Pin, Plus, Search } from "lucide-react";
import { useUnfiledCount } from "./unfiled";
import { Menu, Select, Switch, Button, IconButton, Tooltip } from "../ui";
import { MeetingWave, VoiceprintMark } from "../voiceprint";
import { listWorkspaceMeetings } from "../lib/ipc";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { formatRelativeTime, cn } from "../lib/utils";
import i18n, { useT } from "../i18n";
import { workspaceDisplayName } from "../lib/displayNames";
import type { MeetingSummary, WorkspaceSummary } from "../lib/types";
import { useWorkspaceActions } from "./WorkspaceActions";
import { fieldClass, hintClass } from "./styles";

export type WorkspaceSort = "manual" | "name" | "activity" | "meetings";

/** Pinned ones stay first in every order; archived ones come last. */
export function sortWorkspaces(
  list: WorkspaceSummary[],
  sort: WorkspaceSort,
  /** The name people see (General is translated); the saved name by default. */
  nameOf: (w: WorkspaceSummary) => string = (w) => w.name,
): WorkspaceSummary[] {
  const byName = (a: WorkspaceSummary, b: WorkspaceSummary) => nameOf(a).localeCompare(nameOf(b));
  const key = (a: WorkspaceSummary, b: WorkspaceSummary) => {
    switch (sort) {
      case "name":
        return byName(a, b);
      case "activity":
        return (b.last_activity ?? 0) - (a.last_activity ?? 0);
      case "meetings":
        return b.meeting_count - a.meeting_count;
      default:
        return a.sort - b.sort || byName(a, b);
    }
  };
  return [...list].sort(
    (a, b) => Number(a.archived) - Number(b.archived) || Number(b.pinned) - Number(a.pinned) || key(a, b) || byName(a, b),
  );
}

export function describeActivity(w: Pick<WorkspaceSummary, "last_activity">): string {
  return w.last_activity ? i18n.t("workspace:allWorkspaces.activeWhen", { when: formatRelativeTime(new Date(w.last_activity).toISOString()) }) : i18n.t("workspace:allWorkspaces.noActivity");
}

export function describeCounts(w: Pick<WorkspaceSummary, "meeting_count" | "item_count" | "chat_count">): string {
  return [
    i18n.t("workspace:allWorkspaces.countMeetings", { count: w.meeting_count }),
    i18n.t("workspace:allWorkspaces.countItems", { count: w.item_count }),
    i18n.t("workspace:allWorkspaces.countChats", { count: w.chat_count }),
  ].join(", ");
}

/** Each workspace's recent meetings, for its wave. Reloads when workspaces change. */
function useWaves(ids: string[]): Record<string, MeetingSummary[]> {
  const revision = useWorkspaceStore((s) => s.revision);
  const [waves, setWaves] = useState<Record<string, MeetingSummary[]>>({});
  const key = ids.join("|");
  useEffect(() => {
    let live = true;
    for (const id of key ? key.split("|") : []) {
      listWorkspaceMeetings(id, null, 40, 0)
        .then((page) => live && setWaves((cur) => ({ ...cur, [id]: page.meetings })))
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [key, revision]);
  return waves;
}

/**
 * Every workspace as a typographic index: name and what it is for, its mark,
 * its meetings as a wave, when it was last used. A list, not a grid of cards.
 */
export function AllWorkspaces({ onOpenMeeting }: { onOpenMeeting: (workspaceId: string, meetingId: string) => void }) {
  const t = useT("workspace");
  const sorts: Array<{ value: WorkspaceSort; label: string }> = [
    { value: "manual", label: t("allWorkspaces.sortManual") },
    { value: "name", label: t("allWorkspaces.sortName") },
    { value: "activity", label: t("allWorkspaces.sortActivity") },
    { value: "meetings", label: t("allWorkspaces.sortMeetings") },
  ];
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const openWorkspace = useWorkspaceStore((s) => s.openWorkspace);
  const actions = useWorkspaceActions();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<WorkspaceSort>("manual");
  const [showArchived, setShowArchived] = useState(false);

  const archivedCount = workspaces.filter((w) => w.archived).length;
  const unfiled = useUnfiledCount();
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = workspaces.filter(
      (w) => (showArchived || !w.archived) && (!q || w.name.toLowerCase().includes(q) || workspaceDisplayName(w, t).toLowerCase().includes(q) || w.description.toLowerCase().includes(q)),
    );
    return sortWorkspaces(list, sort, (w) => workspaceDisplayName(w, t));
  }, [workspaces, query, sort, showArchived, t]);
  const waves = useWaves(shown.map((w) => w.id));

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-6 pb-12 pt-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="ui-title text-foreground">{t("allWorkspaces.title")}</h1>
            <p className="ui-body mt-1 text-muted-foreground">
              {t("allWorkspaces.subtitle", { count: workspaces.filter((w) => !w.archived).length })}
            </p>
          </div>
          <Button variant="primary" size="lg" onClick={actions.create} className="gap-1.5">
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t("allWorkspaces.newWorkspace")}
          </Button>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[12rem] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("allWorkspaces.search")}
              aria-label={t("allWorkspaces.search")}
              className={cn(fieldClass, "h-9 pl-8")}
            />
          </div>
          <div className="w-44">
            <Select label={t("allWorkspaces.sortBy")} value={sort} onChange={(v) => setSort(v as WorkspaceSort)} options={sorts} />
          </div>
          {archivedCount > 0 && <Switch checked={showArchived} onChange={setShowArchived} label={t("allWorkspaces.showArchived", { n: archivedCount })} />}
        </div>

        <ul className="mt-4 divide-y divide-border border-y border-border" aria-label={t("allWorkspaces.listLabel")}>
          {shown.map((w) => {
            const meetings = waves[w.id] ?? [];
            return (
              <li key={w.id} className={cn("group py-5", w.archived && "opacity-70")}>
                <div className="flex items-start gap-4">
                  <VoiceprintMark id={w.id} hue={w.color} size={30} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openWorkspace(w.id)}
                        className="truncate rounded text-left ui-dialog-title text-foreground outline-none hover:underline hover:underline-offset-4 ui-focus ui-focus-sm"
                      >
                        {workspaceDisplayName(w, t)}
                      </button>
                      {w.pinned && <Pin className="h-3 w-3 shrink-0 text-muted-foreground" aria-label={t("allWorkspaces.pinned")} />}
                      {w.is_default && <span className={hintClass}>{t("allWorkspaces.default")}</span>}
                      {w.keep_separate && <span className={hintClass}>{t("allWorkspaces.keptSeparate")}</span>}
                      {w.archived && <span className={hintClass}>{t("allWorkspaces.archived")}</span>}
                    </div>
                    {w.description && <p className="ui-body ui-measure mt-0.5 text-muted-foreground">{w.description}</p>}
                    <p className={`${hintClass} mt-1`}>
                      {describeCounts(w)}. {describeActivity(w)}.
                    </p>
                    {meetings.length > 0 && (
                      <div className="mt-3 max-w-md">
                        <MeetingWave
                          meetings={meetings.map((m) => ({ id: m.id, title: m.title, date: m.start_time, duration_seconds: m.duration_seconds }))}
                          hue={w.color}
                          height={20}
                          onOpen={(id) => onOpenMeeting(w.id, id)}
                        />
                      </div>
                    )}
                  </div>
                  <Menu
                    label={t("allWorkspaces.actionsMenu", { name: workspaceDisplayName(w, t) })}
                    items={actions.menuFor(w, { canMove: sort === "manual" && !w.archived })}
                    align="end"
                    renderTrigger={(props) => (
                      <Tooltip content={t("help.workspaceActions")}>
                        <IconButton {...props} aria-label={t("allWorkspaces.actionsFor", { name: workspaceDisplayName(w, t) })}>
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </IconButton>
                      </Tooltip>
                    )}
                  />
                </div>
              </li>
            );
          })}
          {unfiled > 0 && !query.trim() && (
            <li className="py-5">
              <div className="flex items-start gap-4">
                <Inbox className="h-[30px] w-[30px] shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => useWorkspaceStore.getState().setView("unfiled")}
                    className="rounded text-left text-[1.0625rem] font-semibold leading-snug text-foreground outline-none hover:underline hover:underline-offset-4 ui-focus ui-focus-sm"
                  >
                    {t("allWorkspaces.notFiled")}
                  </button>
                  <p className={`${hintClass} mt-1`}>
                    {t("allWorkspaces.unfiledNote", { count: unfiled })}
                  </p>
                </div>
              </div>
            </li>
          )}
          {shown.length === 0 && (
            <li className="py-10 text-center">
              <p className="ui-section text-foreground">{query ? t("allWorkspaces.noMatch") : t("allWorkspaces.none")}</p>
              <p className="ui-body mt-1 text-muted-foreground">{query ? t("allWorkspaces.tryAnother") : t("allWorkspaces.makeOne")}</p>
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
