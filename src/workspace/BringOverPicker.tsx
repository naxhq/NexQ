import { useCallback, useEffect, useId, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { BookA, Brain, Check, ChevronDown, ListChecks, Minus } from "lucide-react";
import { HelpTip, Tooltip } from "../ui";
import { TruncatedText } from "../ui/TruncatedText";
import { cn } from "../lib/utils";
import { useT } from "../i18n";
import * as ipc from "../lib/ipc";
import { messageOf } from "../lib/plainError";
import i18n from "../i18n";
import type { CloneSelection, MemoryKind, WorkspaceContents, WorkspaceContentsItem } from "../lib/types";
import { memoryLook } from "../memory/memoryDisplay";
import { KIND_LOOK, libraryKindOf, type KindLook } from "./libraryKinds";
import { itemTitle } from "./libraryStatus";
import { fieldClass } from "./styles";

/** A group shows a filter box once it holds more than this many things. */
export const FILTER_FROM = 12;

type GroupId = "document" | "note" | "folder" | "tool" | "points" | "memory" | "vocabulary";

interface Row {
  key: string;
  /** What the row shows, cut at the edge. */
  name: string;
  /** Said in the hover bubble when the name is cut (and the longer text, for a memory entry). */
  more?: string;
  look: KindLook;
  /** A library item whose record or file is gone: shown muted, and not brought over unless asked for. */
  gone?: boolean;
}

interface Group {
  id: GroupId;
  label: string;
  look: KindLook;
  help: string;
  rows: Row[];
  /** Vocabulary: one switch for the whole list, the number is its terms. */
  single?: { key: string; count: number };
}

/** The key of the vocabulary list in a selection. */
const VOCAB_KEY = "vocab";
const libKey = (kind: string, ref: string) => `lib:${kind}:${ref}`;

const ORDER: GroupId[] = ["document", "note", "folder", "tool", "points", "memory", "vocabulary"];

/** A quiet, neutral look for the things that are not library items: decoration only, the group's word is beside it. */
function neutral(Icon: KindLook["Icon"], word: string): KindLook {
  return { word, Icon, text: "text-muted-foreground", tile: "bg-muted" };
}

/** A library item the source still lists but nothing is left of (its record is gone): it is not brought over by default. */
export function isGone(item: WorkspaceContentsItem): boolean {
  if (item.label?.trim()) return false;
  const word = item.kind === "folder" ? "folderRemoved" : item.kind === "server" ? "toolRemoved" : "documentRemoved";
  return itemTitle(item) === i18n.t(`workspace:status.${word}`);
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** What a source holds, as the groups the picker shows (empty ones left out). */
export function buildGroups(contents: WorkspaceContents, t: Translate): Group[] {
  const groups = new Map<GroupId, Group>();
  const make = (id: GroupId, look: KindLook): Group => {
    const group: Group = { id, label: t(`bringOver.kinds.${id}`), look, help: t(`bringOver.kindHelp.${id}`), rows: [] };
    groups.set(id, group);
    return group;
  };
  for (const item of contents.library) {
    const kind = libraryKindOf(item);
    const title = itemTitle(item);
    (groups.get(kind) ?? make(kind, KIND_LOOK[kind])).rows.push({ key: libKey(item.kind, item.ref_id), name: title, look: KIND_LOOK[kind], gone: isGone(item) || undefined });
  }
  if (contents.talking_points.length > 0) {
    const look = neutral(ListChecks, t("bringOver.kinds.points"));
    const group = make("points", look);
    for (const p of contents.talking_points) group.rows.push({ key: `pt:${p.id}`, name: p.text.trim() || t("bringOver.untitledPoint"), look });
  }
  if (contents.memory.length > 0) {
    const group = make("memory", neutral(Brain, t("bringOver.kinds.memory")));
    for (const m of contents.memory) {
      const name = m.title.trim() || m.text.trim();
      const more = m.title.trim() && m.text.trim() ? m.text.trim() : undefined;
      group.rows.push({ key: `mem:${m.id}`, name, more, look: memoryLook(m.kind as MemoryKind) });
    }
  }
  if (contents.vocabulary_count > 0) {
    const group = make("vocabulary", neutral(BookA, t("bringOver.kinds.vocabulary")));
    group.single = { key: VOCAB_KEY, count: contents.vocabulary_count };
  }
  return ORDER.flatMap((id) => groups.get(id) ?? []);
}

/** Every key of what a source holds: the default is to bring it all, except what is gone (unless `withGone`). */
export function allKeys(contents: WorkspaceContents, withGone = false): Set<string> {
  const keys = new Set<string>();
  for (const i of contents.library) if (withGone || !isGone(i)) keys.add(libKey(i.kind, i.ref_id));
  for (const p of contents.talking_points) keys.add(`pt:${p.id}`);
  for (const m of contents.memory) keys.add(`mem:${m.id}`);
  if (contents.vocabulary_count > 0) keys.add(VOCAB_KEY);
  return keys;
}

/** The backend's selection for the keys ticked. */
export function selectionFor(contents: WorkspaceContents, selected: ReadonlySet<string>): CloneSelection {
  return {
    library: contents.library.filter((i) => selected.has(libKey(i.kind, i.ref_id))).map((i) => ({ kind: i.kind, ref_id: i.ref_id })),
    talking_point_ids: contents.talking_points.filter((p) => selected.has(`pt:${p.id}`)).map((p) => p.id),
    memory_ids: contents.memory.filter((m) => selected.has(`mem:${m.id}`)).map((m) => m.id),
    vocabulary: contents.vocabulary_count > 0 && selected.has(VOCAB_KEY),
  };
}

/** All ticked, none ticked, or some: what a group's checkbox says. */
export function triState(picked: number, total: number): boolean | "mixed" {
  if (picked <= 0) return false;
  return picked >= total ? true : "mixed";
}

/** The things ticked and the things there are (a vocabulary list counts its terms). */
export function tally(groups: Group[], selected: ReadonlySet<string>): { picked: number; total: number } {
  let picked = 0;
  let total = 0;
  for (const g of groups) {
    if (g.single) {
      total += g.single.count;
      if (selected.has(g.single.key)) picked += g.single.count;
    } else {
      total += g.rows.length;
      picked += g.rows.filter((r) => selected.has(r.key)).length;
    }
  }
  return { picked, total };
}

export interface BringOverState {
  contents: WorkspaceContents | null;
  loading: boolean;
  error: string | null;
  selected: Set<string>;
  setSelected: (next: Set<string>) => void;
  retry: () => void;
  /** What to send for the ticked keys (nothing when nothing is read yet). */
  selection: () => CloneSelection;
}

const NOTHING: CloneSelection = { library: [], talking_point_ids: [], memory_ids: [], vocabulary: false };

/** Reads what the source holds, with everything ticked; a late answer for another source is dropped. */
export function useBringOver(sourceId: string | null): BringOverState {
  const [contents, setContents] = useState<WorkspaceContents | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setContents(null);
    setError(null);
    setSelected(new Set());
    if (!sourceId) {
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    ipc
      .getWorkspaceContents(sourceId)
      .then((c) => {
        if (!live) return;
        const clean: WorkspaceContents = {
          library: Array.isArray(c?.library) ? c.library : [],
          talking_points: Array.isArray(c?.talking_points) ? c.talking_points : [],
          memory: Array.isArray(c?.memory) ? c.memory : [],
          vocabulary_count: c?.vocabulary_count ?? 0,
        };
        setContents(clean);
        setSelected(allKeys(clean));
        setLoading(false);
      })
      .catch((e) => {
        if (!live) return;
        setError(messageOf(e));
        setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [sourceId, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const selection = useCallback(() => (contents ? selectionFor(contents, selected) : NOTHING), [contents, selected]);
  return { contents, loading, error, selected, setSelected, retry, selection };
}

// ── Looks ────────────────────────────────────────────────────────────────────

function Tile({ look, size }: { look: KindLook; size: "md" | "sm" }) {
  const Icon = look.Icon;
  return (
    <span
      className={cn("flex shrink-0 items-center justify-center", size === "md" ? "h-6 w-6 rounded-md" : "h-[18px] w-[18px] rounded", look.tile, look.text)}
      aria-hidden="true"
    >
      <Icon className={size === "md" ? "h-3.5 w-3.5" : "h-3 w-3"} />
    </span>
  );
}

/** The box of a checkbox, drawn only: the button around it carries the role and the state. */
function Box({ state, small = false }: { state: boolean | "mixed"; small?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded border transition-colors duration-150",
        small ? "h-3.5 w-3.5" : "h-4 w-4",
        state ? "border-primary bg-primary text-primary-foreground" : "border-input bg-transparent group-hover/check:border-muted-foreground",
      )}
    >
      {state === "mixed" ? <Minus className={small ? "h-2.5 w-2.5" : "h-3 w-3"} /> : state ? <Check className={small ? "h-2.5 w-2.5" : "h-3 w-3"} /> : null}
    </span>
  );
}

const ariaChecked = (state: boolean | "mixed") => (state === "mixed" ? "mixed" : state);

// ── One group ────────────────────────────────────────────────────────────────

function ItemList({ group, selected, onToggle }: { group: Group; selected: ReadonlySet<string>; onToggle: (key: string) => void }) {
  const t = useT("workspace");
  const [query, setQuery] = useState("");
  const [stop, setStop] = useState(0);
  const filterable = group.rows.length > FILTER_FROM;
  const needle = query.trim().toLowerCase();
  const shown = useMemo(
    () => (needle ? group.rows.filter((r) => `${r.name} ${r.more ?? ""}`.toLowerCase().includes(needle)) : group.rows),
    [group.rows, needle],
  );
  const current = Math.min(stop, Math.max(0, shown.length - 1));

  // One tab stop for the list; Up, Down, Home and End move between its rows.
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-bring-row]")];
    if (rows.length === 0) return;
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)));
    e.preventDefault();
    rows[next].focus();
  };

  return (
    <div className="space-y-1 pb-1.5 ps-[1.875rem] pe-1.5">
      {filterable && (
        <Tooltip content={t("bringOver.filterHelp", { kind: group.label })}>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // Escape clears the filter first; a second one closes the dialog.
              if (e.key === "Escape" && query) {
                e.stopPropagation();
                setQuery("");
              }
            }}
            placeholder={t("bringOver.filter")}
            aria-label={t("bringOver.filterLabel", { kind: group.label })}
            className={cn(fieldClass, "!py-0.5 !text-xs")}
          />
        </Tooltip>
      )}
      <div role="group" aria-label={group.label} onKeyDown={onKeyDown} className="max-h-[min(12rem,30vh)] overflow-y-auto pe-1">
        {shown.length === 0 && <p className="ui-meta px-1.5 py-1 text-muted-foreground">{t("bringOver.noMatch")}</p>}
        {shown.map((row, i) => {
          const on = selected.has(row.key);
          return (
            <button
              key={row.key}
              type="button"
              role="checkbox"
              aria-checked={on}
              data-bring-row=""
              tabIndex={i === current ? 0 : -1}
              onFocus={() => setStop(i)}
              onClick={() => onToggle(row.key)}
              className="group/check ui-focus ui-r-md flex w-full items-center gap-2 rounded px-1 py-px text-start outline-none transition-colors hover:bg-accent/60"
            >
              <Box state={on} small />
              <Tile look={row.look} size="sm" />
              <TruncatedText
                text={row.name}
                tip={row.more}
                className={cn("min-w-0 flex-1 text-xs leading-5", on ? "text-foreground" : "text-muted-foreground", row.gone && "italic")}
              />
              {row.gone && (
                <Tooltip content={t("bringOver.missingTip")}>
                  <span className="ui-meta shrink-0 rounded bg-destructive/10 px-1 text-destructive">{t("bringOver.missing")}</span>
                </Tooltip>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A group's hover help; its name comes first when the name itself is cut. */
function groupTip(group: Group, cut: boolean) {
  if (!cut) return group.help;
  return (
    <>
      <span className="block font-semibold text-foreground">{group.label}</span>
      <span className="mt-0.5 block">{group.help}</span>
    </>
  );
}

function GroupRow({
  group,
  selected,
  onToggleGroup,
  onToggleKey,
}: {
  group: Group;
  selected: ReadonlySet<string>;
  onToggleGroup: (group: Group, on: boolean) => void;
  onToggleKey: (key: string) => void;
}) {
  const t = useT("workspace");
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  const panelId = useId();

  if (group.single) {
    const on = selected.has(group.single.key);
    return (
      <Tooltip content={groupTip(group, cut)}>
        <button
          type="button"
          role="checkbox"
          aria-checked={on}
          onClick={() => onToggleKey(group.single!.key)}
          className="group/check ui-focus flex w-full items-center gap-2.5 px-2 py-1 text-start outline-none transition-colors hover:bg-accent/50"
        >
          <Box state={on} />
          <Tile look={group.look} size="md" />
          <TruncatedText bare text={group.label} onCutChange={setCut} className="ui-body min-w-0 flex-1 font-medium text-foreground" />
          <span className="ui-meta shrink-0 tabular-nums text-muted-foreground">{group.single.count}</span>
        </button>
      </Tooltip>
    );
  }

  const picked = group.rows.filter((r) => selected.has(r.key)).length;
  const state = triState(picked, group.rows.length);
  return (
    <div>
      <div className="flex items-center gap-2.5 px-2 py-1 transition-colors hover:bg-accent/50">
        <Tooltip content={state === true ? t("bringOver.untickAll") : t("bringOver.tickAll")}>
          <button
            type="button"
            role="checkbox"
            aria-checked={ariaChecked(state)}
            aria-label={group.label}
            onClick={() => onToggleGroup(group, state !== true)}
            className="group/check ui-focus ui-r-md -m-1 rounded p-1 outline-none"
          >
            <Box state={state} />
          </button>
        </Tooltip>
        <Tooltip content={groupTip(group, cut)}>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((o) => !o)}
            className="ui-focus ui-r-md flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-start outline-none"
          >
            <Tile look={group.look} size="md" />
            <TruncatedText bare text={group.label} onCutChange={setCut} className="ui-body min-w-0 flex-1 font-medium text-foreground" />
            <span className="ui-meta shrink-0 tabular-nums text-muted-foreground">{t("bringOver.count", { selected: picked, total: group.rows.length })}</span>
            <ChevronDown
              className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200 [transition-timing-function:var(--ui-ease)]", !open && "-rotate-90")}
              aria-hidden="true"
            />
          </button>
        </Tooltip>
      </div>
      <div id={panelId} hidden={!open}>
        {open && <ItemList group={group} selected={selected} onToggle={onToggleKey} />}
      </div>
    </div>
  );
}

// ── The block ────────────────────────────────────────────────────────────────

/**
 * "Bring over": what a new workspace takes from the one it starts from. Every kind is one collapsed row with a
 * three-state checkbox, its icon and "n of m"; opening it lists the items (a filter appears past a dozen) in a
 * list that scrolls inside a capped height, so a source with hundreds of items stays as small as one with three.
 */
export function BringOverPicker({ sourceName, bring }: { sourceName: string; bring: BringOverState }) {
  const t = useT("workspace");
  const { contents, loading, error, selected, setSelected, retry } = bring;
  const groups = useMemo(() => (contents ? buildGroups(contents, t as unknown as Translate) : []), [contents, t]);
  const { picked, total } = tally(groups, selected);
  const everything = useMemo(() => (contents ? allKeys(contents, true) : new Set<string>()), [contents]);

  const toggleKey = (key: string) => {
    const next = new Set(selected);
    if (!next.delete(key)) next.add(key);
    setSelected(next);
  };
  const toggleGroup = (group: Group, on: boolean) => {
    const next = new Set(selected);
    for (const r of group.rows) {
      if (on) next.add(r.key);
      else next.delete(r.key);
    }
    setSelected(next);
  };
  const allOn = total > 0 && picked === total;

  return (
    <section aria-label={t("bringOver.title")} className="space-y-2 border-t border-border pt-4">
      <div className="flex min-h-6 items-center gap-1.5">
        <h3 className="ui-section text-foreground">{t("bringOver.title")}</h3>
        <HelpTip label={t("bringOver.title")}>{t("bringOver.help", { name: sourceName })}</HelpTip>
        {groups.length > 0 && (
          <div className="ms-auto flex items-center gap-2">
            <span className="ui-meta tabular-nums text-muted-foreground" aria-live="polite">
              {t("bringOver.count", { selected: picked, total })}
            </span>
            <Tooltip content={allOn ? t("bringOver.selectNoneTip") : t("bringOver.selectAllTip")}>
              <button
                type="button"
                onClick={() => setSelected(allOn ? new Set() : new Set(everything))}
                className="ui-meta ui-focus ui-r-md rounded px-1 font-medium text-primary underline-offset-2 outline-none hover:underline"
              >
                {allOn ? t("bringOver.selectNone") : t("bringOver.selectAll")}
              </button>
            </Tooltip>
          </div>
        )}
      </div>

      {loading && (
        <p role="status" className="ui-meta text-muted-foreground">
          {t("bringOver.loading", { name: sourceName })}
        </p>
      )}
      {error && (
        <div role="alert" className="ui-meta flex flex-wrap items-baseline gap-x-2 text-destructive">
          <span>{t("bringOver.error", { name: sourceName, error })}</span>
          <Tooltip content={t("bringOver.retryHelp", { name: sourceName })}>
            <button type="button" onClick={retry} className="ui-focus ui-r-md rounded px-1 font-medium underline underline-offset-2 outline-none">
              {t("bringOver.retry")}
            </button>
          </Tooltip>
        </div>
      )}
      {contents && groups.length === 0 && <p className="ui-meta text-muted-foreground">{t("bringOver.nothing", { name: sourceName })}</p>}
      {groups.length > 0 && (
        <div className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border">
          {groups.map((g) => (
            <GroupRow key={g.id} group={g} selected={selected} onToggleGroup={toggleGroup} onToggleKey={toggleKey} />
          ))}
        </div>
      )}
    </section>
  );
}
