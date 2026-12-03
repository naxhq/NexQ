import type { ActionConfig } from "../lib/types";
import { useT } from "../i18n";
import { Button, Dialog, Tooltip } from "../ui";

interface PromptPreviewDialogProps {
  isOpen: boolean;
  onClose: () => void;
  actionConfig: ActionConfig;
  composedInstructions: string;
}

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

// What each built-in mode asks the model. This simulates the English prompt that is
// sent to the AI, so it is not interface text and stays untranslated.
const MODE_INSTRUCTIONS: Record<string, string> = {
  Assist: "Provide a helpful, concise answer based on the context above.",
  WhatToSay: "Suggest what the user should say next in the conversation.",
  Shorten: "Provide a shorter, more concise version of the response.",
  FollowUp: "Suggest relevant follow-up questions or talking points.",
  Recap: "Provide a brief recap of the conversation so far.",
  AskQuestion: "Answer the user's specific question based on available context.",
};

export function PromptPreviewDialog({ isOpen, onClose, actionConfig, composedInstructions }: PromptPreviewDialogProps) {
  const t = useT("settings-ai");

  // Build the simulated user message sections (the prompt itself is English).
  const userMessageSections: string[] = [];

  if (actionConfig.includeRagChunks || actionConfig.includeCustomInstructions) {
    const parts: string[] = [];
    if (actionConfig.includeCustomInstructions && composedInstructions) {
      parts.push(composedInstructions);
    }
    if (actionConfig.includeRagChunks) {
      const topK = actionConfig.ragTopK ?? "default";
      parts.push(`[Top ${topK} relevant chunks from indexed documents]`);
    }
    userMessageSections.push(`## Reference Materials\n${parts.join("\n\n")}`);
  }

  if (actionConfig.includeTranscript) {
    const windowSeconds = actionConfig.transcriptWindowSeconds;
    const windowLabel = windowSeconds ? `last ${windowSeconds}s` : "global default window";
    userMessageSections.push(`## Meeting Transcript (Recent)\n[Transcript segments from ${windowLabel}]`);
  }

  if (actionConfig.includeDetectedQuestion) {
    userMessageSections.push(`## Detected Question\n[Most recent question detected from the meeting audio]`);
  }

  userMessageSections.push(MODE_INSTRUCTIONS[actionConfig.mode] ?? `[Mode-specific instruction for "${actionConfig.mode}"]`);

  const userMessage = userMessageSections.join("\n\n");
  const systemPrompt = actionConfig.systemPrompt;

  const systemTokens = estimateTokens(systemPrompt);
  const userTokens = estimateTokens(userMessage);
  const totalTokens = systemTokens + userTokens;

  const heading = "mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground/60";

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      size="lg"
      title={t("preview.title")}
      description={t("preview.subtitle", { name: actionConfig.name, mode: actionConfig.mode })}
      footer={
        <Tooltip content={t("preview.closeTip")}>
          <Button onClick={onClose}>{t("preview.close")}</Button>
        </Tooltip>
      }
    >
      <div className="space-y-4">
        <div>
          <h3 className={heading}>{t("preview.systemPrompt")}</h3>
          <div className="rounded-lg border border-blue-500/20 bg-blue-500/10 p-3">
            <pre className="whitespace-pre-wrap break-words font-mono text-xs text-foreground">{systemPrompt || t("preview.empty")}</pre>
          </div>
          <p className="mt-1.5 text-meta text-muted-foreground">
            {t("preview.tokens", { n: systemTokens.toLocaleString() })}
            {actionConfig.isDefaultPrompt && <span className="ml-2 text-muted-foreground/70">{t("preview.defaultPrompt")}</span>}
          </p>
        </div>

        <div>
          <h3 className={heading}>{t("preview.userMessage")}</h3>
          <div className="rounded-lg border border-border/30 bg-muted/30 p-3">
            <pre className="whitespace-pre-wrap break-words font-mono text-xs text-foreground">{userMessage}</pre>
          </div>
          <p className="mt-1.5 text-meta text-muted-foreground">{t("preview.tokens", { n: userTokens.toLocaleString() })}</p>
        </div>

        <div>
          <h3 className={heading}>{t("preview.included")}</h3>
          <div className="grid grid-cols-2 gap-1.5">
            <SectionBadge
              label={t("preview.transcript")}
              active={actionConfig.includeTranscript}
              detail={
                actionConfig.includeTranscript
                  ? actionConfig.transcriptWindowSeconds
                    ? t("preview.windowSeconds", { n: actionConfig.transcriptWindowSeconds })
                    : t("preview.defaultWindow")
                  : undefined
              }
            />
            <SectionBadge
              label={t("preview.ragChunks")}
              active={actionConfig.includeRagChunks}
              detail={actionConfig.includeRagChunks ? t("preview.topK", { k: actionConfig.ragTopK ?? t("preview.defaultK") }) : undefined}
            />
            <SectionBadge label={t("preview.customInstructions")} active={actionConfig.includeCustomInstructions} />
            <SectionBadge label={t("preview.detectedQuestion")} active={actionConfig.includeDetectedQuestion} />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-border/30 bg-muted/20 px-4 py-3">
          <span className="text-xs font-medium text-muted-foreground">{t("preview.total")}</span>
          <span className="text-sm font-semibold tabular-nums text-foreground">~{totalTokens.toLocaleString()}</span>
        </div>

        {actionConfig.temperature !== null && (
          <div>
            <h3 className={heading}>{t("preview.parameters")}</h3>
            <div className="flex gap-3">
              <div className="rounded-md border border-border/30 bg-muted/20 px-3 py-1.5">
                <span className="text-meta text-muted-foreground">{t("preview.temperature")}</span>
                <p className="text-xs font-medium text-foreground">{actionConfig.temperature}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}

function SectionBadge({ label, active, detail }: { label: string; active: boolean; detail?: string }) {
  return (
    <div
      className={`rounded-md border px-2.5 py-1.5 text-xs ${
        active ? "border-primary/30 bg-primary/5 text-foreground" : "border-border/20 bg-muted/10 text-muted-foreground/70 line-through"
      }`}
    >
      {label}
      {active && detail && <span className="ml-1.5 text-meta text-muted-foreground">({detail})</span>}
    </div>
  );
}
