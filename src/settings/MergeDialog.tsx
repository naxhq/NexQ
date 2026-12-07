import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useT } from "../i18n";
import { useLanguage } from "../i18n";
import type { PersonInfo } from "../lib/types";
import { Button, Combobox, Dialog, type SelectOption } from "../ui";
import { PersonAvatar } from "./PersonAvatar";
import { labelOf } from "./peopleModel";

/** The dot before a name in the list: the person's color. */
function Dot({ color }: { color: string }) {
  return <span className="mt-0.5 block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />;
}

export interface MergeDialogProps {
  /** The person who goes away: their meetings and voice move to the one picked. */
  from: PersonInfo;
  /** Everyone who can be picked (not you, not `from`). */
  candidates: readonly PersonInfo[];
  onClose: () => void;
  onConfirm: (intoId: string) => void;
}

/** "Merge Erin into...": a searchable list of people, A to Z, and a sentence saying what moves before anything does. */
export function MergeDialog({ from, candidates, onClose, onConfirm }: MergeDialogProps) {
  const t = useT("audio");
  const lang = useLanguage();
  const [intoId, setIntoId] = useState<string | null>(null);
  const options: SelectOption[] = useMemo(() => {
    const collator = new Intl.Collator(lang, { sensitivity: "base", numeric: true });
    return [...candidates]
      .sort((a, b) => collator.compare(labelOf(a), labelOf(b)) || a.id.localeCompare(b.id))
      .map((p) => ({ value: p.id, label: labelOf(p), description: t("people.meetings", { count: p.meetings }), icon: <Dot color={p.color} /> }));
  }, [candidates, lang, t]);
  const into = candidates.find((p) => p.id === intoId) ?? null;
  const fromLabel = labelOf(from);

  return (
    <Dialog
      open
      onClose={onClose}
      title={t("people.merge", { name: fromLabel })}
      description={t("people.mergeHelp")}
      footer={
        <>
          <Button onClick={onClose}>{t("people.cancel")}</Button>
          <Button variant="primary" disabled={!into} onClick={() => into && onConfirm(into.id)}>
            {t("people.mergeConfirm")}
          </Button>
        </>
      }
    >
      {candidates.length === 0 ? (
        <p className="ui-meta text-muted-foreground">{t("people.mergeNone")}</p>
      ) : (
        <div data-testid="person-merge" className="space-y-3">
          <div>
            <span className="ui-meta mb-1 block text-muted-foreground">{t("people.mergeTitle")}</span>
            <Combobox value={intoId} onChange={setIntoId} label={t("people.mergeTitle")} placeholder={t("people.mergePick")} options={options} className="w-full" />
          </div>
          {into && (
            <div className="rounded-xl border border-border/60 bg-card/60 p-3" data-testid="merge-preview">
              <div className="flex items-center gap-2">
                <PersonAvatar color={from.color} label={fromLabel} />
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <PersonAvatar color={into.color} label={labelOf(into)} />
              </div>
              <p className="ui-body mt-2 text-foreground">
                {t("people.mergePreview", { from: fromLabel, into: labelOf(into), meetings: from.meetings, samples: from.positive_prints })}
              </p>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
