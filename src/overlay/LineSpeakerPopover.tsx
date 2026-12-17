// "Who said this line?": opened from a transcript line's speaker label (or its right-click menu).
// Picking a person asks what to move: only this line, or all lines of the person it is under now (what they say
// later too). A line with no person yet moves at once. The name box renames the person everywhere (as the label
// always did, or, when the name is another person already in the meeting, moves all their lines to that person)
// or gives the typed name to this line only; Undo puts the detected speaker back (for a line, or for the whole move).

import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { ArrowLeft, Undo2 } from "lucide-react";
import { useT } from "../i18n";
import { Button, Popover, Tooltip, TruncatedText, useFocusTrap } from "../ui";
import { speakerDisplayName } from "../lib/displayNames";
import {
  findPersonByName,
  giveLinesToPerson,
  joinPerson,
  lineKindOf,
  newManualPerson,
  peopleForKind,
  personKeyOfLine,
  speakerKeyOfLine,
  undoJoinPerson,
  undoLinesSpeaker,
  type LinePerson,
} from "../lib/lineSpeaker";
import { useSpeakerStore } from "../stores/speakerStore";
import { joinChain, resolveJoined, useTranscriptStore } from "../stores/transcriptStore";
import type { TranscriptSegment } from "../lib/types";

/** A button whose label holds a person's name: it wraps instead of growing past the popover. */
const WRAPS = "h-auto min-h-7 max-w-full shrink whitespace-normal py-1 text-left [overflow-wrap:anywhere]";

interface Props {
  open: boolean;
  onClose: () => void;
  anchorRef: RefObject<Element | null>;
  /** The line as shown (a bubble can hold several saved lines). */
  segment: TranscriptSegment;
  /** The segment ids behind the line. */
  ids: string[];
  /** The name the box starts with: the person's name as shown (without the "?" of a suggestion). */
  currentName: string;
  /** Rename this person on every line (not offered for a line without a person). */
  onRenameEverywhere?: (name: string) => void;
}

export function LineSpeakerPopover({ open, onClose, anchorRef, ...rest }: Props) {
  const t = useT("overlay");
  // While it is open the live transcript stops scrolling, so the line stays where the person is looking.
  useEffect(() => {
    if (!open) return;
    useTranscriptStore.getState().setSpeakerPopoverOpen(true);
    return () => useTranscriptStore.getState().setSpeakerPopoverOpen(false);
  }, [open]);
  return (
    <Popover open={open} onClose={onClose} anchorRef={anchorRef} label={t("lineSpeaker.title")} className="w-64">
      {/* Mounted only while open: it follows the speakers and the transcript, which a closed one must not. */}
      <Content onClose={onClose} {...rest} />
    </Popover>
  );
}

function Content({ onClose, segment, ids, currentName, onRenameEverywhere }: Omit<Props, "open" | "anchorRef">) {
  const t = useT("overlay");
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const speakers = useSpeakerStore((s) => s.speakers);
  const segments = useTranscriptStore((s) => s.segments);
  const overrides = useTranscriptStore((s) => s.speakerOverrides);
  const joinedDetected = useTranscriptStore((s) => s.joinedDetected);
  const joins = useTranscriptStore((s) => s.speakerJoins);
  const [name, setName] = useState(currentName);
  // The person picked in the list, while the question "only this line, or all lines?" is open.
  const [picked, setPicked] = useState<LinePerson | null>(null);
  const questionRef = useRef<HTMLParagraphElement | null>(null);
  const lastPickedKey = useRef<string | null>(null);
  useFocusTrap(boxRef, true, inputRef);
  // The name box starts selected, so typing replaces it.
  const selected = useRef(false);
  const setInput = (el: HTMLInputElement | null) => {
    inputRef.current = el;
    if (el && !selected.current) {
      selected.current = true;
      el.select();
    }
  };

  const kind = lineKindOf(segment);
  const currentKey = personKeyOfLine(segment);
  const shown = (p: Pick<LinePerson, "name" | "key">) => speakerDisplayName(p.name, t, p.key);
  const everyone = useMemo(() => (kind ? peopleForKind(kind, speakers, segments) : []), [kind, speakers, segments]);
  const others = everyone.filter((p) => p.key !== currentKey);

  const nameOf = (key: string | null, fallback: string) => {
    const person = key ? speakers[key] : undefined;
    return person ? speakerDisplayName(person.display_name, t, person.id) : fallback;
  };

  // A line with a correction of its own: Undo takes back this line, to whoever its person is shown as now.
  // A line shown through a join: Undo takes back that join, the last one when several follow each other. Any other
  // line of a person that others were joined into offers Undo for each of those, so the move can be found again.
  const moved = ids.map((id) => overrides[id]).find(Boolean);
  const joinedLine = moved ? undefined : ids.map((id) => joinedDetected[id]).find(Boolean);
  const chain = joinedLine ? joinChain(joinedLine, joins) : [];
  const lastJoin = chain[chain.length - 1];
  const undoableJoins = (lastJoin ? [lastJoin] : Object.values(joins).filter((j) => speakerKeyOfLine(j.to) === currentKey)).map((j) =>
    speakerKeyOfLine(j.from),
  );
  const backTo = moved
    ? nameOf(speakerKeyOfLine(resolveJoined(moved.detected, joins)), kind === "remote" ? speakerDisplayName("Them", t, "them") : "")
    : "";

  // The question replaces the list: the question gets the focus, and the person's button gets it back from Back.
  useEffect(() => {
    if (picked) questionRef.current?.focus({ preventScroll: true });
    else if (lastPickedKey.current) {
      boxRef.current?.querySelector<HTMLElement>(`[data-person-key="${CSS.escape(lastPickedKey.current)}"]`)?.focus({ preventScroll: true });
    }
  }, [picked]);

  if (!kind) return null;
  const typed = name.trim();

  const done = () => onClose();
  const pick = (person: LinePerson) => {
    // A line with a person asks what to move; one without has nothing to ask about.
    if (currentKey) {
      lastPickedKey.current = person.key;
      setPicked(person);
      return;
    }
    giveLinesToPerson(ids, person.to);
    done();
  };
  // The name typed is another person already in the meeting: Rename everywhere moves all lines to them (no double).
  const sameAsOther = (() => {
    const existing = typed ? findPersonByName(typed, everyone, shown) : null;
    return existing && existing.key !== currentKey ? existing : null;
  })();
  const renameAll = () => {
    if (!typed || !currentKey) return done();
    if (sameAsOther) joinPerson(currentKey, sameAsOther);
    else if (onRenameEverywhere) onRenameEverywhere(typed);
    done();
  };
  const onlyThisLine = () => {
    if (!typed) return done();
    const existing = findPersonByName(typed, everyone, shown);
    if (existing?.key === currentKey) return done();
    if (existing) giveLinesToPerson(ids, existing.to);
    else {
      const made = newManualPerson(kind, typed, speakers, segments);
      giveLinesToPerson(ids, made.to, made.person);
    }
    done();
  };
  const canRenameAll = !!currentKey && !!onRenameEverywhere;

  const shell = (children: ReactNode) => (
    <div
      ref={boxRef}
      className="flex flex-col gap-2.5 p-2.5"
      data-testid="line-speaker-popover"
      // It sits in the line's React tree: its clicks are its own, not a pick, a quick ask or the line's menu.
      data-no-transcript-select
      onContextMenu={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  );

  if (picked && currentKey) {
    const target = shown(picked);
    return shell(
      <>
        {/* It takes the focus: a screen reader says the question, and no button's help covers it. */}
        <p ref={questionRef} tabIndex={-1} className="ui-body font-semibold text-foreground outline-none [overflow-wrap:anywhere]">
          {t("lineSpeaker.moveTo", { name: target })}
        </p>
        <div className="flex flex-wrap gap-1.5">
          <Tooltip content={t("lineSpeaker.moveOnlyHelp", { target })}>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                giveLinesToPerson(ids, picked.to);
                done();
              }}
            >
              {t("lineSpeaker.onlyThisLine")}
            </Button>
          </Tooltip>
          <Tooltip content={t("lineSpeaker.moveAllHelp", { name: currentName, target })}>
            <Button
              size="sm"
              variant="quiet"
              className={WRAPS}
              onClick={() => {
                joinPerson(currentKey, picked);
                done();
              }}
            >
              {t("lineSpeaker.moveAll", { name: currentName })}
            </Button>
          </Tooltip>
        </div>
        <p className="ui-meta text-muted-foreground">{t("lineSpeaker.moveAllNote", { name: currentName })}</p>
        <Tooltip content={t("lineSpeaker.backHelp")}>
          <Button size="sm" variant="ghost" className="self-start" onClick={() => setPicked(null)}>
            <ArrowLeft className="h-3 w-3" aria-hidden="true" />
            {t("lineSpeaker.back")}
          </Button>
        </Tooltip>
      </>,
    );
  }

  return shell(
    <>
      {others.length > 0 && (
        <div>
          <p className="ui-meta mb-1.5 font-semibold text-muted-foreground">{t("lineSpeaker.onlyThisLineIs")}</p>
          <ul className="flex flex-wrap gap-1.5">
            {others.map((p) => (
              <li key={p.key} className="min-w-0 max-w-full">
                <Tooltip content={t(currentKey ? "lineSpeaker.pickHelp" : "lineSpeaker.pickHelpNow", { name: shown(p) })}>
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
      )}

      <form
        className="flex flex-col gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (canRenameAll) renameAll();
          else onlyThisLine();
        }}
      >
        <label className="flex flex-col gap-1">
          <span className="ui-meta font-semibold text-muted-foreground">{t("lineSpeaker.nameLabel")}</span>
          <input
            ref={setInput}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            className="ui-field ui-body ui-focus h-8 w-full rounded-lg border border-input px-2.5 text-foreground outline-none"
          />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {canRenameAll && (
            <Tooltip
              content={
                sameAsOther
                  ? t("lineSpeaker.renameAllJoinHelp", { name: currentName, target: shown(sameAsOther) })
                  : t("lineSpeaker.renameAllHelp", { name: currentName })
              }
            >
              <Button type="submit" size="sm" variant="primary" disabled={!typed}>
                {t("lineSpeaker.renameAll")}
              </Button>
            </Tooltip>
          )}
          <Tooltip content={t("lineSpeaker.onlyThisLineHelp")}>
            <Button
              type={canRenameAll ? "button" : "submit"}
              size="sm"
              variant={canRenameAll ? "quiet" : "primary"}
              disabled={!typed}
              onClick={canRenameAll ? onlyThisLine : undefined}
            >
              {t("lineSpeaker.onlyThisLine")}
            </Button>
          </Tooltip>
        </div>
        {canRenameAll && (
          <p className="ui-meta text-muted-foreground">
            {sameAsOther
              ? t("lineSpeaker.joinNote", { name: currentName, target: shown(sameAsOther) })
              : t("lineSpeaker.everywhereNote", { name: currentName })}
          </p>
        )}
      </form>

      {moved && (
        <Tooltip content={t("lineSpeaker.undoHelp")}>
          <Button
            size="sm"
            variant="ghost"
            className={`self-start ${WRAPS}`}
            onClick={() => {
              undoLinesSpeaker(ids);
              done();
            }}
          >
            <Undo2 className="h-3 w-3" aria-hidden="true" />
            {t("lineSpeaker.undo", { name: backTo })}
          </Button>
        </Tooltip>
      )}
      {undoableJoins.map((key) => (
        <Tooltip key={key} content={t("lineSpeaker.undoAllHelp", { name: nameOf(key, "") })}>
          <Button
            size="sm"
            variant="ghost"
            className={`self-start ${WRAPS}`}
            onClick={() => {
              undoJoinPerson(key);
              done();
            }}
          >
            <Undo2 className="h-3 w-3" aria-hidden="true" />
            {t("lineSpeaker.undoAll", { name: nameOf(key, "") })}
          </Button>
        </Tooltip>
      ))}
    </>,
  );
}
