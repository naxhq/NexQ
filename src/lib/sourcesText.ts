// Texts the sources backend sends as an English sentence next to a code (and its values): the
// problem of a notes folder, why a Claude Code server can't be imported, why a Check failed.
// The code is a key of the "backend" catalog, so the text shows in the user's language; the English
// sentence is what a code this window does not know falls back to.

import { backendTextNow } from "./backendMessage";
import type { McpCheckStatus } from "./types";

type Params = Record<string, unknown> | null | undefined;

/** The text for a code and its values, or `english` when the backend sent no code. */
export function codedText(code: string | null | undefined, params: Params, english: string): string;
export function codedText(code: string | null | undefined, params: Params, english: string | null): string | null;
export function codedText(code: string | null | undefined, params: Params, english: string | null): string | null {
  if (!code) return english;
  return backendTextNow({ code, params: params ?? {}, message: english ?? "" });
}

/**
 * Why a Check failed: the reason, then what a look at the server alone found, each in the user's
 * language. `null` when the Check did not fail. A saved status from an older version has no code, so
 * its English text shows as it is.
 */
export function checkErrorText(check: Pick<McpCheckStatus, "error" | "error_code" | "error_params" | "cause_code" | "cause_params"> | null | undefined): string | null {
  if (!check) return null;
  if (!check.error_code) return check.error;
  const reason = backendTextNow({ code: check.error_code, params: check.error_params ?? {}, message: check.error ?? "" });
  if (!check.cause_code) return reason;
  const cause = backendTextNow({ code: check.cause_code, params: check.cause_params ?? {}, message: "" });
  return `${reason} ${cause}`;
}
