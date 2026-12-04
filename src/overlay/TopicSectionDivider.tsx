// A chapter of the live transcript: the Topic blocks of the live notes, as a quiet rule
// with the title. Shown only when live notes produced chapters.

import type { TopicSection } from "../lib/types";
import { formatDuration } from "../lib/utils";
import { useT } from "../i18n";
import { TruncatedText } from "../ui/TruncatedText";

interface TopicSectionDividerProps {
  section: TopicSection;
}

export function TopicSectionDivider({ section }: TopicSectionDividerProps) {
  const t = useT("overlay");
  const timeLabel = formatDuration(section.start_ms);

  return (
    <div role="separator" aria-label={t("chapter.separator", { time: timeLabel, title: section.title })} className="flex items-center gap-2 my-2 px-1">
      <div className="flex-1 h-px bg-border/40" />
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="text-meta tabular-nums text-muted-foreground/60">{timeLabel}</span>
        <TruncatedText text={section.title} className="text-[10px] font-semibold tracking-wider uppercase text-foreground/70 px-2 py-0.5 rounded-full border border-border/40" />
      </div>
      <div className="flex-1 h-px bg-border/40" />
    </div>
  );
}
