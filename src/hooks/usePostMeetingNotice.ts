import { useEffect } from "react";
import i18n from "../i18n";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useToastStore } from "../stores/toastStore";
import { postMeetingNotice } from "../lib/postMeetingNotice";

const NOTICE_KEY = "post-meeting-notice";

/**
 * Tells someone who upgraded, once and quietly, that Auto-Summary and AI titles now run after each
 * meeting. Mounted in the launcher, which is where those steps run, so it always comes before the
 * first one. The notice is remembered as shown as soon as it is on screen.
 */
export function usePostMeetingNotice(enabled = true) {
  const loaded = useConfigStore((s) => s._loaded);
  const pending = useConfigStore((s) => s.postMeetingNoticePending);
  const autoSummary = useConfigStore((s) => s.autoSummary);
  const aiTitles = useConfigStore((s) => s.aiTitles);
  const llmProvider = useConfigStore((s) => s.llmProvider);
  const llmModel = useConfigStore((s) => s.llmModel);
  const customLlmBaseUrl = useConfigStore((s) => s.customLlmBaseUrl);

  useEffect(() => {
    if (!enabled || !loaded) return;
    const notice = postMeetingNotice({ pending, autoSummary, aiTitles, llmProvider, llmModel, customLlmBaseUrl });
    if (notice.show) {
      useToastStore.getState().setStickyToast(NOTICE_KEY, notice.message, "info", {
        label: i18n.t("app:postMeetingNotice.settings"),
        onClick: () => useMeetingStore.getState().openSettings("general"),
      });
      useConfigStore.getState().markPostMeetingNoticeShown();
    } else if (notice.markShown) {
      useConfigStore.getState().markPostMeetingNoticeShown();
    }
  }, [enabled, loaded, pending, autoSummary, aiTitles, llmProvider, llmModel, customLlmBaseUrl]);
}
