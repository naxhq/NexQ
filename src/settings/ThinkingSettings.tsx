import { useEffect, useId, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useConfigStore } from "../stores/configStore";
import type { LLMProviderType, ThinkingSetting } from "../lib/types";
import {
  THINKING_OPTIONS,
  extraJsonError,
  normalizeThinking,
  supportsExtraJson,
  supportsThinking,
} from "../lib/llmRequestOptions";
import { useT } from "../i18n";
import { Select, SettingRow, Tooltip } from "../ui";
import { SettingsSection } from "./SettingsSection";

/**
 * Per-provider "Thinking" choice, plus (Ollama, LM Studio, OpenRouter, custom)
 * an advanced "Extra request JSON" merged into the request. Both are saved with
 * the provider and shared with every window.
 */
export function ThinkingSettings({ provider }: { provider: LLMProviderType }) {
  const t = useT("settings");
  const thinking = useConfigStore((s) => s.llmThinking[provider]) ?? "auto";
  const savedJson = useConfigStore((s) => s.llmExtraRequestJson[provider]) ?? "";
  const setThinking = useConfigStore((s) => s.setLlmThinking);
  const setExtraJson = useConfigStore((s) => s.setLlmExtraRequestJson);

  const errorId = useId();
  const advancedId = useId();

  const [draft, setDraft] = useState(savedJson);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  // Another window changed it, or another provider is shown: follow the saved value,
  // unless this draft is an unsaved invalid edit in progress.
  const draftError = extraJsonError(draft);
  useEffect(() => {
    setDraft((current) => (extraJsonError(current) === null || current === savedJson ? savedJson : current));
  }, [savedJson, provider]);

  if (!supportsThinking(provider)) return null;
  const showJson = supportsExtraJson(provider);

  return (
    <SettingsSection>
      <SettingRow
        label={t("thinking.label")}
        description={t("thinking.description")}
        help={{ body: t("thinking.help"), defaultValue: t("thinking.options.auto") }}
      >
        <Select
          label={t("thinking.label")}
          className="w-44"
          value={thinking}
          onChange={(v) => setThinking(provider, normalizeThinking(v) as ThinkingSetting)}
          options={THINKING_OPTIONS.map((o) => ({ value: o.value, label: t(`thinking.options.${o.value}`, { defaultValue: o.label }) }))}
        />
      </SettingRow>

      {showJson && (
        <div>
          <Tooltip content={t("thinking.advancedHelp")}>
            <button
              type="button"
              aria-expanded={advancedOpen}
              aria-controls={advancedId}
              onClick={() => setAdvancedOpen((o) => !o)}
              className="ui-focus flex cursor-pointer items-center gap-1.5 rounded-md text-xs font-medium text-foreground"
            >
              <ChevronRight className={`h-3.5 w-3.5 transition-transform duration-150 ${advancedOpen ? "rotate-90" : ""}`} aria-hidden />
              {t("thinking.advanced")}
            </button>
          </Tooltip>
          <div id={advancedId} hidden={!advancedOpen}>
            {advancedOpen && (
              <SettingRow
                label={t("thinking.json.label")}
                description={
                  draftError ? (
                    <span id={errorId} role="alert" className="text-destructive">
                      {t("thinking.json.invalid", { error: draftError })}
                    </span>
                  ) : (
                    <>
                      {t("thinking.json.description")}
                      {provider === "ollama" ? ` ${t("thinking.json.ollamaNote")}` : ""} {t("thinking.json.ignored")}
                    </>
                  )
                }
                help={{ body: t("thinking.json.help"), defaultValue: t("thinking.json.empty") }}
                layout="stacked"
              >
                {({ controlId }) => (
                  <textarea
                    id={controlId}
                    value={draft}
                    rows={4}
                    spellCheck={false}
                    maxLength={4000}
                    placeholder={t(provider === "ollama" ? "thinking.json.placeholderOllama" : "thinking.json.placeholder")}
                    aria-invalid={draftError !== null}
                    aria-describedby={draftError ? errorId : undefined}
                    onChange={(e) => {
                      const text = e.target.value;
                      setDraft(text);
                      // Only valid JSON (or nothing) is ever saved or sent.
                      if (extraJsonError(text) === null) setExtraJson(provider, text);
                    }}
                    className="w-full rounded-lg border border-border/50 bg-background px-3.5 py-2.5 font-mono text-xs text-foreground placeholder:text-muted-foreground/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20"
                  />
                )}
              </SettingRow>
            )}
          </div>
        </div>
      )}
    </SettingsSection>
  );
}
