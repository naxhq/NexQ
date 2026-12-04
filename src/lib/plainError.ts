// What a person reads when something fails: the backend's own sentence stays, a JavaScript
// error ("Cannot read properties of null") never reaches the screen.

import i18n from "../i18n";
import { BackendError } from "./backendMessage";

const JS_ERRORS = ["TypeError", "ReferenceError", "RangeError", "SyntaxError", "EvalError", "URIError"];
// "is not valid JSON" only ends a JSON.parse failure (`Unexpected token 'o', "foo" is not valid JSON`); the catalog has sentences
// that contain the words and go on ("is not valid JSON ({{reason}}).").
const JS_TEXT = /cannot read propert|is not defined|is not a function|is not iterable|undefined \(reading|null \(reading|unexpected token|unexpected end of json|is not valid json\s*$|maximum call stack/i;

export const genericError = (): string => i18n.t("common:genericError");

/** The sentence to show for a failure; `fallback` replaces a JS error's own text. */
export function plainError(e: unknown, fallback: string = genericError()): string {
  if (typeof e === "string") return e && !JS_TEXT.test(e) ? e : fallback;
  // A coded backend error is a sentence of the catalog in the window's language, never a JavaScript message.
  if (e instanceof BackendError) return e.message || fallback;
  if (e instanceof Error) {
    if (JS_ERRORS.includes(e.name) || e instanceof TypeError || e instanceof ReferenceError || JS_TEXT.test(e.message)) return fallback;
    return e.message || fallback;
  }
  return fallback;
}

/** Same, with the generic sentence: the shape the stores' `messageOf` helpers had. */
export const messageOf = (e: unknown): string => plainError(e);
