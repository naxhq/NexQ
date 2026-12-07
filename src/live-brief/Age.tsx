import { memo, useEffect, useState } from "react";
import i18n, { useLanguage } from "../i18n";

export function formatAge(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 5) return i18n.t("liveBrief:age.justNow");
  if (s < 60) return i18n.t("liveBrief:age.seconds", { n: s });
  const m = Math.floor(s / 60);
  if (m < 60) return i18n.t("liveBrief:age.minutes", { n: m });
  return i18n.t("liveBrief:age.hours", { n: Math.floor(m / 60) });
}

/**
 * "12 s ago". Owns its own clock, so the second ticking re-renders only this
 * span, never the sheet around it. Once a minute old it ticks every 15 s.
 */
export const Age = memo(function Age({ at, now = Date.now, stale = false }: { at: number; now?: () => number; stale?: boolean }) {
  useLanguage();
  const [, tick] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      const age = now() - at;
      timer = setTimeout(() => {
        tick((n) => n + 1);
        next();
      }, age < 60_000 ? 1000 : 15_000);
    };
    next();
    return () => clearTimeout(timer);
  }, [at, now]);
  // Too old for answers: the same words in the warning tone (the reason is in the hover help the panel gives it).
  return <span className="lb-age" data-stale={stale || undefined}>{formatAge(now() - at)}</span>;
});
