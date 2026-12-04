// Texts the backend sends beside their code, in the user's language.
//
// A whole message (an error or an event) is `{ code, params, message }` (see backendMessage.ts). A text that
// is one field of a bigger payload carries its code in sibling fields instead:
//   { reason: "English", reason_code: "live.capReached", reason_params: {} }
// and a note saved with a report is either a bare string (saved before notes had codes) or a whole message.
import { backendTextNow, type BackendMessage } from "./backendMessage";

/** The text in field `name` of a payload, in the user's language when `<name>_code` says which text it is. */
export function codedField(payload: object | null | undefined, name: string): string {
  if (!payload) return "";
  const o = payload as Record<string, unknown>;
  const text = typeof o[name] === "string" ? (o[name] as string) : "";
  const code = o[`${name}_code`];
  if (typeof code !== "string" || code === "") return text;
  const params = o[`${name}_params`];
  return backendTextNow({ code, params: typeof params === "object" && params !== null ? params : {}, message: text });
}

/** A note of a context report: plain text (saved by an older version) or a coded message. */
export type Notice = string | BackendMessage;

/** The note as the user reads it. */
export function noticeText(n: Notice): string {
  return typeof n === "string" ? n : backendTextNow(n);
}

/** The code of a note ("" for plain text), to act on the kind of note instead of matching its words. */
export function noticeCode(n: Notice): string {
  return typeof n === "string" ? "" : n.code;
}
