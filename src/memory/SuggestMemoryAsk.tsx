import { ConfirmDialog } from "../ui";
import { aiSend } from "../lib/privateSend";
import { useConfigStore } from "../stores/configStore";
import { useMemoryModel } from "./useMemoryModel";
import { useT } from "../i18n";

/**
 * The question before a meeting kept out of AI is read for memory: it names the AI service that would read it.
 * Shown by the meeting header's button and by the meeting list's menu; nothing is sent until the person says yes.
 */
export function SuggestMemoryAsk({ open, onConfirm, onCancel }: { open: boolean; onConfirm: () => void; onCancel: () => void }) {
  const t = useT("context");
  const model = useMemoryModel();
  const llmProvider = useConfigStore((s) => s.llmProvider);
  // The service is named only once the saved memory model is known, so the question never names
  // one AI while the transcript would go to another; a failed read is said and blocks the yes.
  const ready = model.loaded && !model.error;
  return (
    <ConfirmDialog
      open={open}
      title={t("meeting:container.privateAsk.ai.title")}
      body={ready ? t("meeting:container.privateAsk.ai.body", { service: aiSend(model.value.provider ?? llmProvider).service }) : undefined}
      confirmLabel={t("meeting:container.privateAsk.ai.confirm")}
      cancelLabel={t("meeting:container.privateAsk.cancel")}
      confirmDisabled={!ready}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      {model.error ? (
        <p className="text-sm text-red-500" role="alert">
          {model.error}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}
