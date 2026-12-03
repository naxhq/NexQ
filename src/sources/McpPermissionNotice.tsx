import { useT } from "../i18n";
import { Button, Tooltip } from "../ui";
import { SourcesModal } from "./SourcesModal";

/** Shown once, the first time a server is added. */
export function McpPermissionNotice({ onDismiss }: { onDismiss: () => void }) {
  const t = useT("settings-sources");
  return (
    <SourcesModal title={t("notice.title")} onClose={onDismiss} hideClose>
      <div className="space-y-3 text-xs leading-relaxed text-muted-foreground">
        <p>{t("notice.autoUse")}</p>
        <p>{t("notice.review")}</p>
        <p>{t("notice.treatAsInfo")}</p>
      </div>
      <div className="mt-4 flex justify-end">
        <Tooltip content={t("notice.gotItHelp")}>
          <Button variant="primary" onClick={onDismiss}>
            {t("notice.gotIt")}
          </Button>
        </Tooltip>
      </div>
    </SourcesModal>
  );
}
