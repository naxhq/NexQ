import { useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Menu, type MenuItemSpec, Button, Tooltip } from "../ui";
import i18n, { useT } from "../i18n";
import { workspaceDisplayName } from "../lib/displayNames";
import { VoiceprintMark } from "../voiceprint";
import { cn } from "../lib/utils";
import { getMeetingScope } from "../lib/ipc";
import { useMeetingStore } from "../stores/meetingStore";
import { showToast } from "../stores/toastStore";
import { GENERAL_ID, isUnfiledHome, useWorkspaceStore, workspaceById } from "../stores/workspaceStore";
import { borrowBlocker, moveMeetingTo, setBorrowed, syncActiveScope } from "./meetingScope";
import { TruncatedText } from "../ui/TruncatedText";

/** What the person is told after a change in a running meeting: one line, both halves of the truth. */
export function changeNotice(kind: "home" | "add" | "remove", name: string): string {
  return kind === "home"
    ? i18n.t("workspace:chip.noticeHome", { name })
    : kind === "add"
      ? i18n.t("workspace:chip.noticeAdd", { name })
      : i18n.t("workspace:chip.noticeRemove", { name });
}

/** Below this width the chip is the mark alone (the header has no room for a name). */
export const CHIP_COMPACT_BELOW = 560;

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.innerWidth < CHIP_COMPACT_BELOW);
  useEffect(() => {
    const on = () => setNarrow(window.innerWidth < CHIP_COMPACT_BELOW);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return narrow;
}

/**
 * Shows which workspace a running meeting is filed in (and what it also uses),
 * and changes both. Used by the meeting window's header. The menu lists "Filed
 * in" choices, then "Also use" toggles; keep-separate combinations are
 * disabled with the reason.
 */
export function MeetingWorkspaceChip({ meetingId, className }: { meetingId: string; className?: string }) {
  const t = useT("workspace");
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const home = useMeetingStore((s) => (s.activeMeeting?.id === meetingId ? s.activeMeeting.workspace_id : undefined)) ?? GENERAL_ID;
  const borrowed = useMeetingStore((s) => s.activeBorrowed);
  const compact = useNarrow();

  // The scope of a meeting this window did not start comes from the backend once.
  useEffect(() => {
    let live = true;
    getMeetingScope(meetingId)
      .then((scope) => (live ? syncActiveScope(scope) : undefined))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [meetingId]);

  const homeWs = workspaceById(workspaces, home);
  // Started with a workspace that could not be used: filed nowhere until the person picks one here.
  const unfiled = isUnfiledHome(home);
  const items = useMemo<MenuItemSpec[]>(() => {
    const open = workspaces.filter((w) => !w.archived);
    const fail = (what: "move" | "scope") => (e: unknown) => {
      const error = e instanceof Error ? e.message : String(e);
      showToast(what === "move" ? t("chip.failMove", { error }) : t("chip.failScope", { error }), "error");
    };
    const filed: MenuItemSpec[] = open.map((w) => ({
      id: `home-${w.id}`,
      label: w.id === home ? t("chip.filedIn", { name: workspaceDisplayName(w, t) }) : t("chip.fileIn", { name: workspaceDisplayName(w, t) }),
      checked: w.id === home,
      disabled: w.id === home,
      onSelect: () => {
        moveMeetingTo(meetingId, w.id)
          .then(() => showToast(changeNotice("home", workspaceDisplayName(w, t)), "info"))
          .catch(fail("move"));
      },
    }));
    const also: MenuItemSpec[] = (unfiled ? [] : open)
      .filter((w) => w.id !== home)
      .map((w, i) => {
        const blocked = borrowBlocker(homeWs, w);
        const on = borrowed.includes(w.id);
        return {
          id: `use-${w.id}`,
          label: t("chip.alsoUse", { name: workspaceDisplayName(w, t) }),
          hint: blocked ?? undefined,
          checked: on,
          // Taking one back is always allowed.
          disabled: !!blocked && !on,
          separatorBefore: i === 0,
          onSelect: () => {
            const next = on ? borrowed.filter((b) => b !== w.id) : [...borrowed, w.id];
            setBorrowed(meetingId, next)
              .then(() => showToast(changeNotice(on ? "remove" : "add", workspaceDisplayName(w, t)), "info"))
              .catch(fail("scope"));
          },
        };
      });
    return [...filed, ...also];
  }, [workspaces, home, borrowed, homeWs, meetingId, unfiled, t]);

  const name = unfiled ? t("chip.noWorkspace") : homeWs ? workspaceDisplayName(homeWs, t) : t("chip.general");
  const extra = borrowed.length;

  return (
    <Menu
      label={t("chip.label")}
      items={items}
      align="end"
      className={className}
      renderTrigger={(props, state) => (
        <Tooltip content={t("help.chip")}>
          <Button
            {...props}
            variant="ghost"
            size="sm"
            aria-label={extra ? t("chip.triggerAlso", { name, count: extra }) : t("chip.trigger", { name })}
            className={cn("max-w-[11rem] font-normal text-foreground", state.open && "bg-accent")}
          >
            <VoiceprintMark id={home} hue={homeWs?.color} size={14} />
            {!compact && <TruncatedText text={name} />}
            {extra > 0 && <span className="text-muted-foreground">+{extra}</span>}
            {!compact && <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />}
          </Button>
        </Tooltip>
      )}
    />
  );
}
