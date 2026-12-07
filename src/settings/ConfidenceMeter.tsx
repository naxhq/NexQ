import type { ReactNode } from "react";
import { useFormat } from "../i18n/format";
import { useT } from "../i18n";
import { cn } from "../lib/utils";
import type { PersonInfo } from "../lib/types";
import { BubbleText, BubbleTitle, HelpTip, Tooltip } from "../ui";
import { confidenceOf } from "./peopleModel";

type Parts = Pick<PersonInfo, "confidence" | "confidence_parts" | "is_self" | "color">;

const NO_PARTS = { samples: 0, seconds: 0, agreement: null } as const;

/** The three numbers behind the confidence, as text. */
export function ConfidenceNumbers({ person, className }: { person: Pick<PersonInfo, "confidence_parts">; className?: string }) {
  const t = useT("audio");
  const f = useFormat();
  const parts = person.confidence_parts ?? NO_PARTS;
  return (
    <ul className={className}>
      <li>{t("people.partSamples", { count: parts.samples })}</li>
      <li>{t("people.partSeconds", { time: f.duration(parts.seconds) })}</li>
      <li>{parts.agreement === null ? t("people.partAgreementNone") : t("people.partAgreement", { pct: f.percent(parts.agreement / 100) })}</li>
    </ul>
  );
}

/**
 * What the number is made of and how to raise it: one text, shown in a hover bubble or a help tip.
 * `withNumbers` adds the person's own samples, seconds and agreement (the dialog shows them itself).
 */
export function ConfidenceExplained({ person, withNumbers = true, withTitle = false }: { person: Parts; withNumbers?: boolean; withTitle?: boolean }): ReactNode {
  const t = useT("audio");
  const f = useFormat();
  return (
    <>
      {withTitle && <BubbleTitle>{t("people.confidenceNow", { pct: f.percent(confidenceOf(person) / 100) })}</BubbleTitle>}
      <BubbleText>{t("people.confidenceHow")}</BubbleText>
      {withNumbers && <ConfidenceNumbers person={person} className="mt-1.5 space-y-0.5 tabular-nums" />}
      <BubbleText muted>{person.is_self ? t("people.confidenceRaiseSelf") : t("people.confidenceRaise")}</BubbleText>
    </>
  );
}

/**
 * How reliably NexQ recognizes a voice, from 0 to 100: a track you can see, a fill in the person's color
 * and the number as text. With `help="hover"` the one explanation sits on the meter itself (hover or
 * keyboard focus); with "none" the caller has its own help tip beside it.
 */
export function ConfidenceMeter({ person, help = "hover", className }: { person: Parts; help?: "hover" | "none"; className?: string }) {
  const t = useT("audio");
  const f = useFormat();
  const value = confidenceOf(person);
  const text = f.percent(value / 100);
  const meter = (
    <div
      role="meter"
      aria-label={t("people.confidence")}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-valuetext={text}
      tabIndex={help === "hover" ? 0 : undefined}
      data-testid="person-confidence"
      className={cn("rounded-md outline-none ui-focus", className)}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="ui-meta text-muted-foreground">{t("people.confidence")}</span>
        <span className="ui-body font-semibold tabular-nums text-foreground">{text}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-foreground/15" aria-hidden="true">
        <div
          className="h-full rounded-full transition-[width] duration-300 ease-out"
          style={{ width: `${value}%`, backgroundColor: person.color }}
          data-testid="person-confidence-fill"
        />
      </div>
    </div>
  );
  return help === "hover" ? <Tooltip content={<ConfidenceExplained person={person} withTitle />}>{meter}</Tooltip> : meter;
}

/** The "i" for a meter that has no hover help of its own (the dialog shows the numbers itself). */
export function ConfidenceHelpTip({ person }: { person: Parts }) {
  const t = useT("audio");
  return (
    <HelpTip label={t("people.confidence")}>
      <ConfidenceExplained person={person} withNumbers={false} />
    </HelpTip>
  );
}
