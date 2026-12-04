// What went wrong with an answer, in words that say what to do. The raw text is always kept (shown under it).

import i18n from "../../i18n";
import type { WorkspaceChatErrorKind } from "../../lib/types";

export type ChatErrorKind = "auth" | "model" | "limit" | "window" | "offline" | "busy" | "preempted" | "other";
export type ChatFix = "settings" | "model" | "retry";

export interface ChatErrorInfo {
  kind: ChatErrorKind;
  title: string;
  /** The provider's own message, trimmed. */
  detail: string;
  /** What the user can do about it, best first. */
  fixes: ChatFix[];
}

const RULES: Array<[RegExp, ChatErrorKind]> = [
  [/api key|unauthori[sz]ed|\b401\b|\b403\b|forbidden|not logged in|log ?in|sign ?in|authenticat|credential/i, "auth"],
  [/(model|deployment).{0,40}(not found|unknown|unavailable|does not exist|not supported)|\b404\b/i, "model"],
  [/rate.?limit|\b429\b|quota|usage limit|overloaded|\b529\b|too many requests/i, "limit"],
  [/context (length|window)|too long|maximum context|token limit|exceeds the (limit|window)/i, "window"],
  [/econnrefused|connect|timed? ?out|network|unreachable|not running|dns|offline|refused/i, "offline"],
  [/another request|one at a time|already running|busy/i, "busy"],
];

const FIXES: Record<ChatErrorKind, ChatFix[]> = {
  auth: ["settings", "model"],
  model: ["model", "settings"],
  limit: ["model", "retry"],
  window: ["model", "retry"],
  offline: ["settings", "retry", "model"],
  busy: ["retry"],
  preempted: ["retry"],
  other: ["retry", "model", "settings"],
};

/** The backend's own kind wins; the text is only read when there is none (or it says "other"). */
const WIRE: Partial<Record<WorkspaceChatErrorKind, ChatErrorKind>> = {
  no_key: "auth",
  rate_limited: "limit",
  unavailable: "offline",
  too_long: "window",
  preempted: "preempted",
};

export function classifyChatError(raw: string, wire?: WorkspaceChatErrorKind | null): ChatErrorInfo {
  const detail = (raw || "").trim();
  const kind = (wire && WIRE[wire]) || RULES.find(([re]) => re.test(detail))?.[1] || "other";
  return { kind, title: i18n.t(`chat:errors.title.${kind}`), detail: detail || i18n.t("chat:errors.noDetails"), fixes: FIXES[kind] };
}
