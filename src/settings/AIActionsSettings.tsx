import { useState, useEffect, useCallback, useMemo } from "react";
import { useAIActionsStore } from "../stores/aiActionsStore";
import { useConfigStore } from "../stores/configStore";
import type { ActionConfig, InstructionPresets } from "../lib/types";
import { ChevronDown, ChevronRight, RotateCcw, Trash2, Plus } from "lucide-react";
import { cliAgentName, isCliAgent } from "../lib/cliAgents";
import { useT } from "../i18n";
import { actionDisplayName } from "../lib/actionNames";
import { Button, IconButton, Segmented, Select, SettingRow, Switch, Tooltip } from "../ui";
import { SettingsSection } from "./SettingsSection";

// ─── Constants ───────────────────────────────────────────

const BUILT_IN_MODES = ["Assist", "WhatToSay", "Shorten", "FollowUp", "Recap", "AskQuestion"];

const TONES = ["Professional", "Casual", "Formal", "Friendly", "Direct"] as const;
const FORMATS = ["bullets", "paragraphs", "numbered", "oneliner"] as const;
const LENGTHS = ["brief", "standard", "detailed"] as const;

const TOP_K_VALUES = [3, 5, 7, 10, 15, 20];

const FIELD =
  "w-full rounded-lg border border-border/50 bg-secondary/30 px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-ring focus:outline-none focus:ring-1 focus:ring-primary/20";

// ─── Helpers ─────────────────────────────────────────────

function secsToMin(secs: number): number {
  return Math.round(secs / 60);
}

function minToSecs(min: number): number {
  return min * 60;
}

const RANGE = "min-w-0 flex-1 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50";

// ─── Main Component ──────────────────────────────────────

export function AIActionsSettings() {
  const t = useT("settings-ai");
  const configs = useAIActionsStore((s) => s.configs);
  const loadConfigs = useAIActionsStore((s) => s.loadConfigs);
  const updateGlobalDefaults = useAIActionsStore((s) => s.updateGlobalDefaults);
  const updateActionConfig = useAIActionsStore((s) => s.updateActionConfig);
  const resetActionPrompt = useAIActionsStore((s) => s.resetActionPrompt);
  const addCustomAction = useAIActionsStore((s) => s.addCustomAction);
  const removeCustomAction = useAIActionsStore((s) => s.removeCustomAction);
  const setInstructionPresets = useAIActionsStore((s) => s.setInstructionPresets);
  const setCustomInstructions = useAIActionsStore((s) => s.setCustomInstructions);
  // CLI agent sessions get the transcript as deltas and run without
  // temperature or tools, so those controls don't apply.
  const agentName = useConfigStore((s) => (isCliAgent(s.llmProvider) ? cliAgentName(s.llmProvider) : null));
  const cliActive = agentName !== null;

  const [expandedActions, setExpandedActions] = useState<Record<string, boolean>>({});
  const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});
  const [showNewActionForm, setShowNewActionForm] = useState(false);
  const [newActionName, setNewActionName] = useState("");
  const [newActionPrompt, setNewActionPrompt] = useState("");

  useEffect(() => {
    loadConfigs();
  }, []);

  const toggleExpanded = useCallback((mode: string) => {
    setExpandedActions((prev) => ({ ...prev, [mode]: !prev[mode] }));
  }, []);

  const toggleOverride = useCallback((mode: string) => {
    setExpandedOverrides((prev) => ({ ...prev, [mode]: !prev[mode] }));
  }, []);

  const handlePresetToggle = useCallback(
    (category: keyof InstructionPresets, value: string) => {
      const current = configs.instructionPresets[category];
      const newPresets: InstructionPresets = {
        ...configs.instructionPresets,
        [category]: current === value ? null : value,
      };
      setInstructionPresets(newPresets);
    },
    [configs.instructionPresets, setInstructionPresets]
  );

  const handleOpinionChange = useCallback(
    (value: string | null) => {
      setInstructionPresets({ ...configs.instructionPresets, opinion: value });
    },
    [configs.instructionPresets, setInstructionPresets]
  );

  const handleGlobalDefaultChange = useCallback(
    (key: string, value: number | boolean) => {
      updateGlobalDefaults({ [key]: value });
    },
    [updateGlobalDefaults]
  );

  const handleAddCustomAction = useCallback(() => {
    if (!newActionName.trim() || !newActionPrompt.trim()) return;
    addCustomAction(newActionName.trim(), newActionPrompt.trim());
    setNewActionName("");
    setNewActionPrompt("");
    setShowNewActionForm(false);
  }, [newActionName, newActionPrompt, addCustomAction]);

  const builtInActions = useMemo(() => BUILT_IN_MODES.map((mode) => configs.actions[mode]).filter(Boolean), [configs.actions]);

  const customActions = useMemo(() => Object.values(configs.actions).filter((a) => !a.isBuiltIn), [configs.actions]);

  const instructionTokens = useMemo(() => Math.ceil(configs.customInstructions.length / 4), [configs.customInstructions]);

  const presetSummary = useMemo(() => {
    const parts: string[] = [];
    const p = configs.instructionPresets;
    if (p.tone) parts.push(t("style.summary.tone", { tone: t(`style.tone.options.${p.tone}`, { defaultValue: p.tone }) }));
    // A preset this build does not know has no sentence: it adds nothing rather than English.
    const formatLine = p.format ? t(`style.summary.${p.format}`, { defaultValue: "" }) : "";
    if (formatLine) parts.push(formatLine);
    const lengthLine = p.length ? t(`style.summary.${p.length}`, { defaultValue: "" }) : "";
    if (lengthLine) parts.push(lengthLine);
    if (p.opinion === "add") parts.push(t("style.summary.opinion"));
    return parts.join(" ");
  }, [configs.instructionPresets, t]);

  const globalWindowMin = secsToMin(configs.globalDefaults.transcriptWindowSeconds);
  const unusedWithCli = agentName ? t("behavior.cliUnused", { agent: agentName }) : undefined;

  const presetOptions = (group: "tone" | "format" | "length", values: readonly string[]) =>
    values.map((v) => ({ value: v, label: t(`style.${group}.options.${v}`) }));

  return (
    <div className="space-y-5">
      {/* ═══ Two-column grid: Response Style │ Behavior + Context ═══ */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* ─── Left Column: Response Style ─── */}
        <SettingsSection title={t("style.title")} description={t("style.description")}>
          <SettingRow
            label={t("style.tone.label")}
            help={{ body: t("style.tone.help"), defaultValue: t("style.tone.default") }}
            layout="stacked"
          >
            <Segmented
              label={t("style.tone.label")}
              value={configs.instructionPresets.tone ?? ""}
              onChange={(v) => handlePresetToggle("tone", v)}
              options={presetOptions("tone", TONES)}
              className="max-w-full flex-wrap"
            />
          </SettingRow>

          <SettingRow
            label={t("style.format.label")}
            help={{ body: t("style.format.help"), defaultValue: t("style.format.default") }}
            layout="stacked"
          >
            <Segmented
              label={t("style.format.label")}
              value={configs.instructionPresets.format ?? ""}
              onChange={(v) => handlePresetToggle("format", v)}
              options={presetOptions("format", FORMATS)}
              className="max-w-full flex-wrap"
            />
          </SettingRow>

          <SettingRow
            label={t("style.length.label")}
            help={{ body: t("style.length.help"), defaultValue: t("style.length.default") }}
            layout="stacked"
          >
            <Segmented
              label={t("style.length.label")}
              value={configs.instructionPresets.length ?? ""}
              onChange={(v) => handlePresetToggle("length", v)}
              options={presetOptions("length", LENGTHS)}
              className="max-w-full flex-wrap"
            />
          </SettingRow>

          <SettingRow
            label={t("style.perspective.label")}
            help={{ body: t("style.perspective.help"), defaultValue: t("style.perspective.default") }}
            layout="stacked"
          >
            <Segmented
              label={t("style.perspective.label")}
              value={configs.instructionPresets.opinion ?? "factual"}
              onChange={(v) => handleOpinionChange(v === "add" ? "add" : null)}
              options={[
                { value: "factual", label: t("style.perspective.options.factual") },
                { value: "add", label: t("style.perspective.options.add") },
              ]}
              className="max-w-full flex-wrap"
            />
          </SettingRow>

          {presetSummary && (
            <div className="flex items-center gap-2 rounded-lg border border-primary/10 bg-primary/5 px-3 py-2">
              <span className="shrink-0 text-meta font-semibold uppercase tracking-wider text-primary/80">{t("style.summary.label")}</span>
              <span className="text-xs text-foreground/80">{presetSummary}</span>
            </div>
          )}

          <SettingRow
            label={t("style.instructions.label")}
            description={
              <span className="tabular-nums">
                {t("style.instructions.chars", { n: configs.customInstructions.length })}
                {" · "}
                {t("style.instructions.tokens", { n: instructionTokens })}
              </span>
            }
            help={{ body: t("style.instructions.help"), defaultValue: t("style.instructions.default") }}
            layout="stacked"
          >
            {({ controlId }) => (
              <textarea
                id={controlId}
                rows={3}
                value={configs.customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                placeholder={t("style.instructions.placeholder")}
                className={`${FIELD} resize-none py-2.5`}
              />
            )}
          </SettingRow>
        </SettingsSection>

        {/* ─── Right Column: Behavior + Context ─── */}
        <div className="space-y-5">
          <SettingsSection title={t("behavior.title")} description={t("behavior.description")}>
            <SettingRow
              label={t("behavior.questionDetection.label")}
              help={{ body: t("behavior.questionDetection.help"), defaultValue: t("common:on") }}
            >
              <Switch
                checked={configs.globalDefaults.questionDetection}
                onChange={(v) => handleGlobalDefaultChange("questionDetection", v)}
                aria-label={t("behavior.questionDetection.label")}
              />
            </SettingRow>

            <SettingRow
              label={t("behavior.autoAnswer.label")}
              help={{ body: t("behavior.autoAnswer.help"), defaultValue: t("common:off") }}
              disabled={!configs.globalDefaults.questionDetection}
              disabledReason={configs.globalDefaults.questionDetection ? undefined : t("behavior.autoAnswer.disabledReason")}
            >
              <Switch
                checked={configs.globalDefaults.autoTrigger}
                onChange={(v) => handleGlobalDefaultChange("autoTrigger", v)}
                disabled={!configs.globalDefaults.questionDetection}
                aria-label={t("behavior.autoAnswer.label")}
              />
            </SettingRow>

            <SettingRow
              label={t("behavior.ignoreCallChecks.label")}
              help={{ body: t("behavior.ignoreCallChecks.help"), defaultValue: t("common:on") }}
            >
              <Switch
                checked={configs.globalDefaults.ignoreCallChecks}
                onChange={(v) => handleGlobalDefaultChange("ignoreCallChecks", v)}
                aria-label={t("behavior.ignoreCallChecks.label")}
              />
            </SettingRow>

            <SettingRow
              label={t("behavior.ignoredQuestionPhrases.label")}
              description={t("behavior.ignoredQuestionPhrases.description")}
              help={{ body: t("behavior.ignoredQuestionPhrases.help") }}
              layout="stacked"
            >
              {({ controlId, describedBy }) => (
                <textarea
                  id={controlId}
                  aria-describedby={describedBy}
                  rows={3}
                  value={configs.globalDefaults.ignoredQuestionPhrases}
                  onChange={(e) => updateGlobalDefaults({ ignoredQuestionPhrases: e.currentTarget.value })}
                  placeholder={t("behavior.ignoredQuestionPhrases.placeholder")}
                  className={FIELD + " resize-y py-2.5"}
                />
              )}
            </SettingRow>

            <SettingRow
              label={t("behavior.temperature.label")}
              help={{ body: t("behavior.temperature.help"), defaultValue: "0.3" }}
              disabled={cliActive}
              disabledReason={unusedWithCli}
              layout="stacked"
            >
              {({ controlId }) => (
                <div>
                  <div className="flex items-center gap-3">
                    <input
                      id={controlId}
                      type="range"
                      min={0}
                      max={1}
                      step={0.1}
                      value={configs.globalDefaults.temperature}
                      disabled={cliActive}
                      onChange={(e) => handleGlobalDefaultChange("temperature", Number(e.target.value))}
                      className={RANGE}
                    />
                    <span className="rounded-md bg-secondary/50 px-2 py-0.5 text-xs font-medium tabular-nums text-foreground">
                      {configs.globalDefaults.temperature.toFixed(1)}
                    </span>
                  </div>
                  <div className="mt-1 flex justify-between text-meta text-muted-foreground/70">
                    <span>{t("behavior.temperature.precise")}</span>
                    <span>{t("behavior.temperature.creative")}</span>
                  </div>
                </div>
              )}
            </SettingRow>
          </SettingsSection>

          <SettingsSection title={t("context.title")} description={t("context.description")}>
            <SettingRow
              label={t("context.transcriptWindow.label")}
              help={{ body: t("context.transcriptWindow.help"), defaultValue: t("context.transcriptWindow.value", { n: 5 }) }}
              disabled={cliActive}
              disabledReason={unusedWithCli}
              layout="stacked"
            >
              {({ controlId }) => (
                <div>
                  <div className="flex items-center gap-3">
                    <input
                      id={controlId}
                      type="range"
                      min={1}
                      max={30}
                      step={1}
                      value={globalWindowMin}
                      disabled={cliActive}
                      onChange={(e) => handleGlobalDefaultChange("transcriptWindowSeconds", minToSecs(Number(e.target.value)))}
                      className={RANGE}
                    />
                    <span className="rounded-md bg-secondary/50 px-2 py-0.5 text-xs font-medium tabular-nums text-foreground">
                      {t("context.transcriptWindow.value", { n: globalWindowMin })}
                    </span>
                  </div>
                  <div className="mt-1 flex justify-between text-meta text-muted-foreground/70">
                    <span>{t("context.transcriptWindow.scaleMin")}</span>
                    <span>{t("context.transcriptWindow.scaleMax")}</span>
                  </div>
                </div>
              )}
            </SettingRow>

            <SettingRow
              label={t("context.ragChunks.label")}
              description={t("context.ragChunks.description")}
              help={{ body: t("context.ragChunks.help") }}
            >
              <span className="text-xs text-muted-foreground/70">{t("context.ragChunks.pointer")}</span>
            </SettingRow>
          </SettingsSection>
        </div>
      </div>

      {/* ═══ Actions (full width) ═══ */}
      <SettingsSection title={t("actions.title")} description={t("actions.description")}>
        <div>
          <h4 className="mb-2 text-meta font-semibold uppercase tracking-wider text-muted-foreground/70">
            {t("actions.builtIn", { n: builtInActions.length })}
          </h4>
          <div className="divide-y divide-border/20 overflow-hidden rounded-lg border border-border/20">
            {builtInActions.map((action) => (
              <ActionCard
                key={action.mode}
                action={action}
                description={t(`actions.descriptions.${action.mode}`, { defaultValue: "" }) || undefined}
                isExpanded={!!expandedActions[action.mode]}
                isOverrideExpanded={!!expandedOverrides[action.mode]}
                onToggleExpand={() => toggleExpanded(action.mode)}
                onToggleOverride={() => toggleOverride(action.mode)}
                onToggleVisible={(visible) => updateActionConfig(action.mode, { visible })}
                onPromptChange={(systemPrompt) => updateActionConfig(action.mode, { systemPrompt, isDefaultPrompt: false })}
                onResetPrompt={() => resetActionPrompt(action.mode)}
                onContextToggle={(k, v) => updateActionConfig(action.mode, { [k]: v })}
                onOverrideChange={(k, v) => updateActionConfig(action.mode, { [k]: v })}
                unusedWithCli={unusedWithCli}
              />
            ))}
          </div>
        </div>

        <div>
          <h4 className="mb-2 text-meta font-semibold uppercase tracking-wider text-muted-foreground/70">
            {t("actions.custom", { n: customActions.length })}
          </h4>

          {customActions.length > 0 && (
            <div className="divide-y divide-border/20 overflow-hidden rounded-lg border border-border/20">
              {customActions.map((action) => (
                <ActionCard
                  key={action.mode}
                  action={action}
                  isExpanded={!!expandedActions[action.mode]}
                  isOverrideExpanded={!!expandedOverrides[action.mode]}
                  onToggleExpand={() => toggleExpanded(action.mode)}
                  onToggleOverride={() => toggleOverride(action.mode)}
                  onToggleVisible={(visible) => updateActionConfig(action.mode, { visible })}
                  onPromptChange={(systemPrompt) => updateActionConfig(action.mode, { systemPrompt, isDefaultPrompt: false })}
                  onResetPrompt={undefined}
                  onContextToggle={(k, v) => updateActionConfig(action.mode, { [k]: v })}
                  onOverrideChange={(k, v) => updateActionConfig(action.mode, { [k]: v })}
                  unusedWithCli={unusedWithCli}
                  onDelete={() => removeCustomAction(action.mode)}
                />
              ))}
            </div>
          )}

          {customActions.length === 0 && !showNewActionForm && (
            <p className="py-2 text-center text-meta text-muted-foreground/60">{t("actions.noCustom")}</p>
          )}

          {showNewActionForm && (
            <div className="rounded-lg border border-border/40 bg-secondary/20 px-3.5 py-2">
              <div className="divide-y divide-border/20">
                <SettingRow label={t("actions.new.name.label")} help={{ body: t("actions.new.name.help") }} layout="stacked">
                  {({ controlId }) => (
                    <input
                      id={controlId}
                      type="text"
                      value={newActionName}
                      onChange={(e) => setNewActionName(e.target.value)}
                      placeholder={t("actions.new.name.placeholder")}
                      className={FIELD}
                    />
                  )}
                </SettingRow>
                <SettingRow label={t("actions.new.prompt.label")} help={{ body: t("actions.new.prompt.help") }} layout="stacked">
                  {({ controlId }) => (
                    <textarea
                      id={controlId}
                      rows={3}
                      value={newActionPrompt}
                      onChange={(e) => setNewActionPrompt(e.target.value)}
                      placeholder={t("actions.new.prompt.placeholder")}
                      className={`${FIELD} resize-none py-2.5`}
                    />
                  )}
                </SettingRow>
              </div>
              <div className="flex gap-2 pb-1 pt-2">
                <Tooltip content={t("actions.new.addTip")}>
                  <Button variant="primary" size="sm" onClick={handleAddCustomAction} disabled={!newActionName.trim() || !newActionPrompt.trim()}>
                    <Plus className="h-3 w-3" aria-hidden />
                    {t("actions.new.add")}
                  </Button>
                </Tooltip>
                <Tooltip content={t("actions.new.cancelTip")}>
                  <Button
                    size="sm"
                    onClick={() => {
                      setShowNewActionForm(false);
                      setNewActionName("");
                      setNewActionPrompt("");
                    }}
                  >
                    {t("actions.new.cancel")}
                  </Button>
                </Tooltip>
              </div>
            </div>
          )}

          {!showNewActionForm && (
            <Tooltip content={t("actions.new.openTip")}>
              <button
                type="button"
                onClick={() => setShowNewActionForm(true)}
                className="ui-focus mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border/50 py-2 text-xs font-medium text-muted-foreground outline-none transition-colors duration-150 hover:border-primary/30 hover:text-primary"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />
                {t("actions.new.open")}
              </button>
            </Tooltip>
          )}
        </div>
      </SettingsSection>
    </div>
  );
}

// ─── Action Card ─────────────────────────────────────────

interface ActionCardProps {
  action: ActionConfig;
  description?: string;
  isExpanded: boolean;
  isOverrideExpanded: boolean;
  onToggleExpand: () => void;
  onToggleOverride: () => void;
  onToggleVisible: (visible: boolean) => void;
  onPromptChange: (prompt: string) => void;
  onResetPrompt: (() => void) | undefined;
  onContextToggle: (key: string, value: boolean) => void;
  onOverrideChange: (key: string, value: number | null) => void;
  /** Set while a CLI agent is active: why web search, transcript window and temperature don't apply. */
  unusedWithCli: string | undefined;
  onDelete?: () => void;
}

function ActionCard({
  action,
  description,
  isExpanded,
  isOverrideExpanded,
  onToggleExpand,
  onToggleOverride,
  onToggleVisible,
  onPromptChange,
  onResetPrompt,
  onContextToggle,
  onOverrideChange,
  unusedWithCli,
  onDelete,
}: ActionCardProps) {
  const t = useT("settings-ai");
  const cliActive = unusedWithCli !== undefined;
  const actionName = actionDisplayName(action, t);
  const Chevron = isExpanded ? ChevronDown : ChevronRight;
  const OverrideChevron = isOverrideExpanded ? ChevronDown : ChevronRight;

  const windowDisplayMin =
    action.transcriptWindowSeconds !== null ? (action.transcriptWindowSeconds === 0 ? 0 : secsToMin(action.transcriptWindowSeconds)) : null;

  const windowText =
    action.transcriptWindowSeconds === null
      ? t("actions.override.default")
      : action.transcriptWindowSeconds === 0
        ? t("actions.override.all")
        : t("context.transcriptWindow.value", { n: secsToMin(action.transcriptWindowSeconds) });

  const sources: Array<{ key: string; id: string; checked: boolean; unused?: boolean }> = [
    { key: "includeTranscript", id: "transcript", checked: action.includeTranscript },
    { key: "includeRagChunks", id: "ragChunks", checked: action.includeRagChunks },
    { key: "includeCustomInstructions", id: "customInstructions", checked: action.includeCustomInstructions },
    { key: "includeDetectedQuestion", id: "detectedQuestion", checked: action.includeDetectedQuestion },
    { key: "webSearch", id: "webSearch", checked: action.webSearch, unused: cliActive },
  ];

  return (
    <div>
      {/* Header row: name, expand, delete (custom only), visible switch */}
      <div className="px-3.5">
        <SettingRow
          label={actionName}
          description={description ?? action.mode}
          help={{ body: t("actions.row.help"), defaultValue: t("common:on") }}
        >
          <div className="flex items-center gap-2">
            {onDelete && (
              <Tooltip content={t("actions.row.deleteTip")}>
                <IconButton aria-label={t("actions.row.delete", { name: actionName })} onClick={onDelete} className="hover:text-destructive">
                  <Trash2 className="h-3 w-3" aria-hidden />
                </IconButton>
              </Tooltip>
            )}
            <Tooltip content={isExpanded ? t("actions.row.collapseTip") : t("actions.row.expandTip")}>
              <IconButton
                aria-label={isExpanded ? t("actions.row.collapse", { name: actionName }) : t("actions.row.expand", { name: actionName })}
                aria-expanded={isExpanded}
                onClick={onToggleExpand}
              >
                <Chevron className="h-3 w-3" aria-hidden />
              </IconButton>
            </Tooltip>
            <Switch checked={action.visible} onChange={onToggleVisible} aria-label={t("actions.row.visibleLabel", { name: actionName })} />
          </div>
        </SettingRow>
      </div>

      {/* Expanded configuration */}
      {isExpanded && (
        <div className="divide-y divide-border/20 border-t border-border/20 bg-secondary/10 px-3.5 py-1">
          <SettingRow
            label={t("actions.prompt.label")}
            help={{ body: t("actions.prompt.help") }}
            layout="stacked"
          >
            {({ controlId }) => (
              <div>
                <textarea
                  id={controlId}
                  rows={3}
                  value={action.systemPrompt}
                  onChange={(e) => onPromptChange(e.target.value)}
                  className={`${FIELD} resize-none py-2.5`}
                />
                {onResetPrompt && (
                  <div className="mt-1.5 flex justify-end">
                    <Tooltip content={t("actions.prompt.resetTip")}>
                      <button
                        type="button"
                        onClick={onResetPrompt}
                        disabled={action.isDefaultPrompt}
                        className="ui-focus flex items-center gap-1 text-meta font-medium text-muted-foreground outline-none transition-colors duration-150 hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden />
                        {t("actions.prompt.reset")}
                      </button>
                    </Tooltip>
                  </div>
                )}
              </div>
            )}
          </SettingRow>

          {/* Context sources */}
          {sources.map(({ key, id, checked, unused }) => (
            <SettingRow
              key={key}
              label={t(`actions.sources.${id}.label`)}
              help={{ body: t(`actions.sources.${id}.help`) }}
              disabled={unused}
              disabledReason={unused ? unusedWithCli : undefined}
            >
              <Switch checked={checked} onChange={(v) => onContextToggle(key, v)} disabled={unused} aria-label={t(`actions.sources.${id}.label`)} />
            </SettingRow>
          ))}

          {/* Override defaults */}
          <div className="py-2">
            <Tooltip content={isOverrideExpanded ? t("actions.override.closeTip") : t("actions.override.openTip")}>
              <button
                type="button"
                onClick={onToggleOverride}
                aria-expanded={isOverrideExpanded}
                className="ui-focus flex items-center gap-1.5 text-xs font-medium text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground"
              >
                <OverrideChevron className="h-3 w-3" aria-hidden />
                {t("actions.override.title")}
              </button>
            </Tooltip>
          </div>

          {isOverrideExpanded && (
            <>
              <SettingRow
                label={t("actions.override.window.label")}
                help={{ body: t("actions.override.window.help"), defaultValue: t("actions.override.default") }}
                disabled={cliActive}
                disabledReason={unusedWithCli}
                layout="stacked"
              >
                {({ controlId }) => (
                  <div>
                    <div className="flex items-center gap-3">
                      <Switch
                        checked={action.transcriptWindowSeconds !== null}
                        disabled={cliActive}
                        onChange={(on) => onOverrideChange("transcriptWindowSeconds", on ? 120 : null)}
                        aria-label={t("actions.override.window.switch")}
                      />
                      {action.transcriptWindowSeconds !== null && (
                        <input
                          id={controlId}
                          type="range"
                          min={0}
                          max={30}
                          step={1}
                          value={windowDisplayMin ?? 2}
                          disabled={cliActive}
                          onChange={(e) => {
                            const min = Number(e.target.value);
                            onOverrideChange("transcriptWindowSeconds", min === 0 ? 0 : minToSecs(min));
                          }}
                          className={RANGE}
                        />
                      )}
                      <span className="rounded bg-secondary/50 px-1.5 py-0.5 text-meta font-medium tabular-nums text-foreground">{windowText}</span>
                    </div>
                    {action.transcriptWindowSeconds !== null && (
                      <div className="mt-1 flex justify-between pl-11 text-meta text-muted-foreground/60">
                        <span>{t("actions.override.all")}</span>
                        <span>{t("actions.override.window.scaleMax")}</span>
                      </div>
                    )}
                  </div>
                )}
              </SettingRow>

              <SettingRow label={t("actions.override.topK.label")} help={{ body: t("actions.override.topK.help"), defaultValue: t("actions.override.default") }}>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={action.ragTopK !== null}
                    onChange={(on) => onOverrideChange("ragTopK", on ? 5 : null)}
                    aria-label={t("actions.override.topK.switch")}
                  />
                  {action.ragTopK !== null && (
                    <Select
                      label={t("actions.override.topK.select")}
                      value={String(action.ragTopK)}
                      onChange={(v) => onOverrideChange("ragTopK", Number(v))}
                      options={TOP_K_VALUES.map((v) => ({ value: String(v), label: String(v) }))}
                      className="w-20"
                    />
                  )}
                </div>
              </SettingRow>

              <SettingRow
                label={t("actions.override.temperature.label")}
                help={{ body: t("actions.override.temperature.help"), defaultValue: t("actions.override.default") }}
                disabled={cliActive}
                disabledReason={unusedWithCli}
                layout="stacked"
              >
                {({ controlId }) => (
                  <div className="flex items-center gap-3">
                    <Switch
                      checked={action.temperature !== null}
                      disabled={cliActive}
                      onChange={(on) => onOverrideChange("temperature", on ? 0.3 : null)}
                      aria-label={t("actions.override.temperature.switch")}
                    />
                    {action.temperature !== null && (
                      <input
                        id={controlId}
                        type="range"
                        min={0}
                        max={1}
                        step={0.1}
                        value={action.temperature}
                        disabled={cliActive}
                        onChange={(e) => onOverrideChange("temperature", Number(e.target.value))}
                        className={RANGE}
                      />
                    )}
                    <span className="rounded bg-secondary/50 px-1.5 py-0.5 text-meta font-medium tabular-nums text-foreground">
                      {action.temperature === null ? t("actions.override.default") : action.temperature.toFixed(1)}
                    </span>
                  </div>
                )}
              </SettingRow>
            </>
          )}
        </div>
      )}
    </div>
  );
}
