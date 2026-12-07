import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownUp, MoreHorizontal, Search, Trash2, X } from "lucide-react";
import { useLanguage, useT } from "../i18n";
import { onPeopleChanged } from "../lib/events";
import { forgetEveryone, forgetPerson, listPeople, mergePeople, renamePerson } from "../lib/ipc";
import { speakerMemoryWanted } from "../lib/speakers";
import { openMeetingFromSettings } from "./peopleSettings";
import { useConfigStore } from "../stores/configStore";
import { showToast } from "../stores/toastStore";
import type { PersonInfo } from "../lib/types";
import { Button, ConfirmDialog, EmptyState, IconButton, Menu, Select, Tooltip, type MenuItemSpec } from "../ui";
import { MergeDialog } from "./MergeDialog";
import { PEOPLE_SORTS, filterPeople, labelOf, sortPeople, type PeopleSort } from "./peopleModel";
import { PersonCard } from "./PersonCard";
import { PersonDialog } from "./PersonDialog";

/**
 * Speakers & People > People: the people NexQ remembers by voice. Shown when "Recognize people I've named"
 * is on, or while anybody is still remembered (so they can be forgotten after it is switched off).
 * A grid of compact cards you can search and sort; a person opens in a dialog, merging and forgetting have their own.
 */
export function PeopleSection() {
  const t = useT("audio");
  const lang = useLanguage();
  const memoryOn = useConfigStore((s) => speakerMemoryWanted(s.speakers));
  const [people, setPeople] = useState<PersonInfo[] | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<PeopleSort>("last_heard");
  const [openId, setOpenId] = useState<string | null>(null);
  const [renameOnOpen, setRenameOnOpen] = useState(false);
  const [mergeId, setMergeId] = useState<string | null>(null);
  const [forgetId, setForgetId] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  // Merge or Forget opened from the Person dialog: cancelling reopens that dialog, focus on the button that was used.
  const [returnTo, setReturnTo] = useState<{ id: string; focus: "merge" | "forget" } | null>(null);

  const refresh = useCallback(() => {
    listPeople()
      .then((list) => setPeople(Array.isArray(list) ? list : []))
      .catch(() => setPeople((current) => current ?? []));
  }, []);
  useEffect(refresh, [refresh]);
  // Renames, merges and forgets from another window (or a meeting) keep this list current.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    onPeopleChanged(refresh)
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [refresh]);

  // Turning the switch on shows the (empty) list; turning it off may leave people to forget.
  useEffect(refresh, [memoryOn, refresh]);

  // Your own voice is "You" in the interface language, and cannot be renamed, merged or forgotten alone.
  const display = useCallback((p: PersonInfo) => (p.is_self ? t("party.you") : labelOf(p)), [t]);
  const shown = useMemo(() => sortPeople(filterPeople(people ?? [], query, display), sort, display, lang), [people, query, sort, display, lang]);
  const failed = () => showToast(t("people.failed"), "error");

  if (people === null || (people.length === 0 && !memoryOn)) return null;

  const byId = (id: string | null) => (id ? (people.find((p) => p.id === id) ?? null) : null);
  const opened = byId(openId);
  const merging = byId(mergeId);
  const forgetting = byId(forgetId);
  const others = (of: PersonInfo) => people.filter((o) => o.id !== of.id && !o.is_self);
  const filtering = query.trim() !== "";

  const open = (p: PersonInfo, rename = false) => {
    setRenameOnOpen(rename);
    setReturnTo(null);
    setOpenId(p.id);
  };
  /** Cancelling Merge or Forget: back to the Person dialog it came from, if any. */
  const cancelSub = () => {
    setMergeId(null);
    setForgetId(null);
    if (returnTo) {
      setRenameOnOpen(false);
      setOpenId(returnTo.id);
    }
  };
  const sortOptions = PEOPLE_SORTS.map((s) => ({ value: s, label: t(`people.sort.${s}`) }));
  const overflow: MenuItemSpec[] = [{ id: "forget-all", label: t("people.forgetAll"), icon: Trash2, danger: true, help: t("people.forgetAllHelp"), onSelect: () => setConfirmAll(true) }];

  return (
    <section aria-label={t("people.title")} data-testid="people-section" className="space-y-3">
      <div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h3 className="ui-body font-medium text-foreground">{t("people.title")}</h3>
          {people.length > 0 && (
            <span className="ui-meta rounded-full bg-secondary/60 px-1.5 tabular-nums text-muted-foreground" role="status" data-testid="people-count">
              {filtering ? t("people.countFiltered", { shown: shown.length, total: people.length }) : t("people.count", { count: people.length })}
            </span>
          )}
        </div>
        <p className="ui-meta text-muted-foreground">{t("people.intro")}</p>
      </div>

      {people.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Tooltip content={t("people.searchHelp")}>
            <div className="relative min-w-[12rem] max-w-sm flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && query) {
                    e.stopPropagation();
                    setQuery("");
                  }
                }}
                aria-label={t("people.searchLabel")}
                placeholder={t("people.searchPlaceholder")}
                maxLength={80}
                className="ui-body ui-field h-8 w-full rounded-lg pl-8 pr-8 outline-none ui-focus placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  aria-label={t("people.searchClear")}
                  onClick={() => setQuery("")}
                  className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground outline-none ui-focus hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </Tooltip>
          <Tooltip content={t("people.sortHelp")}>
            <div className="inline-flex items-center gap-1.5">
              <ArrowDownUp className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <Select value={sort} onChange={(v) => setSort(v as PeopleSort)} label={t("people.sortLabel")} options={sortOptions} className="min-w-[10rem]" />
            </div>
          </Tooltip>
          <Menu
            label={t("people.moreActions")}
            items={overflow}
            align="end"
            renderTrigger={(props) => (
              <Tooltip content={t("people.moreActions")}>
                <IconButton {...props} aria-label={t("people.moreActions")}>
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </IconButton>
              </Tooltip>
            )}
          />
        </div>
      )}

      {people.length === 0 ? (
        <EmptyState title={t("people.emptyTitle")} body={t("people.emptyBody")} />
      ) : shown.length === 0 ? (
        <EmptyState
          title={t("people.noMatchTitle", { query: query.trim() })}
          body={t("people.noMatchBody")}
          action={
            <Button size="sm" onClick={() => setQuery("")}>
              {t("people.searchClear")}
            </Button>
          }
        />
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(19rem,100%),1fr))] gap-3">
          {shown.map((person) => (
            <PersonCard
              key={person.id}
              person={person}
              label={display(person)}
              canMerge={others(person).length > 0}
              onOpen={() => open(person)}
              onRename={() => open(person, true)}
              onMerge={() => {
                setReturnTo(null);
                setMergeId(person.id);
              }}
              onForget={() => {
                setReturnTo(null);
                setForgetId(person.id);
              }}
            />
          ))}
        </ul>
      )}

      {opened && (
        <PersonDialog
          key={opened.id}
          person={opened}
          label={display(opened)}
          canMerge={others(opened).length > 0}
          startRenaming={renameOnOpen}
          returnFocus={returnTo?.id === opened.id ? returnTo.focus : undefined}
          onClose={() => setOpenId(null)}
          onRename={(name) => renamePerson(opened.id, name).then(refresh).catch(failed)}
          onMerge={() => {
            setReturnTo({ id: opened.id, focus: "merge" });
            setOpenId(null);
            setMergeId(opened.id);
          }}
          onForget={() => {
            setReturnTo({ id: opened.id, focus: "forget" });
            setOpenId(null);
            setForgetId(opened.id);
          }}
          onOpenMeeting={(meetingId) => {
            setOpenId(null);
            openMeetingFromSettings(meetingId);
          }}
        />
      )}

      {merging && (
        <MergeDialog
          key={merging.id}
          from={merging}
          candidates={others(merging)}
          onClose={cancelSub}
          onConfirm={(intoId) =>
            mergePeople(merging.id, intoId)
              .then(() => {
                setMergeId(null);
                setReturnTo(null);
                refresh();
              })
              .catch(failed)
          }
        />
      )}

      <ConfirmDialog
        open={forgetting !== null}
        title={t("people.forgetTitle", { name: forgetting ? display(forgetting) : "" })}
        body={t("people.forgetBody")}
        confirmLabel={t("people.forgetConfirm")}
        tone="danger"
        onConfirm={() => {
          const id = forgetId;
          setForgetId(null);
          setReturnTo(null);
          if (id) forgetPerson(id).then(refresh).catch(failed);
        }}
        onCancel={cancelSub}
      />

      <ConfirmDialog
        open={confirmAll}
        title={t("people.forgetAllTitle")}
        body={t("people.forgetAllHelp")}
        confirmLabel={t("people.forgetAll")}
        tone="danger"
        onConfirm={() => {
          setConfirmAll(false);
          forgetEveryone()
            .then(refresh)
            .catch(failed);
        }}
        onCancel={() => setConfirmAll(false)}
      />
    </section>
  );
}
