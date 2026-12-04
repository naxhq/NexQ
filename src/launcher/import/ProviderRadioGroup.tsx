import { useRef } from "react";
import { Cloud, Lock } from "lucide-react";
import { cn } from "../../lib/utils";
import { hintClass } from "../../workspace/styles";
import type { ImportProviderOption } from "../../lib/types";
import { optionKey, providerDetail, providerReason } from "./importForm";
import { useT } from "../../i18n";

const MOVE_KEYS = ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"];

/**
 * The providers that can take a recording, one to pick. The WAI-ARIA radio pattern: one tab stop
 * (the chosen one, else the first usable one), the arrow keys and Home/End move the choice and the
 * focus together, and what is not available is skipped.
 */
export function ProviderRadioGroup({ name, options, value, onChange }: { name: string; options: ImportProviderOption[]; value: string | null; onChange: (key: string) => void }) {
  const t = useT("launcher");
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const usableKeys = options.filter((o) => o.available).map(optionKey);
  const tabStop = value && usableKeys.includes(value) ? value : (usableKeys[0] ?? null);

  const move = (from: string, key: string) => {
    if (usableKeys.length === 0) return;
    const at = usableKeys.indexOf(from);
    let next: string | undefined;
    if (key === "ArrowDown" || key === "ArrowRight") next = usableKeys[(at + 1) % usableKeys.length];
    else if (key === "ArrowUp" || key === "ArrowLeft") next = usableKeys[(at - 1 + usableKeys.length) % usableKeys.length];
    else if (key === "Home") next = usableKeys[0];
    else if (key === "End") next = usableKeys[usableKeys.length - 1];
    if (next === undefined) return;
    onChange(next);
    refs.current[next]?.focus();
  };

  return (
    <div role="radiogroup" aria-label={name} className="space-y-1.5">
      {options.map((o) => {
        const key = optionKey(o);
        const selected = key === value;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={key === tabStop ? 0 : -1}
            ref={(el) => {
              refs.current[key] = el;
            }}
            disabled={!o.available}
            onClick={() => onChange(key)}
            onKeyDown={(e) => {
              if (!MOVE_KEYS.includes(e.key)) return;
              e.preventDefault();
              move(key, e.key);
            }}
            className={cn(
              "flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left outline-none transition-colors ui-focus ui-r-lg disabled:cursor-not-allowed disabled:opacity-55",
              selected ? "border-primary/60 bg-primary/5" : "border-border hover:bg-accent/50",
            )}
          >
            {o.uploads ? <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
            <span className="min-w-0 flex-1">
              <span className="ui-section block text-foreground">
                {o.label}
                {o.is_default && <span className="ui-meta ml-2 font-normal text-muted-foreground">{t("import.provider.suggested")}</span>}
              </span>
              <span className={cn(hintClass, "block")}>{o.available ? providerDetail(o) : providerReason(o)}</span>
            </span>
          </button>
        );
      })}
      {options.length === 0 && <p className={hintClass}>{t("import.provider.looking")}</p>}
    </div>
  );
}
