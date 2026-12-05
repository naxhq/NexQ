import type { BriefSource } from "../lib/types";
import { showLauncherWindow } from "../lib/windows";
import { isOpenable } from "./sources";

/** One shared event for "open this meeting, document or file". */
export const WORKSPACE_OPEN_EVENT = "nexq:workspace_open";

export interface WorkspaceOpenDetail {
  kind: BriefSource["kind"];
  ref_id: string;
  sub_ref: string | null;
  start_ms: number | null;
}

export type OpenOutcome = "opened" | "ready" | "none";

/**
 * On an explicit click: tell the launcher (and this window) what to show, then bring the launcher up.
 * Under stealth during a meeting the launcher is never shown from here (the same rule as the
 * overlay's minimize button): the request still goes out, so the launcher is ready, and the
 * outcome says `ready` for the caller to tell the person. A source that cannot be opened
 * sends nothing.
 */
export async function openBriefSource(src: BriefSource, opts: { stealth?: boolean } = {}): Promise<OpenOutcome> {
  if (!isOpenable(src)) return "none";
  const detail: WorkspaceOpenDetail = { kind: src.kind, ref_id: src.ref_id, sub_ref: src.sub_ref ?? null, start_ms: src.start_ms ?? null };
  window.dispatchEvent(new CustomEvent(WORKSPACE_OPEN_EVENT, { detail }));
  try {
    const { emit } = await import("@tauri-apps/api/event");
    await emit(WORKSPACE_OPEN_EVENT, detail);
    if (opts.stealth) return "ready";
    await showLauncherWindow();
    return "opened";
  } catch {
    /* Not in the app shell (tests): the same-window event is enough. */
    return opts.stealth ? "ready" : "opened";
  }
}
