// The one place the window calls a Tauri command. It is Tauri's `invoke`, plus one thing: a
// command that fails with a coded message from the backend ({ code, params, message }, see
// src/lib/backendMessage.ts) rejects with a BackendError, an Error whose `.message` is in the
// user's language. Everything else rejects exactly as before: a plain string stays a string.
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { loadNamespaces } from "../i18n";
import { BACKEND_NAMESPACE, BackendError, backendMessageOf } from "./backendMessage";

export type { InvokeArgs, InvokeOptions } from "@tauri-apps/api/core";

/** What a rejection from a command turns into: a BackendError, the plain text of an error with no code, or the rejection itself. */
export async function fromRejection(err: unknown): Promise<unknown> {
  const msg = backendMessageOf(err);
  if (msg) {
    // The catalog of backend texts is loaded on demand; wait for it so the first error reads in the right language.
    await loadNamespaces([BACKEND_NAMESPACE]).catch(() => undefined);
    return new BackendError(msg);
  }
  // A backend error with no code: its English text, as a string like every older error.
  if (typeof err === "object" && err !== null && "code" in err && "message" in err && typeof (err as { message: unknown }).message === "string") {
    return (err as { message: string }).message;
  }
  return err;
}

export function invoke<T>(cmd: string, ...rest: [args?: Parameters<typeof tauriInvoke>[1], options?: Parameters<typeof tauriInvoke>[2]]): Promise<T> {
  // Only what the caller gave goes on, so a call with no arguments reaches Tauri exactly as before.
  return tauriInvoke<T>(cmd, ...rest).catch(async (err: unknown) => {
    throw await fromRejection(err);
  });
}
