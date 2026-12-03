import { useCallback, useState } from "react";
import { useConfigStore } from "../stores/configStore";
import { previewRetention } from "../lib/ipc";
import { showToast } from "../stores/toastStore";
import { describeTotals, periodLabel, removesMore, RETENTION_PERIODS, trashName } from "../lib/retentionConfig";
import type { RetentionConfig, RetentionPeriod, RetentionTotals } from "../lib/types";
import { useT } from "../i18n";
import { ConfirmDialog, Select, SettingRow, Switch } from "../ui";
import { SettingsSection } from "./SettingsSection";

/** A shorter period waits here, with what it would remove, until the person confirms. */
interface Pending {
  next: RetentionConfig;
  totals: RetentionTotals;
}

/**
 * How long recordings and transcripts are kept. "Forever" (the default) removes nothing. A
 * period that can remove more than the saved one is never saved on the first click: the
 * backend counts exactly what it would remove and a dialog asks first.
 */
export function RetentionSettings() {
  const t = useT("settings");
  const retention = useConfigStore((s) => s.retention);
  const setRetention = useConfigStore((s) => s.setRetention);
  const [pending, setPending] = useState<Pending | null>(null);
  const [checking, setChecking] = useState(false);

  const change = useCallback(
    async (next: RetentionConfig) => {
      const current = useConfigStore.getState().retention;
      if (!removesMore(current, next)) {
        setRetention(next);
        return;
      }
      setChecking(true);
      try {
        const totals = await previewRetention(next);
        setPending({ next, totals });
      } catch (err) {
        console.error("[RetentionSettings] Preview failed:", err);
        showToast(t("retention.previewFailed"), "error");
      } finally {
        setChecking(false);
      }
    },
    [setRetention, t],
  );

  const confirm = useCallback(() => {
    if (pending) setRetention(pending.next);
    setPending(null);
  }, [pending, setRetention]);

  const options = RETENTION_PERIODS.map((p) => ({ value: p.value, label: t(`retention.periods.${p.value}`, { defaultValue: p.label }) }));
  const periodName = (p: RetentionPeriod) => t(`retention.periods.${p}`, { defaultValue: periodLabel(p) });
  const lines = pending ? describeTotals(pending.totals) : [];
  const nothingYet = pending !== null && lines.length === 0;
  const trash = trashName();
  const keepForever = retention.transcripts === "forever";

  return (
    <SettingsSection title={t("retention.title")} description={t("retention.description", { trash })}>
      <SettingRow
        label={t("retention.audio.label")}
        help={{ term: "retention", body: t("retention.audio.help", { trash }), defaultValue: periodName("forever") }}
      >
        <Select
          label={t("retention.audio.label")}
          className="w-40"
          value={retention.audio}
          options={options}
          disabled={checking}
          onChange={(v) => void change({ ...retention, audio: v as RetentionPeriod })}
        />
      </SettingRow>

      <SettingRow
        label={t("retention.transcripts.label")}
        help={{ body: t("retention.transcripts.help"), defaultValue: periodName("forever") }}
      >
        <Select
          label={t("retention.transcripts.label")}
          className="w-40"
          value={retention.transcripts}
          options={options}
          disabled={checking}
          onChange={(v) => void change({ ...retention, transcripts: v as RetentionPeriod })}
        />
      </SettingRow>

      <SettingRow
        label={t("retention.deleteMeeting.label")}
        description={keepForever ? t("retention.deleteMeeting.foreverNote") : t("retention.deleteMeeting.description")}
        help={{ body: t("retention.deleteMeeting.help"), defaultValue: t("common:off") }}
        disabled={keepForever}
      >
        <Switch
          checked={retention.deleteMeeting}
          disabled={keepForever || checking}
          onChange={(on) => void change({ ...retention, deleteMeeting: on })}
          aria-label={t("retention.deleteMeeting.label")}
        />
      </SettingRow>

      <ConfirmDialog
        open={pending !== null}
        title={nothingYet ? t("retention.confirm.titleSave") : t("retention.confirm.titleRemove")}
        confirmLabel={nothingYet ? t("retention.confirm.save") : t("retention.confirm.saveAndRemove")}
        tone={nothingYet ? "default" : "danger"}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
        body={
          pending ? (
            <>
              <span className="block">
                {t("retention.confirm.summary", {
                  audio: periodName(pending.next.audio),
                  transcripts: periodName(pending.next.transcripts),
                  context: pending.next.deleteMeeting && pending.next.transcripts !== "forever" ? "wholeMeeting" : "plain",
                })}
              </span>
              {nothingYet ? (
                <span className="mt-2 block">{t("retention.confirm.nothingYet")}</span>
              ) : (
                <span className="mt-2 block">{t("retention.confirm.willRemove")}</span>
              )}
            </>
          ) : undefined
        }
      >
        {lines.length > 0 && (
          <ul className="space-y-1.5 text-sm text-foreground/90" aria-label={t("retention.confirm.listLabel")}>
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
      </ConfirmDialog>
    </SettingsSection>
  );
}
