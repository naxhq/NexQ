import { beforeEach, describe, expect, it } from "vitest";
import { useQuestionStore } from "./questionStore";
import type { DetectedQuestion } from "../lib/types";

const q = (text: string, speakerKey?: string): DetectedQuestion =>
  ({ text, confidence: 0.9, timestamp_ms: 0, source: "Them", speakerKey }) as unknown as DetectedQuestion;

describe("questionStore: the same words from another person", () => {
  beforeEach(() => useQuestionStore.getState().clear());

  it("remembers answered lines after their cards leave, until the meeting clears", () => {
    const store = useQuestionStore.getState();
    store.addQuestion(q("What changed?"), "answered");
    store.markAssisted(0);
    store.dismiss(0);
    expect(store.hasAnsweredLine("answered")).toBe(true);
    expect(store.hasAnsweredLine("unanswered")).toBe(false);
    store.clear();
    expect(store.hasAnsweredLine("answered")).toBe(false);
  });

  it("a known different speaker asking the same thing gets a new card", () => {
    const s = useQuestionStore.getState();
    s.addQuestion(q("What is the budget?", "alice"), "seg-1");
    useQuestionStore.getState().markAssisted(0);
    useQuestionStore.getState().addQuestion(q("What is the budget?", "bob"), "seg-2");
    const qs = useQuestionStore.getState().questions;
    expect(qs).toHaveLength(2);
    expect(qs[0].speakerKey).toBe("bob");
    expect(qs[0].assisted).toBe(false);
    expect(qs[1].speakerKey).toBe("alice");
  });

  it("the same speaker, or one not told apart, stays one card", () => {
    useQuestionStore.getState().addQuestion(q("What is the budget?", "alice"), "seg-1");
    useQuestionStore.getState().addQuestion(q("What is the budget?", "alice"), "seg-2");
    useQuestionStore.getState().addQuestion(q("What is the budget?"), "seg-3");
    expect(useQuestionStore.getState().questions).toHaveLength(1);
  });
});
