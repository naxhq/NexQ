// "John?" on a live speaker: speaker memory heard a voice close to a person you named before, but not
// close enough to be sure. One click says yes (the speaker is John) or no (it is not offered again).

import { Check, X } from "lucide-react";
import { useT } from "../i18n";
import { Tooltip } from "../ui";
import { TruncatedText } from "../ui/TruncatedText";
import { useSpeakerStore } from "../stores/speakerStore";
import type { LivePersonRef } from "../lib/types";

/** What a person is called on screen: the user's own voice follows the interface language. */
export function usePersonName(person: Pick<LivePersonRef, "name" | "is_self">): string {
  const t = useT("audio");
  return person.is_self ? t("party.you") : person.name;
}

interface LiveSuggestionProps {
  speakerId: string;
  suggestion: LivePersonRef;
  /** Show "John?" before the buttons (the card that asks the question says it already). */
  showName?: boolean;
}

export function LiveSuggestion({ speakerId, suggestion, showName = true }: LiveSuggestionProps) {
  const t = useT("overlay");
  const name = usePersonName(suggestion);
  const confirmSuggestion = useSpeakerStore((s) => s.confirmSuggestion);
  const rejectSuggestion = useSpeakerStore((s) => s.rejectSuggestion);
  return (
    <span className="inline-flex min-w-0 items-center gap-1" data-testid="live-suggestion-row">
      {showName && (
        <Tooltip content={t("liveNames.maybeHelp", { name })}>
          <span className="min-w-0 text-xs font-semibold" style={{ color: suggestion.color }}>
            <TruncatedText text={t("liveNames.maybe", { name })} className="block" />
          </span>
        </Tooltip>
      )}
      <Tooltip content={t("liveNames.yes", { name })}>
        <button
          type="button"
          onClick={() => confirmSuggestion(speakerId)}
          className="ui-focus shrink-0 cursor-pointer rounded p-0.5 text-success hover:bg-success/10"
          aria-label={t("liveNames.yes", { name })}
        >
          <Check className="h-3.5 w-3.5" />
        </button>
      </Tooltip>
      <Tooltip content={t("liveNames.no", { name })}>
        <button
          type="button"
          onClick={() => rejectSuggestion(speakerId)}
          className="ui-focus shrink-0 cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-secondary"
          aria-label={t("liveNames.no", { name })}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </Tooltip>
    </span>
  );
}
