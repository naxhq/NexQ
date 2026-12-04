import { useEffect, useRef, useState } from "react";
import { GripVertical, MoreHorizontal, Sparkles } from "lucide-react";
import type { TalkingPoint } from "../lib/types";
import { Menu, Tooltip, type MenuItemSpec } from "../ui";
import { useT } from "../i18n";
import { noteDisplayTitle } from "./noteTitle";
import { TipBody } from "./TipBody";
import { cn } from "../lib/utils";
import { countWords } from "./doc/model";
import { dropIndex, moveItem } from "./reorder";
import { TruncatedText } from "../ui/TruncatedText";

interface Props {
  notes: readonly TalkingPoint[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onReorder: (ids: string[]) => void;
  onDuplicate: (id: string) => void;
  onCopy: (id: string) => void;
  onDelete: (id: string) => void;
  /** false while the list is filtered or sorted: a position in a part (or in another order) means nothing. */
  reorderable?: boolean;
}

interface Drag {
  id: string;
  from: number;
  target: number;
  dy: number;
  startY: number;
}

/**
 * The notes of a workspace. Drag the grip with pointer events (no HTML5 drag and
 * drop), or focus it and press Alt with an arrow key; the menu has Move up and
 * Move down too, so nothing needs a pointer.
 */
export function NoteList({ notes, selectedId, onSelect, onReorder, onDuplicate, onCopy, onDelete, reorderable = true }: Props) {
  const t = useT("talkingPoints");
  const rows = useRef(new Map<string, HTMLLIElement>());
  const grips = useRef(new Map<string, HTMLButtonElement>());
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const [said, setSaid] = useState("");

  const ids = notes.map((n) => n.id);

  const move = (id: string, delta: -1 | 1) => {
    const from = ids.indexOf(id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= ids.length) return;
    onReorder(moveItem(ids, from, to));
    setSaid(t("list.movedTo", { title: noteDisplayTitle(notes[from].title, t), position: to + 1, total: ids.length }));
    // keep focus on the grip of the moved row once it re-rendered
    requestAnimationFrame(() => grips.current.get(id)?.focus());
  };

  const onGripKey = (e: React.KeyboardEvent, id: string) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      move(id, -1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      move(id, 1);
    }
  };

  const onGripDown = (e: React.PointerEvent<HTMLButtonElement>, id: string) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const d: Drag = { id, from: ids.indexOf(id), target: ids.indexOf(id), dy: 0, startY: e.clientY };
    dragRef.current = d;
    setDrag(d);
  };

  const onGripMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const mids = ids.map((id) => {
      const r = rows.current.get(id)?.getBoundingClientRect();
      return r ? r.top + r.height / 2 : 0;
    });
    // the dragged row's own midpoint follows the pointer
    const target = dropIndex(mids, d.from, e.clientY);
    const next = { ...d, dy: e.clientY - d.startY, target };
    dragRef.current = next;
    setDrag(next);
  };

  const finish = (commit: boolean) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (commit && d && d.target !== d.from) {
      onReorder(moveItem(ids, d.from, d.target));
      setSaid(t("list.movedTo", { title: noteDisplayTitle(notes[d.from].title, t), position: d.target + 1, total: ids.length }));
    }
  };

  useEffect(() => {
    if (!drag) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // cancels the drag only: the dialog around the list stays open
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.id]);

  return (
    <>
      <ul role="list" aria-label={t("list.notes")} className="relative space-y-0.5">
        {notes.map((n, i) => {
          const selected = n.id === selectedId;
          const dragging = drag?.id === n.id;
          const words = countWords(n.plain_text);
          const items: MenuItemSpec[] = [
            { id: "dup", label: t("list.duplicate"), onSelect: () => onDuplicate(n.id) },
            { id: "copy", label: t("list.copyToWorkspace"), onSelect: () => onCopy(n.id) },
            // a position only means something in the manual order, and not while the list is filtered
            ...(reorderable
              ? [
                  { id: "up", label: t("list.moveUp"), disabled: i === 0, separatorBefore: true, onSelect: () => move(n.id, -1) },
                  { id: "down", label: t("list.moveDown"), disabled: i === notes.length - 1, onSelect: () => move(n.id, 1) },
                ]
              : []),
            { id: "del", label: t("list.delete"), danger: true, separatorBefore: true, onSelect: () => onDelete(n.id) },
          ];
          // the row the drag would drop on gets a line above or below it
          const showLine = drag && drag.target === i && drag.from !== i;
          const lineBelow = drag ? drag.target > drag.from : false;
          return (
            <li
              key={n.id}
              ref={(el) => {
                if (el) rows.current.set(n.id, el);
                else rows.current.delete(n.id);
              }}
              data-note-id={n.id}
              className={cn(
                "group relative flex items-center rounded-lg transition-colors",
                selected ? "bg-accent" : "hover:bg-accent/50",
                dragging && "z-10 bg-accent opacity-80 shadow-md",
              )}
              style={dragging ? { transform: `translateY(${drag!.dy}px)`, transition: "none" } : undefined}
            >
              {showLine && (
                <span
                  aria-hidden
                  className={cn("pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-primary", lineBelow ? "-bottom-px" : "-top-px")}
                />
              )}
              {selected && <span aria-hidden className="pointer-events-none absolute bottom-2 left-0 top-2 w-0.5 rounded-full bg-primary" />}
              {reorderable && (
                <Tooltip content={<TipBody name={t("list.reorderName")} help={t("help.reorder")} />}>
                <button
                  ref={(el) => {
                    if (el) grips.current.set(n.id, el);
                    else grips.current.delete(n.id);
                  }}
                  type="button"
                  aria-label={t("list.reorder", { title: noteDisplayTitle(n.title, t) })}
                  onPointerDown={(e) => onGripDown(e, n.id)}
                  onPointerMove={onGripMove}
                  onPointerUp={() => finish(true)}
                  onPointerCancel={() => finish(false)}
                  onKeyDown={(e) => onGripKey(e, n.id)}
                  className={cn(
                    "absolute inset-y-0 left-0 z-10 inline-flex w-4 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground outline-none transition-opacity duration-150 hover:text-foreground focus-visible:text-foreground focus-visible:opacity-100 ui-focus ui-r-md active:cursor-grabbing",
                    // shown on hover or focus; where there is no hover (touch) it stays, faint
                    "opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-60",
                    dragging && "opacity-100",
                  )}
                >
                  <GripVertical className="h-4 w-4" aria-hidden />
                </button>
                </Tooltip>
              )}
              <button
                type="button"
                aria-current={selected ? "true" : undefined}
                onClick={() => onSelect(n.id)}
                className="min-w-0 flex-1 rounded-md py-2 pl-4 pr-1 text-left outline-none ui-focus ui-r-md"
              >
                <TruncatedText text={noteDisplayTitle(n.title, t)} className={cn("ui-body block", selected &&"font-semibold")} />
                <span className="ui-meta flex items-center gap-2 text-muted-foreground">
                  <span className="shrink-0">{t("words", { count: words })}</span>
                  {n.in_context && (
                    <span className="inline-flex min-w-0 items-center gap-1 font-medium text-primary-text">
                      <Sparkles className="h-3 w-3 shrink-0" aria-hidden />
                      <TruncatedText text={t("list.aiContext")} />
                    </span>
                  )}
                </span>
              </button>
              <Menu
                label={t("list.actionsFor", { title: noteDisplayTitle(n.title, t) })}
                align="end"
                items={items}
                renderTrigger={(props) => (
                  <Tooltip content={<TipBody name={t("list.actionsFor", { title: noteDisplayTitle(n.title, t) })} help={t("help.rowActions")} />}>
                    <button
                      {...props}
                      type="button"
                      aria-label={t("list.actionsFor", { title: noteDisplayTitle(n.title, t) })}
                      className="mr-1.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-background/70 hover:text-foreground ui-focus ui-r-md"
                    >
                      <MoreHorizontal className="h-4 w-4" aria-hidden />
                    </button>
                  </Tooltip>
                )}
              />
            </li>
          );
        })}
      </ul>
      <p className="sr-only" role="status" aria-live="polite">
        {said}
      </p>
    </>
  );
}
