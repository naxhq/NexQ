// What the People page does with the list the backend sends: the name shown, search and sort. Pure, so it is
// cheap with a hundred people and easy to test.

import type { PersonInfo } from "../lib/types";

export type PeopleSort = "last_heard" | "name" | "meetings" | "newest" | "confidence";
export const PEOPLE_SORTS: readonly PeopleSort[] = ["last_heard", "name", "meetings", "newest", "confidence"];

/** "Jack" for the first Jack, "Jack · 2" for the next: two people can share a name. */
export function labelOf(person: Pick<PersonInfo, "name" | "suffix">): string {
  return person.suffix ? `${person.name} · ${person.suffix}` : person.name;
}

/** The voice confidence as a whole number from 0 to 100; anything the backend left out counts as 0. */
export function confidenceOf(person: Pick<PersonInfo, "confidence">): number {
  const c = Number(person.confidence);
  return Number.isFinite(c) ? Math.min(100, Math.max(0, Math.round(c))) : 0;
}

/** The first letter of a name, for the round mark of a person. */
export function initialOf(label: string): string {
  const first = Array.from(label.trim())[0];
  return first ? first.toLocaleUpperCase() : "?";
}

/** Lower case without accents, so "jose" finds "José" and "muller" finds "Müller". */
export function foldText(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase();
}

const time = (iso: string | null): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
};

/** People whose displayed label contains every word of `query`. An empty query keeps everyone. */
export function filterPeople(people: readonly PersonInfo[], query: string, display: (p: PersonInfo) => string): PersonInfo[] {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...people];
  return people.filter((p) => {
    const hay = foldText(display(p));
    return words.every((w) => hay.includes(w));
  });
}

/**
 * Sorts a copy. "You" is always first. Missing dates go last; ties fall back to the name, so the order
 * never jumps between two renders.
 */
export function sortPeople(people: readonly PersonInfo[], sort: PeopleSort, display: (p: PersonInfo) => string, lang?: string): PersonInfo[] {
  const collator = new Intl.Collator(lang, { sensitivity: "base", numeric: true });
  const byName = (a: PersonInfo, b: PersonInfo) => collator.compare(display(a), display(b)) || a.id.localeCompare(b.id);
  // Descending by a number; null sorts after every value.
  const desc = (get: (p: PersonInfo) => number | null) => (a: PersonInfo, b: PersonInfo) => {
    const x = get(a);
    const y = get(b);
    if (x === y) return byName(a, b);
    if (x === null) return 1;
    if (y === null) return -1;
    return y - x || byName(a, b);
  };
  const order =
    sort === "name"
      ? byName
      : sort === "meetings"
        ? desc((p) => p.meetings)
        : sort === "newest"
          ? desc((p) => time(p.created_at))
          : sort === "confidence"
            ? desc((p) => confidenceOf(p))
            : desc((p) => time(p.last_heard));
  return [...people].sort((a, b) => (a.is_self === b.is_self ? order(a, b) : a.is_self ? -1 : 1));
}
