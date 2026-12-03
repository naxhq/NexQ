import i18n from "../i18n";
import { showToast } from "../stores/toastStore";

/** Copy text; says so, or says why not. Never throws. */
export async function copyText(text: string, done = i18n.t("liveNotes:clipboard.copied")): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    showToast(done, "success");
    return true;
  } catch {
    showToast(i18n.t("liveNotes:clipboard.failed"), "error");
    return false;
  }
}
