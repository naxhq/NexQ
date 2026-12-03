import { useT } from "../i18n";
import { SettingRow } from "../ui";
import { WHISPER_PROMPT_TOKENS } from "../lib/vocabulary";

/** Groq's own prompt text. The Vocabulary is added after it, inside the same token limit. */
export function GroqExtraPrompt({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const t = useT("models");
  return (
    <SettingRow
      label={t("stt.groqPrompt.label")}
      description={t("stt.groqPrompt.description", { tokens: WHISPER_PROMPT_TOKENS })}
      layout="stacked"
      help={{ body: t("stt.groqPrompt.help", { tokens: WHISPER_PROMPT_TOKENS }), defaultValue: t("stt.groqPrompt.default") }}
    >
      {({ controlId, describedBy }) => (
        <>
          <textarea
            id={controlId}
            aria-describedby={describedBy}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={t("stt.groqPrompt.placeholder")}
            rows={2}
            className="w-full rounded-lg border border-border/50 bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20 resize-none"
          />
          {value && (
            <p className="mt-1 text-meta text-muted-foreground/70">
              {t("stt.groqPrompt.count", { n: Math.ceil(value.length / 4), max: WHISPER_PROMPT_TOKENS })}
            </p>
          )}
        </>
      )}
    </SettingRow>
  );
}
