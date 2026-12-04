import type { ReactNode } from "react";
import type { GlossaryId } from "../help/glossary";
import { useT } from "../i18n";
import { cn } from "../lib/utils";
import { HelpTip } from "./HelpTip";

export interface TermProps {
  /** The glossary entry that explains it (src/help/glossary.ts). */
  id: GlossaryId;
  /** The words as they appear in the sentence ("WER"). Without them, the term's own name. */
  children?: ReactNode;
  /** What the "About ..." button is named after. Defaults to the term's full name. */
  label?: string;
  className?: string;
}

/**
 * A jargon word inside a sentence, followed by its help. `Term` draws nothing of its own except
 * the word: the help is a HelpTip, like everywhere else.
 */
export function Term({ id, children, label, className }: TermProps) {
  const t = useT("help");
  const name = t(`${id}.term`);
  return (
    <span className={cn("whitespace-nowrap", className)} data-term={id}>
      {children ?? name}
      <HelpTip term={id} label={label ?? name} className="-my-1 ml-0.5" />
    </span>
  );
}
