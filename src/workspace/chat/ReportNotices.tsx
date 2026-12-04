import { Info } from "lucide-react";
import { useT } from "../../i18n";
import { noticeCode, noticeText, type Notice } from "../../lib/codedText";

/**
 * The notes a context report carries ("Still indexing 312 of 540", "Earlier messages condensed",
 * a small window). They sit with the answer and before asking, and never go away behind an action.
 */
export function ReportNotices({ notices, className }: { notices: Notice[] | null | undefined; className?: string }) {
  const t = useT("chat");
  const list = Array.isArray(notices) ? notices.map(noticeText).filter((n) => n.trim()) : [];
  if (list.length === 0) return null;
  return (
    <ul aria-label={t("notices.label")} className={className ?? "mt-2 space-y-0.5"}>
      {list.map((n) => (
        <li key={n} className="ui-meta flex items-start gap-1.5 text-muted-foreground">
          <Info className="mt-[0.2em] h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{n}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The note that a session "already holds" the stable part is about how the answer was sent, not about
 * what it says: it belongs in the Context panel only, never under every answer or in the composer.
 */
export function withoutSessionNote(notices: Notice[] | null | undefined): Notice[] {
  // a report saved before notes had codes carries the English sentence
  return Array.isArray(notices) ? notices.filter((n) => noticeCode(n) !== "chat.noteSessionHolds" && !(typeof n === "string" && /already holds/i.test(n))) : [];
}
