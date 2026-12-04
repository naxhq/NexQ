// Messages the Rust backend sends for people to read, in the user's language.
//
// The backend sends a failure as { code, params, message }: `code` is a key of the "backend"
// catalog (src/i18n/locales/<lang>/backend.json, for example "context.pdfParser"), `params` fill its
// {{placeholders}}, and `message` is the English text, the fallback for a code this window does not
// know. An error with no code (older commands that still return a plain string) is shown as it is.
// The Rust side is src-tauri/src/user_error.rs.
//
// Two ways to use it:
//  - Do nothing. `invoke` (src/lib/invoke.ts) turns a coded rejection into a BackendError whose
//    `.message` is already in the user's language, so `err instanceof Error ? err.message : String(err)`
//    and `String(err)` show the translated text.
//  - `backendText(t, err)` when you want the text in one call, or `backendCode(err)` to act on the
//    kind of error ("context.pdfParser") instead of matching its words.

import i18n from "i18next";

export const BACKEND_NAMESPACE = "backend";

/** What the backend sends: the code of a text in backend.json, its values, and the English text. */
export interface BackendMessage {
  code: string;
  params: Record<string, unknown>;
  message: string;
}

/** The part of i18next's `t` that is used here: any translate function takes a key and options. */
type Translate = (key: string, options?: Record<string, unknown>) => string;

/** The structured form of a rejection or event payload, or null when it has no code. */
export function backendMessageOf(err: unknown): BackendMessage | null {
  if (err instanceof BackendError) return { code: err.code, params: err.params, message: err.fallback };
  if (typeof err === "object" && err !== null) {
    const o = err as { code?: unknown; params?: unknown; message?: unknown };
    if (typeof o.code === "string" && o.code !== "") {
      const params = typeof o.params === "object" && o.params !== null ? (o.params as Record<string, unknown>) : {};
      return { code: o.code, params, message: typeof o.message === "string" ? o.message : "" };
    }
  }
  return null;
}

/** The code of a backend error ("context.pdfParser"), or null for any other rejection. */
export function backendCode(err: unknown): string | null {
  return backendMessageOf(err)?.code ?? null;
}

/** Is this the backend error with that code? */
export function isBackendCode(err: unknown, code: string): boolean {
  return backendCode(err) === code;
}

/** The text of a coded message in the language of `translate`, or the English text when the code is not in the catalog. */
function translateMessage(translate: Translate, msg: BackendMessage): string {
  return translate(msg.code, { ...localizedParams(msg.params), ns: BACKEND_NAMESPACE, defaultValue: msg.message || msg.code });
}

/** A message inside a message: `{ code, params, message }`, where the code may be empty (an English text only). */
function isNested(value: unknown): value is BackendMessage {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const o = value as { code?: unknown; message?: unknown };
  return typeof o.code === "string" && typeof o.message === "string";
}

function nestedText(msg: BackendMessage): string {
  if (!msg.code) return msg.message;
  return translateMessage((key, options) => String(i18n.t(key, options as never)), { ...msg, params: msg.params ?? {} });
}

const SIDES = new Set(["You", "Them", "Room"]);

/** The backend names a side "You", "Them" or "Room"; the text shows it with the label this language uses (Ich, Andere, ...). */
function localizedParams(params: Record<string, unknown>): Record<string, unknown> {
  const out = { ...params };
  // A message inside a message (`UserError::with_error`) or a list of them (`with_errors`) shows in this language too.
  for (const [name, value] of Object.entries(params)) {
    if (Array.isArray(value) && value.length > 0 && value.every(isNested)) out[name] = value.map(nestedText).join("; ");
    else if (isNested(value)) out[name] = nestedText(value);
  }
  for (const name of ["side", "otherSide"]) {
    const side = params[name];
    if (typeof side === "string" && SIDES.has(side)) out[name] = i18n.t(`audio:party.${side.toLowerCase()}`);
  }
  // A place in the window (see `UserError::place`): its name is the label the screen itself shows in this language.
  const placeKey = params.placeKey;
  if (typeof placeKey === "string" && i18n.exists(placeKey)) out.place = i18n.t(placeKey);
  return out;
}

/** The text of anything a command can reject with, in the user's language. */
function plainText(err: unknown): string {
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null) {
    const m = (err as { message?: unknown }).message;
    if (typeof m === "string") return m;
  }
  return err === undefined || err === null ? "" : String(err);
}

/**
 * The text of a backend error for the user: translated by its code, the English `message` for a code
 * the catalog lacks, and the text itself for a plain string or Error. `fallback` is for a rejection with no text.
 *
 *   showToast(backendText(t, err, t("startFailed")), "error")
 */
export function backendText(t: Translate, err: unknown, fallback?: string): string {
  const msg = backendMessageOf(err);
  if (msg) return translateMessage(t, msg);
  const text = plainText(err);
  return text || fallback || "";
}

/** The text of an error in the current UI language, for code outside a component. */
export function backendTextNow(err: unknown, fallback?: string): string {
  return backendText((key, options) => String(i18n.t(key, options as never)), err, fallback);
}

/**
 * What `invoke` throws for a coded backend error. It is an Error, so code that shows `err.message`
 * keeps working, and `.message` is the text in the language the window has now.
 */
export class BackendError extends Error {
  readonly code: string;
  readonly params: Record<string, unknown>;
  /** The English text the backend sent with the code. */
  readonly fallback: string;

  constructor(msg: BackendMessage) {
    super(msg.message || msg.code);
    this.name = "BackendError";
    this.code = msg.code;
    this.params = msg.params;
    this.fallback = msg.message || msg.code;
    Object.defineProperty(this, "message", {
      configurable: true,
      enumerable: false,
      get: () => backendTextNow(msg),
    });
  }

  toString(): string {
    return this.message;
  }
}
