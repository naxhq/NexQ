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
  return (
    <ConfirmDialog
      open={open}
      title={t("meeting:container.privateAsk.ai.title")}
      body={t("meeting:container.privateAsk.ai.body", { service: aiSend(model.value.provider ?? llmProvider).service })}
      confirmLabel={t("meeting:container.privateAsk.ai.confirm")}
      cancelLabel={t("meeting:container.privateAsk.cancel")}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
