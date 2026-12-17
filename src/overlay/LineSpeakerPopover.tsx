// "Who said this line?": opened from a transcript line's speaker label (or its right-click menu).
// One click on a person gives only this line to them; the name box renames the person everywhere (as the
// label always did) or gives the typed name to this line only; Undo puts the detected speaker back.

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Undo2 } from "lucide-react";
import { useT } from "../i18n";
import { Button, Popover, Tooltip, TruncatedText, useFocusTrap } from "../ui";
import { speakerDisplayName } from "../lib/displayNames";
import { remoteSpeakerId } from "../lib/speakerLabels";
import {
  findPersonByName,
  giveLinesToPerson,
  lineKindOf,
  newManualPerson,
  peopleForKind,
  personKeyOfLine,
  undoLinesSpeaker,
  type LinePerson,
} from "../lib/lineSpeaker";
import { useSpeakerStore } from "../stores/speakerStore";
import { useTranscriptStore } from "../stores/transcriptStore";
import type { TranscriptSegment } from "../lib/types";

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
  const [name, setName] = useState(currentName);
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

  const moved = ids.map((id) => overrides[id]).find(Boolean);
  const backTo = (() => {
    if (!moved) return "";
    const tag = moved.detected.speaker_tag;
    const key = kind === "remote" ? (tag ? remoteSpeakerId(tag) : null) : moved.detected.speaker_id;
    const person = key ? speakers[key] : undefined;
    if (person) return speakerDisplayName(person.display_name, t, person.id);
    return kind === "remote" ? speakerDisplayName("Them", t, "them") : "";
  })();

  if (!kind) return null;
  const typed = name.trim();

  const done = () => onClose();
  const pick = (person: LinePerson) => {
    giveLinesToPerson(ids, person.to);
    done();
  };
  const renameAll = () => {
    if (typed && currentKey && onRenameEverywhere) onRenameEverywhere(typed);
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

  return (
    <div
      ref={boxRef}
      className="flex flex-col gap-2.5 p-2.5"
      data-testid="line-speaker-popover"
      // It sits in the line's React tree: its clicks are its own, not a pick, a quick ask or the line's menu.
      data-no-transcript-select
      onContextMenu={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {others.length > 0 && (
        <div>
          <p className="ui-meta mb-1.5 font-semibold text-muted-foreground">{t("lineSpeaker.onlyThisLineIs")}</p>
          <ul className="flex flex-wrap gap-1.5">
            {others.map((p) => (
              <li key={p.key} className="min-w-0 max-w-full">
                <Tooltip content={t("lineSpeaker.pickHelp", { name: shown(p) })}>
                  <button
                    type="button"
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
            <Tooltip content={t("lineSpeaker.renameAllHelp", { name: currentName })}>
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
        {canRenameAll && <p className="ui-meta text-muted-foreground">{t("lineSpeaker.everywhereNote", { name: currentName })}</p>}
      </form>

      {moved && (
        <Tooltip content={t("lineSpeaker.undoHelp")}>
          <Button
            size="sm"
            variant="ghost"
            className="self-start"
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
    </div>
  );
}
