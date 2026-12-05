import type { BriefSheet } from "../lib/types";
import type { useT } from "../i18n";
import { REVEAL_PANEL_EVENT } from "../live-notes/jump";
import { sendAsk } from "../overlay/sendAsk";

/** What a question about a topic carries of it: the topic, its takeaway and at most three facts (the caps of a live answer's sheet, a little wider for the takeaway). */
export const ASK_TOPIC_CHARS = 120;
export const ASK_POINT_CHARS = 200;
export const ASK_FACT_CHARS = 220;
export const ASK_FACTS = 3;

/** One line of at most `max` characters, cut at a word with an ellipsis when it is longer. */
function oneLine(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const head = flat.slice(0, max - 1);
  const at = head.lastIndexOf(" ");
  return `${(at > max / 2 ? head.slice(0, at) : head).trimEnd()}…`;
}

/**
 * The question the Ask box would send for a topic: what it is, the line to remember and the facts the workspace
 * gave, worded in the person's language. The facts are the card's own text (already checked against their sources).
 */
export function topicQuestion(t: ReturnType<typeof useT>, sheet: BriefSheet): string {
  const topic = oneLine(sheet.now, ASK_TOPIC_CHARS);
  const point = oneLine(sheet.takeaway ?? "", ASK_POINT_CHARS);
  const facts = sheet.facts
    .slice(0, ASK_FACTS)
    .map((f) => oneLine(f.text, ASK_FACT_CHARS))
    .filter(Boolean)
    .join(" | ");
  const key = facts ? (point ? "ask.questionPointFacts" : "ask.questionFacts") : point ? "ask.questionPoint" : "ask.question";
  return t(key, { topic, point, facts, interpolation: { escapeValue: false } }) as string;
}

/** What `askAboutTopic` reports back to the card. */
export interface AskHandlers {
  /** The request is on its way (true) or finished either way (false). */
  onSending?: (sending: boolean) => void;
}

/**
 * Asks the assistant about a topic through the same path as the Ask box (`AskQuestion`), then brings the assistant
 * panel into view so the answer is seen. The meeting's own rules apply there, as for any question.
 */
export function askAboutTopic(t: ReturnType<typeof useT>, sheet: BriefSheet, handlers: AskHandlers = {}): boolean {
  const sent = sendAsk({ typed: topicQuestion(t, sheet), images: [], fallbackError: t("ask.failed") as string, onSending: handlers.onSending });
  if (sent) window.dispatchEvent(new CustomEvent(REVEAL_PANEL_EVENT, { detail: { panel: "assistant" } }));
  return sent;
}
