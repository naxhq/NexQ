import { invoke } from "@tauri-apps/api/core";
import i18n from "../i18n";
import type { DbBackup, DbProblem, DbProblemKind, RetryOpenResult } from "../lib/types";
import { backendTextNow } from "../lib/backendMessage";

// The recovery calls and types of this screen, in one place.
export { openDataFolder, restartApp, restoreDatabaseCopy, startWithNewDatabase } from "../lib/ipc";
/**
 * Looks at the file again (the locked case). `{ ok, needs_restart }`: the file opens now but only a restart can use it, or it is still in use.
 * Rejects as "not found" where this build has no such command; `null` from an older build that only reopens.
 */
export const retryOpenDatabase = (): Promise<RetryOpenResult | null> => invoke("retry_open_database");

/** True when a rejection says the command does not exist in this build. */
export const isMissingCommand = (e: unknown): boolean => /not found|unknown command|not registered|no such command|did not find/i.test(e instanceof Error ? e.message : String(e));

export type DatabaseProblemKind = DbProblemKind;
export type DatabaseBackup = DbBackup;
export type DatabaseProblem = DbProblem;

/** The detail of a problem in the language of the window (the backend sends it as a code with its values, and in English). */
export function problemDetail(problem: DbProblem): string {
  return problem.message_code ? backendTextNow({ code: problem.message_code, params: problem.message_params ?? {}, message: problem.message }) : problem.message;
}

export function copyDate(created_at: number): Date {
  return new Date(created_at < 1e12 ? created_at * 1000 : created_at);
}

/** The file's own name, for "kept aside under its name". */
export function fileNameOf(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

// The words are read when the screen draws (getters), so a language switch shows at once.
const problemCopy = (kind: DatabaseProblemKind) => ({
  get title() {
    return i18n.t(`workspace:dbProblem.kind.${kind}.title`);
  },
  get what() {
    return i18n.t(`workspace:dbProblem.kind.${kind}.what`);
  },
});

export const PROBLEM_COPY: Record<DatabaseProblemKind, { title: string; what: string }> = {
  unreadable: problemCopy("unreadable"),
  newer: problemCopy("newer"),
  upgrade_failed: problemCopy("upgrade_failed"),
  locked: problemCopy("locked"),
};
