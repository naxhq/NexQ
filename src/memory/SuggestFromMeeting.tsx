import { useState, type ReactNode } from "react";
import { BookmarkPlus, SlidersHorizontal } from "lucide-react";
import type { MenuItemSpec } from "../ui";
import { Dialog } from "../ui";
import { ModelField, describeModel } from "../models/ModelField";
import { useMemoryModel } from "./useMemoryModel";
import { useMemoryStore } from "./memoryStore";
import { isUnfiledHome } from "../workspace/unfiled";
import { suggestForMeeting } from "./suggestForMeeting";
import { SuggestMemoryAsk } from "./SuggestMemoryAsk";
import { useT } from "../i18n";

/**
 * "Suggest memory" for the meeting details header: one AI call that proposes facts for the workspace the
 * meeting is filed in. The suggestions wait in that workspace's Memory until they are saved or dismissed.
 *
 * It gives back two menu items (the action and the choice of model) and the dialogs they open. Render
 * `dialogs` outside the menu, so they stay when the menu closes. A meeting kept out of AI asks first,
 * naming the AI that would read it.
 */
export function useSuggestFromMeeting({
  meetingId,
  workspaceId = "general",
  aiPrivate = false,
  blockedReason,
}: {
  meetingId: string;
  workspaceId?: string;
  aiPrivate?: boolean;
  /** Why the action is off for now (the meeting is still live, it has no transcript): said on hover. */
  blockedReason?: string | null;
}): { suggest: MenuItemSpec; model: MenuItemSpec; running: boolean; dialogs: ReactNode } {
  const t = useT("context");
  const state = useMemoryStore((s) => s.suggest[workspaceId]);
  const mine = state?.meetingId === meetingId ? state : undefined;
  const running = state?.status === "running";
  const [choosing, setChoosing] = useState(false);
  const [asking, setAsking] = useState(false);
  const memoryModel = useMemoryModel();
  const unfiled = isUnfiledHome(workspaceId);

  const run = (confirmPrivate = false) => suggestForMeeting(workspaceId, meetingId, { confirmPrivate });

  // An unfiled meeting has no workspace to remember for: file it first.
  const why = unfiled ? t("memory.suggestFromMeeting.fileFirst") : (blockedReason ?? null);
  const suggest: MenuItemSpec = {
    id: "suggest-memory",
    label: running && mine ? t("memory.suggestFromMeeting.reading") : t("memory.suggestFromMeeting.button"),
    help: why ?? (running && !mine ? t("memory.suggestFromMeeting.busy") : t("memory.suggestFromMeeting.help")),
    icon: BookmarkPlus,
    tone: "ai",
    disabled: why !== null || running,
    onSelect: () => (aiPrivate ? setAsking(true) : void run()),
  };
  const model: MenuItemSpec = {
    id: "memory-model",
    label: t("memory.suggestFromMeeting.model"),
    help: t("memory.suggestFromMeeting.modelHelp"),
    hint: describeModel(memoryModel.value),
    icon: SlidersHorizontal,
    onSelect: () => setChoosing(true),
  };

  const dialogs = (
    <>
      <SuggestMemoryAsk
        open={asking}
        onConfirm={() => {
          setAsking(false);
          void run(true);
        }}
        onCancel={() => setAsking(false)}
      />
      <Dialog open={choosing} onClose={() => setChoosing(false)} title={t("memory.model.dialogTitle")} description={t("memory.model.dialogDescription")}>
        <ModelField label={t("memory.model.dialogTitle")} value={memoryModel.value} onChange={(v) => void memoryModel.change(v)} />
        {memoryModel.error && (
          <p className="ui-meta mt-1 text-muted-foreground" role="alert">
            {memoryModel.error}
          </p>
        )}
      </Dialog>
    </>
  );

  return { suggest, model, running, dialogs };
}
