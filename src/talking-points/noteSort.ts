/** The orders the notes list can take. "Manual" is the order the owner dragged them into. */
import type { TalkingPoint } from "../lib/types";
import type { NoteSort } from "../stores/talkingPointsStore";
import i18n from "../i18n";

/** The orders in the menu, in the order shown. */
export const SORT_IDS: readonly NoteSort[] = ["manual", "newest", "oldest", "edited", "az"];

/** The menu entry for an order, in the current language. */
export function sortMenuLabel(sort: NoteSort): string {
  switch (sort) {
    case "newest":
      return i18n.t("talkingPoints:sort.menu.newest");
    case "oldest":
      return i18n.t("talkingPoints:sort.menu.oldest");
    case "edited":
      return i18n.t("talkingPoints:sort.menu.edited");
    case "az":
      return i18n.t("talkingPoints:sort.menu.az");
    default:
      return i18n.t("talkingPoints:sort.menu.manual");
  }
}

/** The short name shown on the sort button. */
export function sortShortLabel(sort: NoteSort): string {
  switch (sort) {
    case "newest":
      return i18n.t("talkingPoints:sort.short.newest");
    case "oldest":
      return i18n.t("talkingPoints:sort.short.oldest");
    case "edited":
      return i18n.t("talkingPoints:sort.short.edited");
    case "az":
      return i18n.t("talkingPoints:sort.short.az");
    default:
      return i18n.t("talkingPoints:sort.short.manual");
  }
}

/** A copy of `notes` in the chosen order. Ties keep the manual order (the sort is stable). */
export function sortNotes(notes: readonly TalkingPoint[], sort: NoteSort): TalkingPoint[] {
  const out = [...notes];
  switch (sort) {
    case "newest":
      return out.sort((a, b) => b.created_at - a.created_at);
    case "oldest":
      return out.sort((a, b) => a.created_at - b.created_at);
    case "edited":
      return out.sort((a, b) => b.updated_at - a.updated_at);
    case "az":
      return out.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }));
    default:
      return out;
  }
}
