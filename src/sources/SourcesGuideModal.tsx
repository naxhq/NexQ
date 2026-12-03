import { useT } from "../i18n";
import { SourcesModal } from "./SourcesModal";

interface SourcesGuideModalProps {
  kind: "notes" | "tools";
  onClose: () => void;
}

const TOPICS = ["can", "cannot", "providers", "slow", "add"] as const;

export function SourcesGuideModal({ kind, onClose }: SourcesGuideModalProps) {
  const t = useT("settings-sources");
  return (
    <SourcesModal title={t(`guide.${kind}.title`)} onClose={onClose}>
      <dl className="space-y-3.5">
        {TOPICS.map((topic) => (
          <div key={topic}>
            <dt className="text-xs font-semibold text-foreground">{t(`guide.${kind}.${topic}.title`)}</dt>
            <dd className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{t(`guide.${kind}.${topic}.body`)}</dd>
          </div>
        ))}
      </dl>
    </SourcesModal>
  );
}
