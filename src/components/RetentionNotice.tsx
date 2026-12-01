import { useEffect } from "react";
import { onRetentionRunComplete } from "../lib/events";
import { runMessage } from "../lib/retentionConfig";
import { showToast } from "../stores/toastStore";

/** Says, once and quietly, what a retention run removed. Renders nothing. */
export function RetentionNotice() {
  useEffect(() => {
    let gone = false;
    let unlisten: (() => void) | undefined;
    onRetentionRunComplete((totals) => {
      const message = runMessage(totals);
      if (message) showToast(message, "info");
    }).then(
      (fn) => {
        if (gone) fn();
        else unlisten = fn;
      },
      () => {},
    );
    return () => {
      gone = true;
      unlisten?.();
    };
  }, []);
  return null;
}
