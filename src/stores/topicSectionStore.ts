import { create } from "zustand";
import type { TopicSection } from "../lib/types";

interface TopicSectionState {
  sections: TopicSection[];

  /** A new chapter, or the same chapter again (same id) after a rename: it is replaced in place. */
  addSection: (section: TopicSection) => void;
  removeSection: (id: string) => void;
  endCurrentSection: (endMs: number) => void;
  clearSections: () => void;
}

/** Each chapter ends where the next one begins; the last stays open. */
function closeChapters(list: TopicSection[]): TopicSection[] {
  return list.map((sec, i) => {
    const next = list[i + 1];
    if (next) return sec.end_ms === next.start_ms ? sec : { ...sec, end_ms: Math.max(next.start_ms, sec.start_ms) };
    return sec;
  });
}

export const useTopicSectionStore = create<TopicSectionState>((set) => ({
  sections: [],

  addSection: (section) => {
    set((s) => {
      const at = s.sections.findIndex((x) => x.id === section.id);
      if (at >= 0) {
        // a rename (or a moved start): keep what the store learned about the end
        const merged = { ...s.sections[at], ...section, end_ms: section.end_ms ?? s.sections[at].end_ms };
        const list = [...s.sections];
        list[at] = merged;
        return { sections: closeChapters([...list].sort((a, b) => a.start_ms - b.start_ms)) };
      }
      const list = [...s.sections, section].sort((a, b) => a.start_ms - b.start_ms);
      return { sections: closeChapters(list) };
    });
  },

  removeSection: (id) => {
    set((s) => {
      if (!s.sections.some((x) => x.id === id)) return s;
      const rest = s.sections.filter((x) => x.id !== id);
      // the chapter before the removed one is open again unless another follows it
      return { sections: closeChapters(rest.map((x, i) => (i === rest.length - 1 ? { ...x, end_ms: undefined } : x))) };
    });
  },

  endCurrentSection: (endMs) => {
    set((s) => {
      const sections = [...s.sections];
      if (sections.length === 0) return s;
      const last = sections[sections.length - 1];
      if (last.end_ms !== undefined) return s; // already ended
      sections[sections.length - 1] = { ...last, end_ms: endMs };
      return { sections };
    });
  },

  clearSections: () => {
    set({ sections: [] });
  },
}));
