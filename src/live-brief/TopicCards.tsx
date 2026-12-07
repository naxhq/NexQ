import { useEffect, useState, type ReactNode } from "react";
import { ChevronRight, HelpCircle, Pin, PinOff } from "lucide-react";
import { BubbleText, BubbleTitle, Tooltip, TruncatedText } from "../ui";
import { useT } from "../i18n";
import { useAutoAnswerRunning } from "../lib/autoAnswer";
import { useStreamStore } from "../stores/streamStore";
import type { BriefSheet } from "../lib/types";
import { askAboutTopic } from "./askAbout";
import { CutText, FactList } from "./BriefFacts";
import { lookOf } from "./sources";

/** How long a topic takes to unfold or fold (the same number is in liveBrief.css). */
export const FOLD_MS = 160;

function calmMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Content that unfolds when `open` turns true and folds away when it turns false. Folded content is not in the page
 * at all (nothing to tab to or read), and with reduced motion it appears and goes at once.
 */
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    if (!mounted) return;
    if (calmMotion()) {
      setMounted(false);
      return;
    }
    const timer = setTimeout(() => setMounted(false), FOLD_MS);
    return () => clearTimeout(timer);
    // `mounted` is what this effect ends, not what starts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!open && !mounted) return null;
  return (
    <div className="lb-fold" data-closing={open ? undefined : "true"}>
      <div className="lb-fold-inner">{children}</div>
    </div>
  );
}

/** Whether an answer the person asked for is being written now: a second question would be refused. */
function useAskLocked(): boolean {
  const streaming = useStreamStore((s) => s.isStreaming || s.phase === "sending");
  const autoRunning = useAutoAnswerRunning();
  // An automatic answer gives way to what you ask for; an answer you asked for does not.
  return streaming && !autoRunning;
}

/** "Pin" and "Ask about this" for one topic. */
function CardActions({ sheet, pinned, onPin }: { sheet: BriefSheet; pinned: boolean; onPin: () => void }) {
  const t = useT("liveBrief");
  const locked = useAskLocked();
  const [sending, setSending] = useState(false);
  const topic = sheet.now;
  const PinIcon = pinned ? PinOff : Pin;
  return (
    <div className="lb-actions">
      <Tooltip content={locked ? t("help.askBusy") : t("help.ask")}>
        <button
          type="button"
          className="rs-tool rs-tool-solid lb-ask"
          aria-label={t("card.askLabel", { topic })}
          // Not `disabled`: a disabled button shows no hover help, and this one has something to say.
          aria-disabled={locked || sending || undefined}
          onClick={() => {
            if (!locked && !sending) askAboutTopic(t, sheet, { onSending: setSending });
          }}
        >
          <HelpCircle className="h-3 w-3" aria-hidden />
          {t("card.ask")}
        </button>
      </Tooltip>
      <Tooltip content={pinned ? t("help.unpin") : t("help.pin")}>
        <button type="button" className="rs-tool" aria-label={pinned ? t("card.unpinLabel", { topic }) : t("card.pinLabel", { topic })} data-pinned={pinned || undefined} onClick={onPin}>
          <PinIcon className="h-3 w-3" aria-hidden />
          {pinned ? t("card.unpin") : t("card.pin")}
        </button>
      </Tooltip>
    </div>
  );
}

/** What a card says about its topic: the line to remember, then the facts with where each comes from. */
function CardBody({ sheet, stealth }: { sheet: BriefSheet; stealth: boolean }) {
  return (
    <>
      {sheet.takeaway && (
        <p className="lb-take">
          <CutText text={sheet.takeaway} />
        </p>
      )}
      {sheet.facts.length > 0 && <FactList facts={sheet.facts} stealth={stealth} flat />}
    </>
  );
}

/** An open topic: the current one, or one that is pinned. */
function OpenCard({ sheet, current, pinned, stealth, onPin }: { sheet: BriefSheet; current: boolean; pinned: boolean; stealth: boolean; onPin: () => void }) {
  return (
    <li className="lb-card" data-current={current || undefined} data-pinned={pinned || undefined} data-testid="topic-card">
      {/* The current topic is the header's; a pinned topic that is over says which one it is. */}
      {!current && <h4 className="lb-card-topic"><CutText text={sheet.now} /></h4>}
      <CardBody sheet={sheet} stealth={stealth} />
      {sheet.facts.length > 0 && <CardActions sheet={sheet} pinned={pinned} onPin={onPin} />}
    </li>
  );
}

/** A topic that is over: one line, and a click opens it. */
function FoldedCard({ sheet, open, pinned, stealth, onToggle, onPin }: { sheet: BriefSheet; open: boolean; pinned: boolean; stealth: boolean; onToggle: () => void; onPin: () => void }) {
  const t = useT("liveBrief");
  const look = lookOf(sheet.facts[0]?.sources?.[0]);
  const line = sheet.takeaway ? `${sheet.now}: ${sheet.takeaway}` : sheet.now;
  // A topic with no fact has nothing to open: its title is the whole row (no chevron, no source mark, no click).
  if (sheet.facts.length === 0 && !sheet.takeaway) {
    return (
      <li className="lb-card lb-card-past" data-testid="topic-row" data-plain="true">
        <div className="lb-row lb-row-static">
          <TruncatedText className="lb-row-text" text={sheet.now}>
            <strong className="lb-row-topic">{sheet.now}</strong>
          </TruncatedText>
        </div>
      </li>
    );
  }
  // The row is one line: when it is cut, the hover help starts with the whole topic and takeaway.
  const [cut, setCut] = useState(false);
  const tip = (
    <>
      {cut && !open && (
        <>
          <BubbleTitle>{sheet.now}</BubbleTitle>
          {sheet.takeaway && <BubbleText>{sheet.takeaway}</BubbleText>}
        </>
      )}
      <BubbleText muted={cut && !open}>{open ? t("help.fold") : t("help.unfold")}</BubbleText>
    </>
  );
  return (
    <li className="lb-card lb-card-past" data-open={open || undefined} data-testid="topic-row">
      <Tooltip content={tip}>
        <button type="button" className="lb-row" aria-expanded={open} onClick={onToggle}>
          <ChevronRight className="lb-row-chev h-3.5 w-3.5" aria-hidden />
          <look.Icon className="lb-row-kind h-3 w-3" data-tone={look.tone} aria-hidden />
          {open ? (
            <span className="lb-row-text lb-row-open">{sheet.now}</span>
          ) : (
            <TruncatedText bare onCutChange={setCut} className="lb-row-text" text={line}>
              <strong className="lb-row-topic">{sheet.now}</strong>
              {sheet.takeaway && <span className="lb-row-take">{`: ${sheet.takeaway}`}</span>}
            </TruncatedText>
          )}
        </button>
      </Tooltip>
      <Fold open={open}>
        <div className="lb-card-open">
          <CardBody sheet={sheet} stealth={stealth} />
          {sheet.facts.length > 0 && <CardActions sheet={sheet} pinned={pinned} onPin={onPin} />}
        </div>
      </Fold>
    </li>
  );
}

const keyOf = (s: BriefSheet, i: number) => ((s.topic_id ?? 0) > 0 ? `t${s.topic_id}` : `i${i}|${s.now}`);

/**
 * The topic cards of the meeting. Pinned topics come first and stay open, then the current topic (open), then the topics
 * that are over, folded into one line each (a click opens one). Takes what the panel holds; nothing here talks to the backend.
 */
export function TopicCards({
  current,
  history,
  pinned,
  onPin,
  stealth,
}: {
  current: BriefSheet | null;
  history: BriefSheet[];
  pinned: number[];
  onPin: (topicId: number) => void;
  stealth: boolean;
}) {
  const t = useT("liveBrief");
  const [open, setOpen] = useState<string[]>([]);
  const isPinned = (s: BriefSheet) => (s.topic_id ?? 0) > 0 && pinned.includes(s.topic_id ?? 0);
  const all = [...(current ? [current] : []), ...history];
  const pinnedFirst = all.filter(isPinned).sort((a, b) => (b.topic_id ?? 0) - (a.topic_id ?? 0));
  // A current topic with no fact is not a card: one quiet line says so (under "Now discussing").
  const hasContent = (s: BriefSheet) => s.facts.length > 0 || !!s.takeaway;
  const currentOnly = current && !isPinned(current) && hasContent(current) ? current : null;
  const nothingYet = !!current && !isPinned(current) && !hasContent(current);
  const over = history.filter((s) => !isPinned(s));
  const toggle = (key: string) => setOpen((o) => (o.includes(key) ? o.filter((k) => k !== key) : [...o, key]));
  return (
    <div className="lb-topics">
      {nothingYet && <p className="lb-nofacts" data-testid="brief-nothing-yet">{t("sheet.nothingYet")}</p>}
      {(pinnedFirst.length > 0 || currentOnly) && (
        <ul className="lb-cards" aria-label={t("sheet.topics")}>
          {pinnedFirst.map((s, i) => (
            <OpenCard key={keyOf(s, i)} sheet={s} current={s === current} pinned stealth={stealth} onPin={() => onPin(s.topic_id ?? 0)} />
          ))}
          {currentOnly && <OpenCard key={keyOf(currentOnly, -1)} sheet={currentOnly} current pinned={false} stealth={stealth} onPin={() => onPin(currentOnly.topic_id ?? 0)} />}
        </ul>
      )}
      {over.length > 0 && (
        <>
          <div className="lb-section">
            <h4>{t("sheet.earlierTopics")}</h4>
            <span className="lb-count" aria-hidden>{over.length}</span>
          </div>
          <ul className="lb-cards lb-cards-past" aria-label={t("sheet.earlierTopics")}>
            {over.map((s, i) => {
              const key = keyOf(s, i);
              return <FoldedCard key={key} sheet={s} open={open.includes(key)} pinned={false} stealth={stealth} onToggle={() => toggle(key)} onPin={() => onPin(s.topic_id ?? 0)} />;
            })}
          </ul>
        </>
      )}
    </div>
  );
}
