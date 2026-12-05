import { askerDisplayName, useAsker } from "../lib/questionAsker";
import { useT } from "../i18n";
import { Tooltip } from "../ui/Tooltip";
import { TruncatedText } from "../ui/TruncatedText";
import { ActionTip } from "./ActionTip";

/** The person's own color, else a quiet neutral. */
const dotColor = (color?: string) => color ?? "hsl(var(--muted-foreground))";

/**
 * "Alice asked" above a question card, with the person's color dot. Nothing for a side with one unnamed
 * voice (see `questionAsker.ts`). The name follows the speaker store, so renaming the speaker (or a
 * speaker-memory match) changes it here at once.
 */
export function AskedBy({ speakerKey }: { speakerKey?: string | null }) {
  const t = useT("overlay");
  const asker = useAsker(speakerKey);
  if (!asker) return null;
  const label = t("questions.askedBy", { name: askerDisplayName(asker, t) });
  return (
    <div className="mb-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" data-testid="question-asker">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: dotColor(asker.color) }} aria-hidden="true" />
      <TruncatedText
        text={label}
        className="min-w-0 font-medium"
        tip={<ActionTip name={t("questions.askerTitle")} help={t("questions.help.asker")} />}
      />
    </div>
  );
}

/** A small color dot for a row of the older questions: the hover says who asked (the row has no room for a name). */
export function AskerDot({ speakerKey }: { speakerKey?: string | null }) {
  const t = useT("overlay");
  const asker = useAsker(speakerKey);
  if (!asker) return null;
  const label = t("questions.askedBy", { name: askerDisplayName(asker, t) });
  return (
    <Tooltip content={<ActionTip name={label} help={t("questions.help.asker")} />}>
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: dotColor(asker.color) }} role="img" aria-label={label} />
    </Tooltip>
  );
}
