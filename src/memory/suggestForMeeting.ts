import { showToast } from "../stores/toastStore";
import i18n from "../i18n";
import { useMemoryStore } from "./memoryStore";

/**
 * "Suggest memory from this meeting" for a meeting that has ended: one run of the same job the automatic
 * suggestions use, then the way it went in a toast (N suggestions waiting, nothing new, or why it failed).
 * The suggestions wait in the workspace's Memory until they are saved or dismissed.
 *
 * The meeting header's button and the meeting list's menu both start it here. `announce` says that the run
 * started (the list has no spinner of its own to show it). `confirmPrivate` is the person's yes for a meeting
 * kept out of AI; the caller asks first.
 */
export async function suggestForMeeting(workspaceId: string, meetingId: string, opts: { confirmPrivate?: boolean; announce?: boolean } = {}): Promise<void> {
  if (useMemoryStore.getState().suggest[workspaceId]?.status === "running") {
    showToast(i18n.t("context:memory.suggestFromMeeting.busy"), "info");
    return;
  }
  if (opts.announce) showToast(i18n.t("context:memory.suggestFromMeeting.started"), "info");
  await useMemoryStore.getState().runSuggest(workspaceId, meetingId, opts.confirmPrivate || undefined);
  const after = useMemoryStore.getState().suggest[workspaceId];
  if (after?.status === "done") showToast(i18n.t("context:memory.suggestFromMeeting.waiting", { count: after.count }), "success");
  else if (after?.status === "none") showToast(i18n.t("context:memory.suggestFromMeeting.nothingNew"), "info");
  else if (after?.status === "failed") showToast(i18n.t("context:memory.suggestFromMeeting.failed", { error: after.error }), "error");
}
