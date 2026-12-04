/**
 * The Library's talking points block: the panel's shared section and rows (a note's name, its size and whether
 * the AI draws on it), "New note", and the full editor in its own dialog. Found by file name by
 * `src/workspace/slots.ts`; the full editor is the same component the slot also finds.
 */
import { useEffect, useState } from "react";
import { ListChecks, Plus, StickyNote } from "lucide-react";
import { useTalkingPointsStore } from "../stores/talkingPointsStore";
import { ConfirmDialog, type MenuItemSpec } from "../ui";
import { PanelAction, PanelSection } from "../workspace/PanelSection";
import { PanelEmpty, PanelList, PanelRow, ShowAllDialog } from "../workspace/PanelRow";
import type { KindLook } from "../workspace/libraryKinds";
import type { TalkingPoint } from "../lib/types";
import { countWords } from "./doc/model";
import { TalkingPointsDialog } from "./TalkingPointsDialog";
import { useT } from "../i18n";
import { DEFAULT_NOTE_TITLE, noteDisplayTitle } from "./noteTitle";
import "./talkingPoints.css";
import { TruncatedText } from "../ui/TruncatedText";

export function TalkingPointsSection({ workspaceId }: { workspaceId: string }) {
  const t = useT("talkingPoints");
  const noteLook: KindLook = { word: t("section.kind"), Icon: StickyNote, text: "text-muted-foreground", tile: "bg-muted" };
  const notes = useTalkingPointsStore((s) => s.byWorkspace[workspaceId]);
  const loadError = useTalkingPointsStore((s) => s.loadError[workspaceId]);
  // `id` is the note the editor opens on (null: the first).
  const [editor, setEditor] = useState<{ id: string | null } | null>(null);
  const [deleting, setDeleting] = useState<TalkingPoint | null>(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    void useTalkingPointsStore.getState().load(workspaceId);
    setEditor(null);
    setDeleting(null);
    setShowAll(false);
  }, [workspaceId]);

  const create = async () => {
    // "Untitled note" is the name stored for a note nobody named yet; the editor shows it as a placeholder
    const p = await useTalkingPointsStore.getState().create(workspaceId, { title: DEFAULT_NOTE_TITLE });
    if (p) setEditor({ id: p.id });
  };
  const list = notes ?? [];

  /** From the "Show all" dialog a choice first closes it: one dialog at a time keeps focus where it belongs. */
  const row = (n: TalkingPoint, fromDialog: boolean) => {
    const go = (next: () => void) => () => {
      if (fromDialog) setShowAll(false);
      next();
    };
    const words = countWords(n.plain_text);
    const items: MenuItemSpec[] = [
      { id: "open", label: t("section.open"), onSelect: go(() => setEditor({ id: n.id })) },
      { id: "context", label: t("section.useAsContext"), checked: n.in_context, onSelect: () => void useTalkingPointsStore.getState().setInContext(n.id, !n.in_context) },
      { id: "dup", label: t("section.duplicate"), onSelect: () => void useTalkingPointsStore.getState().duplicate(n.id) },
      { id: "del", label: t("section.delete"), danger: true, separatorBefore: true, onSelect: go(() => setDeleting(n)) },
    ];
    return (
      <PanelRow
        key={n.id}
        look={noteLook}
        title={noteDisplayTitle(n.title, t)}
        openLabel={noteDisplayTitle(n.title, t)}
        onOpen={go(() => setEditor({ id: n.id }))}
        menuLabel={t("section.actionsFor", { title: noteDisplayTitle(n.title, t) })}
        menuItems={items}
        meta={
          <>
            <span className="shrink-0 font-medium">{t("section.kind")}</span>
            <span className="sr-only">. </span>
            <span className="shrink-0">{t("words", { count: words })}</span>
            {n.in_context && <TruncatedText text={t("section.aiContext")} className="min-w-0 font-medium text-foreground" />}
          </>
        }
      />
    );
  };

  return (
    <PanelSection
      id="talking-points"
      icon={ListChecks}
      title={t("section.title")}
      count={list.length}
      info={t("section.info")}
      infoLabel={t("section.infoLabel")}
      action={<PanelAction label={t("section.newNote")} icon={Plus} onClick={() => void create()} />}
    >
      {loadError && !notes && (
        <p role="alert" className="ui-meta text-destructive">
          {t("section.loadFailed", { error: loadError })}
        </p>
      )}
      {notes && list.length === 0 && <PanelEmpty>{t("section.none")}</PanelEmpty>}
      {list.length > 0 && (
        <PanelList label={t("section.notes")} noun={t("section.noun")} count={list.length} onShowAll={() => setShowAll(true)}>
          {list.map((n) => row(n, false))}
        </PanelList>
      )}
      <ShowAllDialog
        open={showAll}
        onClose={() => setShowAll(false)}
        title={t("section.title")}
        noun={t("section.noun")}
        items={list}
        keyOf={(n) => n.id}
        textOf={(n) => `${n.title} ${n.plain_text}`}
        renderRow={(n) => row(n, true)}
      />
      {/* the editor needs room: a dialog of its own, with the list beside the writing surface */}
      <TalkingPointsDialog key={editor?.id ?? "first"} open={editor !== null} onClose={() => setEditor(null)} workspaceId={workspaceId} initialId={editor?.id ?? null} />
      <ConfirmDialog
        open={deleting !== null}
        title={deleting ? t("delete.title", { title: noteDisplayTitle(deleting.title, t) }) : t("delete.titleFallback")}
        body={t("delete.body")}
        confirmLabel={t("delete.confirm")}
        tone="danger"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const n = deleting;
          setDeleting(null);
          if (n) void useTalkingPointsStore.getState().remove(n.id);
        }}
      />
    </PanelSection>
  );
}

export default TalkingPointsSection;
