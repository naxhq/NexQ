import i18n from "../i18n";

/** Human-friendly names of the AI providers, as shown in the footer and in notices. Brand names are the same everywhere; "Custom" is read when asked, so it follows the UI language. */
export const LLM_LABELS: Record<string, string> = {
  ollama: "Ollama",
  lm_studio: "LM Studio",
  openai: "OpenAI",
  anthropic: "Anthropic",
  groq: "Groq",
  gemini: "Gemini",
  openrouter: "OpenRouter",
  get custom() {
    return i18n.t("common:llm.custom");
  },
  claude_cli: "Claude",
  antigravity_cli: "Antigravity",
  codex_cli: "Codex",
  opencode_cli: "OpenCode",
};
