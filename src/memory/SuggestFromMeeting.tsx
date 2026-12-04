import { BookmarkPlus, Loader2 } from "lucide-react";
import { showToast } from "../stores/toastStore";
import { cn } from "../lib/utils";
import { useMemoryStore } from "./memoryStore";
import { Button, ConfirmDialog, Dialog, Tooltip } from "../ui";
import { useConfigStore } from "../stores/configStore";
import { aiSend } from "../lib/privateSend";
import { useState } from "react";
import { ModelField, describeModel } from "../models/ModelField";
import { useMemoryModel } from "./useMemoryModel";
import { isUnfiledHome } from "../workspace/unfiled";
import { useT } from "../i18n";

/**
 * "Suggest from this meeting" for the meeting details header: one AI call that
 * proposes facts for the workspace the meeting is filed in. The suggestions
 * wait in that workspace's Memory until they are saved or dismissed.
 */
export function SuggestFromMeeting({ meetingId, workspaceId = "general", className, aiPrivate = false }: { meetingId: string; workspaceId?: string; className?: string; aiPrivate?: boolean }) {
  const t = useT("context");
  const state = useMemoryStore((s) => s.suggest[workspaceId]);
  const run = useMemoryStore((s) => s.runSuggest);
  const mine = state?.meetingId === meetingId ? state : undefined;
  const running = state?.status === "running";
  const [choosing, setChoosing] = useState(false);
  const model = useMemoryModel();
  // A meeting kept out of AI is read only after the person says yes, naming the AI that would read it.
  const [asking, setAsking] = useState(false);
  const llmProvider = useConfigStore((s) => s.llmProvider);

  const click = async (confirmPrivate = false) => {
    await run(workspaceId, meetingId, confirmPrivate || undefined);
    const after = useMemoryStore.getState().suggest[workspaceId];
    if (after?.status === "done") showToast(t("memory.suggestFromMeeting.waiting", { count: after.count }), "success");
    else if (after?.status === "none") showToast(t("memory.suggestFromMeeting.nothingNew"), "info");
    else if (after?.status === "failed") showToast(t("memory.suggestFromMeeting.failed", { error: after.error }), "error");
  };

  // An unfiled meeting has no workspace to remember for: file it first.
  if (isUnfiledHome(workspaceId)) {
    return (
      <>
        <Tooltip content={t("memory.suggestFromMeeting.fileFirst")}>
          <span className="inline-flex">
            <Button variant="ghost" disabled aria-describedby="suggest-unfiled-why" className={cn(className)}>
              <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("memory.suggestFromMeeting.button")}
            </Button>
          </span>
        </Tooltip>
        <span id="suggest-unfiled-why" className="sr-only">
          {t("memory.suggestFromMeeting.fileFirst")}
        </span>
      </>
    );
  }

  return (
    <>
      <Tooltip content={t("memory.suggestFromMeeting.help")}>
        <Button variant="ghost" onClick={() => (aiPrivate ? setAsking(true) : void click())} disabled={running} aria-busy={running} className={cn(className)}>
          {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />}
          {running && mine ? t("memory.suggestFromMeeting.reading") : t("memory.suggestFromMeeting.button")}
        </Button>
      </Tooltip>
      <Tooltip content={t("memory.suggestFromMeeting.modelHelp")}>
        <Button variant="ghost" onClick={() => setChoosing(true)} className={cn(className)} aria-label={t("memory.suggestFromMeeting.modelFor", { model: describeModel(model.value) })}>
          {t("memory.suggestFromMeeting.model")}
        </Button>
      </Tooltip>
      <ConfirmDialog
        open={asking}
        title={t("meeting:container.privateAsk.ai.title")}
        body={t("meeting:container.privateAsk.ai.body", { service: aiSend(model.value.provider ?? llmProvider).service })}
        confirmLabel={t("meeting:container.privateAsk.ai.confirm")}
        cancelLabel={t("meeting:container.privateAsk.cancel")}
        onConfirm={() => {
          setAsking(false);
          void click(true);
        }}
        onCancel={() => setAsking(false)}
      />
      <Dialog open={choosing} onClose={() => setChoosing(false)} title={t("memory.model.dialogTitle")} description={t("memory.model.dialogDescription")}>
        <ModelField label={t("memory.model.dialogTitle")} value={model.value} onChange={(v) => void model.change(v)} />
        {model.error && <p className="ui-meta mt-1 text-muted-foreground" role="alert">{model.error}</p>}
      </Dialog>
    </>
  );
}
