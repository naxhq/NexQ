import { useState, useCallback } from "react";
import type { Meeting } from "../../lib/types";
import {
  exportMeetingAsMarkdown,
  exportMeetingAsSRT,
  exportMeetingAsVTT,
  exportMeetingAsJSON,
  exportMeetingScenario,
  getScenarioExportFormat,
} from "../../lib/export";
import { Button, Menu, Tooltip, type MenuItemSpec } from "../../ui";
import { scenarioDisplayName, useScenarioStore } from "../../stores/scenarioStore";
import { useT } from "../../i18n";
import { KeyActionTip } from "../KeyActionTip";
import { Download, FileText, Subtitles, Braces, ChevronDown, Loader2, FileCog } from "lucide-react";

interface ExportDropdownProps {
  meeting: Meeting;
}

/**
 * "Export": the formats a meeting can be saved in, one menu (the app's own, so keys, hover help and
 * placement match the others). The scenario format shows only for a meeting that has one.
 */
export function ExportDropdown({ meeting }: ExportDropdownProps) {
  const t = useT("meeting");
  const [loading, setLoading] = useState(false);

  const run = useCallback(async (action: () => Promise<boolean>) => {
    setLoading(true);
    try {
      await action();
    } finally {
      setLoading(false);
    }
  }, []);

  const customScenarios = useScenarioStore((s) => s.customScenarios);
  const scenarioFmt = getScenarioExportFormat(meeting.ai_scenario);

  const format = (id: string, key: "markdown" | "srt" | "vtt" | "json", icon: MenuItemSpec["icon"], action: () => Promise<boolean>): MenuItemSpec => ({
    id,
    label: t(`export.formats.${key}.label`),
    help: t(`export.formats.${key}.description`),
    icon,
    onSelect: () => void run(action),
  });

  const items: MenuItemSpec[] = [
    { ...format("markdown", "markdown", FileText, () => exportMeetingAsMarkdown(meeting)), section: t("export.exportAs") },
    format("srt", "srt", Subtitles, () => exportMeetingAsSRT(meeting)),
    format("vtt", "vtt", Subtitles, () => exportMeetingAsVTT(meeting)),
    format("json", "json", Braces, () => exportMeetingAsJSON(meeting)),
    ...(scenarioFmt
      ? [
          {
            id: "scenario",
            label: scenarioFmt.label,
            help: t("export.formattedFor", { scenario: scenarioDisplayName(meeting.ai_scenario ?? "", customScenarios) }),
            icon: FileCog,
            separatorBefore: true,
            onSelect: () => void run(() => exportMeetingScenario(meeting)),
          } satisfies MenuItemSpec,
        ]
      : []),
  ];

  return (
    <Menu
      label={t("export.options")}
      items={items}
      align="end"
      renderTrigger={(props) => (
        <Tooltip content={<KeyActionTip name={t("export.button")} effect={t("help.export")} />}>
          <Button {...props} size="sm" variant="ghost" disabled={loading} aria-label={t("export.meeting")}>
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Download className="h-3.5 w-3.5" aria-hidden="true" />}
            <span className="meeting-actions-label">{t("export.button")}</span>
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          </Button>
        </Tooltip>
      )}
    />
  );
}
