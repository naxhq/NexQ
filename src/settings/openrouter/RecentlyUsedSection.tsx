import type { OpenRouterModel } from "../../lib/types";
import { X } from "lucide-react";
import { useT } from "../../i18n";
import { Tooltip } from "../../ui";

function recentPrice(p: OpenRouterModel["pricing"]): string {
  const part = (n: number) => `$${n < 1 ? n.toFixed(2) : n.toFixed(0)}`;
  return `${part(p.prompt)}/${part(p.completion)}`;
}

interface RecentlyUsedSectionProps {
  recentIds: string[];
  models: OpenRouterModel[];
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
}

export function RecentlyUsedSection({
  recentIds,
  models,
  onSelect,
  onRemove,
  onClearAll,
}: RecentlyUsedSectionProps) {
  const t = useT("settings-llm");
  const recentModels = recentIds
    .map((id) => models.find((m) => m.id === id))
    .filter(Boolean) as OpenRouterModel[];

  if (recentModels.length === 0) return null;

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h4 className="text-[11px] uppercase tracking-wider text-muted-foreground/40 pl-0.5">
          {t("openrouter.recent.title")}
        </h4>
        <Tooltip content={t("openrouter.recent.clearHelp")}>
          <button
            type="button"
            onClick={onClearAll}
            className="text-[10px] text-muted-foreground/30 hover:text-muted-foreground/60 transition-colors cursor-pointer"
          >
            {t("openrouter.recent.clear")}
          </button>
        </Tooltip>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {recentModels.map((m) => (
          <div
            key={m.id}
            className="group/chip flex items-center gap-1 rounded-lg border border-border/15 bg-card/30 text-xs text-foreground hover:border-primary/30 hover:bg-primary/5 transition-all duration-150"
          >
            <Tooltip content={t("openrouter.recent.useHelp", { name: m.name })}>
              <button
                type="button"
                onClick={() => onSelect(m.id)}
                className="pl-3 py-1.5 cursor-pointer flex items-center gap-1.5"
              >
                {m.name}
                <span className={`text-[10px] ${m.is_free ? "text-green-500" : "text-muted-foreground/40"}`}>
                  {m.is_free
                    ? t("openrouter.card.free")
                    : recentPrice(m.pricing)}
                </span>
              </button>
            </Tooltip>
            <Tooltip content={t("openrouter.recent.removeHelp", { name: m.name })}>
              <button
                type="button"
                aria-label={t("openrouter.recent.remove", { name: m.name })}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(m.id);
                }}
                className="pr-2 pl-0.5 py-1.5 text-muted-foreground/20 hover:text-muted-foreground/60 transition-colors cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Tooltip>
          </div>
        ))}
      </div>
    </div>
  );
}
