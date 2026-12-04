import { EmptyState, Button } from "../../ui";
import { useT } from "../../i18n";

/** What the panel shows before there is a note: loading, a failed load, or the first-note invitation. */
export function PanelEmpty({
  loading,
  error,
  onRetry,
  onStart,
}: {
  loading: boolean;
  error?: string | null;
  onRetry: () => void;
  onStart: () => void;
}) {
  const t = useT("talkingPoints");
  if (loading) {
    return (
      <div className="ui-body p-4 text-muted-foreground" role="status">
        {t("panelEmpty.loading")}
      </div>
    );
  }
  if (error) {
    return (
      <EmptyState
        title={t("panelEmpty.loadFailed")}
        body={error}
        action={
          <Button variant="primary" onClick={onRetry}>
            {t("actions.tryAgain")}
          </Button>
        }
      />
    );
  }
  return (
    <div className="flex h-full items-center">
      <EmptyState
        title={t("panelEmpty.title")}
        body={t("panelEmpty.body")}
        action={
          <Button variant="primary" onClick={onStart}>
            {t("panelEmpty.write")}
          </Button>
        }
      />
    </div>
  );
}
