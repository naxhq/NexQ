import { CalendarDays, Clock, GitMerge, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useT } from "../i18n";
import { formatRelativeTime } from "../lib/utils";
import type { PersonInfo } from "../lib/types";
import { HelpTip, IconButton, Menu, Tooltip, TruncatedText, type MenuItemSpec } from "../ui";
import { ConfidenceMeter } from "./ConfidenceMeter";
import { PersonAvatar } from "./PersonAvatar";

export interface PersonCardProps {
  person: PersonInfo;
  /** The name shown: "You" for your own voice, "Jack · 2" for the second Jack. */
  label: string;
  /** Is there anyone this person could be merged into? */
  canMerge: boolean;
  onOpen: () => void;
  onRename: () => void;
  onMerge: () => void;
  onForget: () => void;
}

/**
 * One person, compact: mark, name, when they were last heard, the voice confidence. The whole card opens
 * the person (the name is the one real button, stretched over the card); the "..." menu holds the rest.
 */
export function PersonCard({ person, label, canMerge, onOpen, onRename, onMerge, onForget }: PersonCardProps) {
  const t = useT("audio");
  const self = person.is_self;
  const items: MenuItemSpec[] = [
    { id: "meetings", label: t("people.menuMeetings"), icon: CalendarDays, onSelect: onOpen },
    { id: "rename", label: t("people.menuRename"), icon: Pencil, onSelect: onRename },
    { id: "merge", label: t("people.menuMerge"), icon: GitMerge, disabled: !canMerge, help: canMerge ? t("people.mergeHelp") : t("people.mergeNone"), onSelect: onMerge },
    { id: "forget", label: t("people.menuForget"), icon: Trash2, danger: true, separatorBefore: true, onSelect: onForget },
  ];
  const lastHeard = person.last_heard ? t("people.lastHeard", { date: formatRelativeTime(person.last_heard) }) : self ? t("people.youNeverMatched") : t("people.neverHeard");

  return (
    <li
      data-testid="person-row"
      className="ui-list-in group relative flex flex-col gap-2.5 rounded-xl border border-border/60 bg-card/60 p-3 transition-colors duration-150 hover:border-border hover:bg-card"
    >
      <div className="flex items-start gap-2.5">
        <PersonAvatar color={person.color} label={label} self={self} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <TruncatedText
              as="button"
              type="button"
              text={label}
              tip={t("people.openTip")}
              aria-label={t("people.open", { name: label })}
              onClick={onOpen}
              className="ui-body min-w-0 cursor-pointer text-left font-medium text-foreground outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring/70"
            />
            {self && (
              <span className="relative z-10 flex shrink-0">
                <HelpTip label={t("people.youTitle")} body={t("people.youHelp")} />
              </span>
            )}
          </div>
          <p className="ui-meta mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-muted-foreground">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <CalendarDays className="h-3 w-3 shrink-0" aria-hidden="true" />
              {t("people.meetings", { count: person.meetings })}
            </span>
            <span className="inline-flex min-w-0 items-center gap-1">
              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
              <TruncatedText text={lastHeard} className="min-w-0" />
            </span>
          </p>
        </div>
        {!self && (
          <span className="relative z-10 -mr-1 -mt-0.5 shrink-0">
            <Menu
              label={t("people.moreFor", { name: label })}
              items={items}
              align="end"
              renderTrigger={(props) => (
                <Tooltip content={t("people.moreFor", { name: label })}>
                  <IconButton {...props} aria-label={t("people.moreFor", { name: label })}>
                    <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  </IconButton>
                </Tooltip>
              )}
            />
          </span>
        )}
      </div>
      <ConfidenceMeter person={person} className="relative z-10 mt-auto" />
    </li>
  );
}
