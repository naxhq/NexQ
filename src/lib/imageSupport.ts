import { useConfigStore, storedProviderConfig } from "../stores/configStore";
import { imageSupportKey } from "./imageAttachments";
import { getImageSupport } from "./ipc";

/** A server that gave no answer is asked again when the window gets the focus, at most this often. */
const ASK_AGAIN_MS = 60_000;

/**
 * Asks Ollama or the custom server whether the chosen model reads images, now and whenever the
 * provider, address or model changes, and keeps the answer in the config store. Each window asks
 * for itself: their stores are separate. Returns the function that stops it.
 */
export function watchImageSupport(): () => void {
  let asked: string | null = null;
  let askedAt = 0;

  const ask = async (key: string) => {
    asked = key;
    askedAt = Date.now();
    const { llmProvider, llmModel } = useConfigStore.getState();
    try {
      const support = await getImageSupport(await storedProviderConfig(llmProvider), llmModel);
      useConfigStore.setState((s) => ({ modelImageSupport: { ...s.modelImageSupport, [key]: support } }));
    } catch (e) {
      // Stays unknown: an image may still be tried.
      console.warn("[imageSupport] Could not ask whether the model reads images:", e);
    }
  };

  const check = (again: boolean) => {
    const state = useConfigStore.getState();
    const key = state._loaded ? imageSupportKey(state) : null;
    if (!key) {
      asked = null;
      return;
    }
    const known = state.modelImageSupport[key];
    if (known === "reads" || known === "blind") return;
    if (key !== asked || (again && Date.now() - askedAt >= ASK_AGAIN_MS)) void ask(key);
  };

  const onFocus = () => check(true);
  const unsubscribe = useConfigStore.subscribe(() => check(false));
  window.addEventListener("focus", onFocus);
  check(false);
  return () => {
    unsubscribe();
    window.removeEventListener("focus", onFocus);
  };
}
