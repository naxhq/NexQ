import { Search } from "lucide-react";
import { useT } from "../../i18n";
import { SettingRow, Select, Tooltip } from "../../ui";

export type SortOption = "newest" | "price_asc" | "price_desc" | "context_desc";

interface FilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  sort: SortOption;
  onSortChange: (value: SortOption) => void;
  freeOnly: boolean;
  onFreeOnlyChange: (value: boolean) => void;
  filterTools: boolean;
  onFilterToolsChange: (value: boolean) => void;
  filterReasoning: boolean;
  onFilterReasoningChange: (value: boolean) => void;
  filterWebSearch: boolean;
  onFilterWebSearchChange: (value: boolean) => void;
}

export function FilterBar({
  search,
  onSearchChange,
  sort,
  onSortChange,
  freeOnly,
  onFreeOnlyChange,
  filterTools,
  onFilterToolsChange,
  filterReasoning,
  onFilterReasoningChange,
  filterWebSearch,
  onFilterWebSearchChange,
}: FilterBarProps) {
  const t = useT("settings-llm");
  return (
    <div className="divide-y divide-border/15">
      <SettingRow
        label={t("openrouter.filters.search.label")}
        help={{ body: t("openrouter.filters.search.help") }}
        layout="stacked"
        className="!py-2"
      >
        {({ controlId }) => (
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/40" aria-hidden />
            <input
              id={controlId}
              type="text"
              placeholder={t("openrouter.filters.search.placeholder")}
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full rounded-lg border border-border/30 bg-background/50 pl-8 pr-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/30 focus:border-ring focus:outline-none focus:ring-1 focus:ring-primary/20"
            />
          </div>
        )}
      </SettingRow>

      <SettingRow
        label={t("openrouter.filters.sort.label")}
        help={{ body: t("openrouter.filters.sort.help"), defaultValue: t("openrouter.filters.sort.newest") }}
        className="!py-2"
      >
        <Select
          label={t("openrouter.filters.sort.label")}
          value={sort}
          onChange={(v) => onSortChange(v as SortOption)}
          options={[
            { value: "newest", label: t("openrouter.filters.sort.newest") },
            { value: "price_asc", label: t("openrouter.filters.sort.priceAsc") },
            { value: "price_desc", label: t("openrouter.filters.sort.priceDesc") },
            { value: "context_desc", label: t("openrouter.filters.sort.contextDesc") },
          ]}
          placeholder={t("openrouter.filters.sort.label")}
        />
      </SettingRow>

      <SettingRow
        label={t("openrouter.filters.show.label")}
        help={{ body: t("openrouter.filters.show.help"), defaultValue: t("openrouter.filters.show.none") }}
        className="!py-2"
      >
        <div className="flex items-center gap-1.5" role="group" aria-label={t("openrouter.filters.show.label")}>
          <Chip
            label={t("openrouter.filters.free.label")}
            help={t("openrouter.filters.free.help")}
            active={freeOnly}
            onClick={() => onFreeOnlyChange(!freeOnly)}
            variant="free"
          />
          <div className="w-px h-4 bg-border/20 mx-1" />
          <Chip
            label={t("openrouter.filters.tools.label")}
            help={t("openrouter.filters.tools.help")}
            active={filterTools}
            onClick={() => onFilterToolsChange(!filterTools)}
          />
          <Chip
            label={t("openrouter.filters.reasoning.label")}
            help={t("openrouter.filters.reasoning.help")}
            active={filterReasoning}
            onClick={() => onFilterReasoningChange(!filterReasoning)}
          />
          <Chip
            label={t("openrouter.filters.web.label")}
            help={t("openrouter.filters.web.help")}
            active={filterWebSearch}
            onClick={() => onFilterWebSearchChange(!filterWebSearch)}
          />
        </div>
      </SettingRow>
    </div>
  );
}

function Chip({
  label,
  help,
  active,
  onClick,
  variant,
}: {
  label: string;
  help: string;
  active: boolean;
  onClick: () => void;
  variant?: "free";
}) {
  const activeClass =
    variant === "free"
      ? "bg-green-500/12 border-green-500/30 text-green-500"
      : "bg-primary/12 border-primary/30 text-primary";

  return (
    <Tooltip content={help}>
      <button
        type="button"
        aria-pressed={active}
        onClick={onClick}
        className={`px-2.5 py-1 rounded-full text-[11px] border transition-all duration-150 cursor-pointer ${
          active
            ? activeClass
            : "border-border/20 text-muted-foreground/50 hover:border-border/40 hover:text-muted-foreground/70"
        }`}
      >
        {label}
      </button>
    </Tooltip>
  );
}
