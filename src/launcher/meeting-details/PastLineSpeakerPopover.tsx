// "Who said this line?" for a SAVED meeting: opened from the speaker label of a line (or its right-click menu).
// Picking a person asks what to give them: only this line, or all lines of the speaker the line is under now
// (a line with no speaker of its own: all lines without one). Nothing is rewritten: the lines get an edit like
// any other, so the whole move is one step of Undo. The live meeting has its own (overlay/LineSpeakerPopover.tsx).

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ArrowLeft, Pencil } from "lucide-react";
import { useT } from "../../i18n";
import { Button, Popover, Tooltip, TruncatedText, useFocusTrap } from "../../ui";
import { speakerDisplayName } from "../../lib/displayNames";
import type { MovePerson } from "../../lib/pastLineSpeaker";

/** A button whose label holds a person's name: it wraps instead of growing past the popover. */
const WRAPS = "h-auto min-h-7 max-w-full shrink whitespace-normal py-1 text-left [overflow-wrap:anywhere]";

export interface PastLineSpeakerPopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef: RefObject<Element | null>;
  /** The people of the meeting the line can go to (not the one it is under now). */
  people: MovePerson[];
  /** The person the line is under now (null: it has no speaker of its own). */
  currentKey: string | null;
  /** The name the line is shown under now. */
  currentName: string;
  /** How many lines the person has now (the lines without a speaker, when the line has none). */
  totalCount: number;
  /** How many lines the row shown holds (a row can merge several saved lines). */
  rowCount: number;
  onMoveRow: (target: string) => void;
  onMoveAll: (target: string) => void;
  /** Renames the person on every line (offered when the line has a person to rename). */
  onRename?: () => void;
}

export function PastLineSpeakerPopover({ open, onClose, anchorRef, ...rest }: PastLineSpeakerPopoverProps) {
  const t = useT("meetingTranscript");
  return (
    <Popover open={open} onClose={onClose} anchorRef={anchorRef} label={t("pastSpeaker.title")} className="w-64">
      {/* Mounted only while open: it starts over every time. */}
      <Content onClose={onClose} {...rest} />
    </Popover>
  );
}

function Content({
  onClose,
  people,
  currentKey,
  currentName,
  totalCount,
  rowCount,
  onMoveRow,
  onMoveAll,
  onRename,
}: Omit<PastLineSpeakerPopoverProps, "open" | "anchorRef">) {
  const t = useT("meetingTranscript");
  const boxRef = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLParagraphElement | null>(null);
  const lastPickedKey = useRef<string | null>(null);
  // The person picked in the list, while the question "only this line, or all lines?" is open.
  const [picked, setPicked] = useState<MovePerson | null>(null);
  useFocusTrap(boxRef, true);

  const shown = (p: Pick<MovePerson, "name" | "key">) => speakerDisplayName(p.name, t, p.key);

  // The question replaces the list: the question gets the focus, and the person's button gets it back from Back.
  useEffect(() => {
    if (picked) questionRef.current?.focus({ preventScroll: true });
    else if (lastPickedKey.current) {
      boxRef.current?.querySelector<HTMLElement>(`[data-person-key="${CSS.escape(lastPickedKey.current)}"]`)?.focus({ preventScroll: true });
    }
  }, [picked]);

  const done = () => onClose();
  // When the line is all that the speaker has, there is nothing to ask about.
  const nothingToAsk = totalCount <= rowCount;
  const pick = (person: MovePerson) => {
    if (nothingToAsk) {
      onMoveRow(person.key);
      done();
      return;
    }
    lastPickedKey.current = person.key;
    setPicked(person);
  };

  const shell = (children: ReactNode) => (
    <div
      ref={boxRef}
      className="flex flex-col gap-2.5 p-2.5"
      data-testid="past-line-speaker-popover"
      // It sits in the line's React tree: its clicks are its own, not a pick, a seek or the line's menu.
      data-no-transcript-select
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  );

  if (picked) {
    const target = shown(picked);
    const none = currentKey === null;
    return shell(
      <>
        {/* It takes the focus: a screen reader says the question, and no button's help covers it. */}
        <p ref={questionRef} tabIndex={-1} className="ui-body font-semibold text-foreground outline-none [overflow-wrap:anywhere]">
          {t("pastSpeaker.moveTo", { name: target })}
        </p>
        <div className="flex flex-wrap gap-1.5">
          <Tooltip content={t("pastSpeaker.onlyHelp", { target })}>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                onMoveRow(picked.key);
                done();
              }}
            >
              {t("pastSpeaker.onlyThisLine")}
            </Button>
          </Tooltip>
          <Tooltip
            content={
              none
                ? t("pastSpeaker.allNoneHelp", { count: totalCount, target })
                : t("pastSpeaker.allHelp", { count: totalCount, name: currentName, target })
            }
          >
            <Button
              size="sm"
              variant="quiet"
              className={WRAPS}
              onClick={() => {
                onMoveAll(picked.key);
                done();
              }}
            >
              {none ? t("pastSpeaker.allNone", { count: totalCount }) : t("pastSpeaker.all", { name: currentName, count: totalCount })}
            </Button>
          </Tooltip>
        </div>
        <p className="ui-meta text-muted-foreground">{t("pastSpeaker.undoNote")}</p>
        <Tooltip content={t("pastSpeaker.backHelp")}>
          <Button size="sm" variant="ghost" className="self-start" onClick={() => setPicked(null)}>
            <ArrowLeft className="h-3 w-3" aria-hidden="true" />
            {t("pastSpeaker.back")}
          </Button>
        </Tooltip>
      </>,
    );
  }

  return shell(
    <>
      {people.length > 0 ? (
        <div>
          <p className="ui-meta mb-1.5 font-semibold text-muted-foreground">{t("pastSpeaker.moveToList")}</p>
          <ul className="flex flex-wrap gap-1.5">
            {people.map((p) => (
              <li key={p.key} className="min-w-0 max-w-full">
                <Tooltip content={t(nothingToAsk ? "pastSpeaker.pickHelpNow" : "pastSpeaker.pickHelp", { name: shown(p) })}>
                  <button
                    type="button"
                    data-person-key={p.key}
                    onClick={() => pick(p)}
                    className="ui-body ui-focus ui-r-md inline-flex h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-md border border-border/50 px-2 text-foreground transition-colors hover:bg-accent"
                  >
                    <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
                    <TruncatedText text={shown(p)} bare className="min-w-0" />
                  </button>
                </Tooltip>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="ui-meta text-muted-foreground">{t("pastSpeaker.noOthers")}</p>
      )}
      {onRename && (
        <Tooltip content={t("pastSpeaker.renameHelp", { name: currentName })}>
          <Button
            size="sm"
            variant="ghost"
            className={`self-start ${WRAPS}`}
            onClick={() => {
              done();
              onRename();
            }}
          >
            <Pencil className="h-3 w-3" aria-hidden="true" />
            {t("pastSpeaker.rename", { name: currentName })}
          </Button>
        </Tooltip>
      )}
    </>,
  );
}
