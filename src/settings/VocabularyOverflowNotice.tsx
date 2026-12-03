import { X } from "lucide-react";
import { useConfigStore } from "../stores/configStore";
import { showToast } from "../stores/toastStore";
import { useT } from "../i18n";
import { MAX_TERMS_PER_LIST } from "../lib/vocabulary";
import { Button, Tooltip } from "../ui";

/** How many of the left-out terms the notice names; the rest are counted. */
const SHOWN = 8;

/**
 * Keys the config store may or may not have yet (a later change adds the moved count and its dismiss
 * action next to `vocabularyOverflow`). Read loosely so the notice works before and after that lands.
 */
interface MovedKeys {
  vocabularyMoved?: number;
  dismissVocabularyMoved?: () => void;
}

/**
 * The one-time notice after Deepgram keyterms moved into the Vocabulary: how many moved (they are now
 * used by the AI and by every engine that takes a word list) and, when some did not fit, which were
 * left out. Dismissing it forgets both for good. Nothing is shown when nothing moved.
 */
export function VocabularyOverflowNotice() {
  const t = useT("vocabulary");
  const overflow = useConfigStore((s) => s.vocabularyOverflow);
  const dismissOverflow = useConfigStore((s) => s.dismissVocabularyOverflow);
  const moved = useConfigStore((s) => (s as unknown as MovedKeys).vocabularyMoved) ?? 0;
  const dismissMoved = useConfigStore((s) => (s as unknown as MovedKeys).dismissVocabularyMoved);
  if (overflow.length === 0 && moved === 0) return null;

  const named = overflow.slice(0, SHOWN).join(", ");
  const rest = overflow.length - SHOWN;
  const terms = rest > 0 ? `${named}, ${t("overflow.andMore", { count: rest })}` : named;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(overflow.join("\n"));
      showToast(t("overflow.copied"), "success");
    } catch {
      showToast(t("overflow.copyFailed"), "error");
    }
  };

  const dismiss = () => {
    dismissMoved?.();
    dismissOverflow();
  };

  return (
    <div role="status" className="ui-raised flex items-start gap-3 rounded-lg p-3" data-testid="vocabulary-overflow">
      <div className="min-w-0 flex-1">
        <p className="ui-body font-medium">{moved > 0 ? t("overflow.movedTitle", { count: moved }) : t("overflow.title")}</p>
        {moved > 0 && <p className="ui-body text-muted-foreground">{t("overflow.movedBody")}</p>}
        {overflow.length > 0 && (
          <p className="ui-body text-muted-foreground">{t("overflow.body", { count: overflow.length, max: MAX_TERMS_PER_LIST, terms })}</p>
        )}
        <div className="mt-2 flex gap-2">
          {overflow.length > 0 && (
            <Tooltip content={t("overflow.copyHelp")}>
              <Button size="sm" variant="quiet" onClick={() => void copy()}>
                {t("overflow.copy")}
              </Button>
            </Tooltip>
          )}
          <Tooltip content={t("overflow.dismissHelp")}>
            <Button size="sm" variant="primary" onClick={dismiss}>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              {t("overflow.dismiss")}
            </Button>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}
