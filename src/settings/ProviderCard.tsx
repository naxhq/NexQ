import type { ReactNode } from "react";
import { useT } from "../i18n";
import { Tooltip } from "../ui";
import { TruncatedText } from "../ui/TruncatedText";

/**
 * Shared card of the AI provider settings. Three separate things, shown three
 * different ways so they are never mistaken for one another:
 *  - in use: the provider NexQ answers with (filled "In use" pill, primary border);
 *  - viewing: the card whose details are open (quiet outline ring only);
 *  - status: whether the provider is ready (one dot and one word).
 */

/** Color carries the state: green ok, amber needs the user, neutral absent. */
export type StatusTone = "ok" | "warn" | "neutral" | "checking";

export const STATUS_DOT_CLASS: Record<StatusTone, string> = {
  ok: "bg-success",
  warn: "bg-warning",
  neutral: "bg-muted-foreground/40",
  checking: "bg-muted-foreground/40 animate-pulse",
};

interface ProviderCardProps {
  name: string;
  icon: ReactNode;
  /** Secondary text under the name (not a status). */
  detail?: string;
  /** The one status word of the card and its tone. */
  status: { label: string; tone: StatusTone };
  inUse: boolean;
  viewing: boolean;
  onClick: () => void;
  /** Optional override for the accessible name of the card. */
  ariaLabel?: string;
  /** Hover help: what picking this card does. */
  help?: ReactNode;
  dotTestId?: string;
  dotState?: string;
}

export function InUsePill() {
  const t = useT("settings-llm");
  return (
    <span className="ml-auto shrink-0 rounded-full bg-primary px-1.5 py-0.5 text-meta font-semibold text-primary-foreground">
      {t("providerCard.inUse")}
    </span>
  );
}

export function ProviderCard({
  name,
  icon,
  detail,
  status,
  inUse,
  viewing,
  onClick,
  ariaLabel,
  help,
  dotTestId,
  dotState,
}: ProviderCardProps) {
  const t = useT("settings-llm");
  // Keep the visible words in reading order. Only inactive cards need an extra spoken status.
  const cardLabel = inUse
    ? [name, t("providerCard.ariaInUse"), detail, status.label.toLowerCase()].filter(Boolean).join(", ")
    : t("providerCard.aria", {
        name: detail ? `${name}, ${detail}` : name,
        status: status.label.toLowerCase(),
        use: t("providerCard.ariaNotInUse"),
      });
  const card = (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={viewing}
      aria-label={ariaLabel ?? cardLabel}
      className={`relative flex flex-col items-start rounded-xl border p-3 text-left transition-all duration-150 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
        inUse
          ? "border-primary bg-primary/10"
          : "border-border/50 hover:border-border hover:bg-accent/50"
      } ${viewing ? "ring-2 ring-foreground/25 ring-offset-1 ring-offset-card" : ""}`}
    >
      <div className="flex w-full min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
        {icon}
        <TruncatedText text={name} className="min-w-0 text-xs font-medium" />
        {" "}
        {inUse && <InUsePill />}
      </div>
      {" "}
      {detail && (
        <TruncatedText text={detail} lines={2} className="mt-0.5 text-meta text-muted-foreground" />
      )}
      {" "}
      <span className="mt-1.5 flex w-full items-center gap-1.5 text-meta text-muted-foreground">
        <span
          data-testid={dotTestId}
          data-state={dotState}
          aria-hidden="true"
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT_CLASS[status.tone]}`}
        />
        <span className="min-w-0 break-words">{status.label}</span>
      </span>
    </button>
  );
  return help ? <Tooltip content={help}>{card}</Tooltip> : card;
}
