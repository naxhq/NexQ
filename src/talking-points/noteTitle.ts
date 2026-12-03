// How a note's title is shown. A note nobody named is saved as "Untitled note" and what is saved never
// changes (the title is compared with stored titles, so it must stay the same text). On screen that
// default follows the interface language; a title the person typed is shown as typed.

import type { TFunction } from "i18next";

/** The title stored for a note nobody named yet. */
export const DEFAULT_NOTE_TITLE = "Untitled note";

/** The title to show: the catalog's "Untitled note" while the saved title is still the default, else the saved title. */
export function noteDisplayTitle(title: string, t: TFunction): string {
  return title === DEFAULT_NOTE_TITLE ? t("talkingPoints:pane.untitledPlaceholder") : title;
}
