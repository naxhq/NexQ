import { Fragment, type CSSProperties } from "react";
import { Tooltip, BubbleText, BubbleTitle } from "../ui";
import { useT } from "../i18n";
import { showToast } from "../stores/toastStore";
import { displayTitle } from "../workspace/chat/titles";
import { formatClock } from "../live-notes/page";
import type { BriefFact, BriefSource } from "../lib/types";
import { openBriefSource } from "./openSource";
import { dedupeCrumbs, isOpenable, lookOf, opensKey, splitFigures, wasCut } from "./sources";

/** The ellipsis a line ends with when it was cut short as the sheet was made, with the reason on hover. */
export function CutMark() {
  const t = useT("liveBrief");
  return (
    <Tooltip content={t("sheet.cut")}>
      <span className="lb-cut" tabIndex={0} role="note" aria-label={t("sheet.cutLabel")}>
        …
      </span>
    </Tooltip>
  );
}

/** A line of text (the topic, an earlier point) that may end in a cut mark. */
export function CutText({ text }: { text: string }) {
  if (!wasCut(text)) return <>{text}</>;
  return (
    <>
      {text.trimEnd().replace(/…+$/, "").trimEnd()}
      <CutMark />
    </>
  );
}

/** A fact's words. Always text nodes (nothing here can inject markup); amounts and dates stand out, and a lead before a colon is bold. */
function FactText({ text }: { text: string }) {
  const cut = wasCut(text);
  const body = cut ? text.trimEnd().replace(/…+$/, "").trimEnd() : text;
  const lead = /^([^:\n]{3,48}):\s+(\S[\s\S]*)$/.exec(body);
  const render = (s: string) =>
    splitFigures(s).map((p, i) =>
      p.figure ? (
        <strong key={i} className="lb-fig">
          {p.text}
        </strong>
      ) : (
        <Fragment key={i}>{p.text}</Fragment>
      ),
    );
  return (
    <p className="lb-fact-text">
      {lead ? (
        <>
          <span className="lb-lead">{lead[1]}:</span> {render(lead[2])}
        </>
      ) : (
        render(body)
      )}
      {cut && <CutMark />}
    </p>
  );
}

/** What hovering a source says: its full title, what kind it is and where, and what a click does. */
function SourceTip({ title, src, stealth }: { title: string; src: BriefSource | null; stealth: boolean }) {
  const t = useT("liveBrief");
  const look = lookOf(src ?? undefined);
  const kind = t(`source.kind.${look.kindKey}`);
  const at = src && src.kind === "transcript" && typeof src.start_ms === "number" ? formatClock(src.start_ms) : "";
  return (
    <>
      <BubbleTitle>{title}</BubbleTitle>
      <BubbleText muted>{at ? t("source.kindAt", { kind, time: at }) : kind}</BubbleText>
      {src ? (
        <>
          <BubbleText>{t(`source.opens.${opensKey(src)}`, { time: at })}</BubbleText>
          {stealth && <BubbleText muted>{t("source.opensStealth")}</BubbleText>}
        </>
      ) : (
        <BubbleText>{t("source.noTarget")}</BubbleText>
      )}
    </>
  );
}

/** Where a fact comes from. A button that opens it when it can be opened; a quiet label with the reason on hover when it cannot. */
export function SourceChip({ fact, stealth }: { fact: BriefFact; stealth: boolean }) {
  const t = useT("liveBrief");
  const first = fact.sources?.[0];
  const src = isOpenable(first) ? first : null;
  const look = lookOf(first);
  const title = dedupeCrumbs(displayTitle(first?.title ?? fact.source, first?.ref_id));
  const time = src && src.kind === "transcript" && typeof src.start_ms === "number" ? formatClock(src.start_ms) : "";
  const inner = (
    <>
      <look.Icon className="h-3 w-3" aria-hidden />
      <span>{title}</span>
      {time && <span className="lb-chip-time">{time}</span>}
    </>
  );
  const tip = <SourceTip title={title} src={src} stealth={stealth} />;
  if (!src) {
    return (
      <Tooltip content={tip}>
        <span className="lb-chip" tabIndex={0} role="note" aria-label={t("source.label", { title })}>
          {inner}
        </span>
      </Tooltip>
    );
  }
  const open = async () => {
    const outcome = await openBriefSource(src, { stealth });
    if (outcome === "ready") showToast(t("source.readyToast"), "info");
  };
  return (
    <Tooltip content={tip}>
      <button type="button" className="lb-chip" onClick={() => void open()} aria-label={t("sheet.openSource", { title })}>
        {inner}
      </button>
    </Tooltip>
  );
}

/** The facts of the sheet: one card each, coloured by where it comes from. `flat` is for inside a topic card: no box of their own. */
export function FactList({ facts, stealth, flat = false }: { facts: BriefFact[]; stealth: boolean; flat?: boolean }) {
  const t = useT("liveBrief");
  return (
    <ul className={flat ? "lb-facts lb-facts-flat" : "lb-facts"} aria-label={t("sheet.facts")}>
      {facts.map((f, i) => {
        const look = lookOf(f.sources?.[0]);
        return (
          <li key={`${f.passage_id ?? "x"}|${f.text}`} className="lb-fact" data-tone={look.tone} style={{ "--i": i } as CSSProperties}>
            <Tooltip content={t(`source.kind.${look.kindKey}`)}>
              <span className="lb-badge" tabIndex={0} role="img" aria-label={t(`source.kind.${look.kindKey}`)}>
                <look.Icon className="h-3.5 w-3.5" aria-hidden />
              </span>
            </Tooltip>
            <div className="lb-fact-main">
              <FactText text={f.text} />
              <div className="lb-src">
                <SourceChip fact={f} stealth={stealth} />
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
