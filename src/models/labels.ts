// One vocabulary for providers, wherever a model is named (chat, notes, brief, memory).
// Never show a raw id: an id we do not know is turned into words.

import i18n from "../i18n";

export const PROVIDER_LABELS: Record<string, string> = {
  ollama: "Ollama",
  lm_studio: "LM Studio",
  openai: "OpenAI",
  anthropic: "Anthropic",
  groq: "Groq",
  gemini: "Gemini",
  openrouter: "OpenRouter",
  // A getter: read when drawn, so a language switch shows in the next render.
  get custom() {
    return i18n.t("app:models.customServer");
  },
  claude_cli: "Claude",
  antigravity_cli: "Antigravity",
  codex_cli: "Codex",
  opencode_cli: "OpenCode",
};

export function providerLabel(provider: string): string {
  const known = PROVIDER_LABELS[provider];
  if (known) return known;
  const words = provider.replace(/_cli$/, "").replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : i18n.t("app:models.provider");
}
