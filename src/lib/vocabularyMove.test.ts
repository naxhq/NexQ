import { describe, expect, it } from "vitest";
import vectors from "../contracts/vectors/keyterm_move.json";
import { planKeytermMove } from "./vocabularyMove";
import { DEEPGRAM_MAX_KEYTERMS, MAX_TERMS_PER_LIST, termKey } from "./vocabulary";

describe("moving the Deepgram keyterms into the vocabulary", () => {
  // The same vectors are read by vocabulary.rs, which checks Deepgram is sent the same terms in the same order.
  for (const c of vectors.cases) {
    it(c.name, () => {
      const plan = planKeytermMove(c.keyterms, c.global);
      expect(plan.terms).toEqual(c.terms);
      expect(plan.overflow).toEqual(c.overflow);
      // Deepgram takes the first 100 of the list, whatever else is in it.
      expect(plan.terms.slice(0, DEEPGRAM_MAX_KEYTERMS)).toEqual(c.sent);
    });
  }

  it("running it again on its own result changes nothing (a crash between the two writes is safe)", () => {
    for (const c of vectors.cases) {
      const once = planKeytermMove(c.keyterms, c.global);
      const twice = planKeytermMove(c.keyterms, once.terms);
      expect(twice.terms, c.name).toEqual(once.terms);
      expect(twice.overflow, c.name).toEqual(once.overflow);
    }
  });

  it("the list never holds more than the cap: keyterms that do not fit are named, the person's own terms are never dropped", () => {
    const global = Array.from({ length: MAX_TERMS_PER_LIST - 5 }, (_, i) => `g${i}`);
    const plan = planKeytermMove(["k1", "k2", "k3", "k4", "k5", "k6", "k7"], global);
    expect(plan.terms).toHaveLength(MAX_TERMS_PER_LIST);
    expect(plan.terms.slice(0, 5)).toEqual(["k1", "k2", "k3", "k4", "k5"]);
    expect(plan.terms.slice(5)).toEqual(global);
    expect(plan.overflow).toEqual(["k6", "k7"]);
    expect(plan.moved).toBe(5);
    // a full list takes none of them
    const full = planKeytermMove(["k1"], Array.from({ length: MAX_TERMS_PER_LIST }, (_, i) => `g${i}`));
    expect(full.terms).toHaveLength(MAX_TERMS_PER_LIST);
    expect(full.overflow).toEqual(["k1"]);
  });

  it("a keyterm already in a full list moves to the top without needing room", () => {
    const global = Array.from({ length: MAX_TERMS_PER_LIST }, (_, i) => `g${i}`);
    const plan = planKeytermMove(["G999"], global);
    expect(plan.terms).toHaveLength(MAX_TERMS_PER_LIST);
    expect(plan.terms[0]).toBe("G999");
    expect(plan.overflow).toEqual([]);
    expect(plan.terms.filter((t) => termKey(t) === "g999")).toHaveLength(1);
  });

  it("counts what moved", () => {
    expect(planKeytermMove(["a", "A", "b", ""], ["c"]).moved).toBe(2);
    expect(planKeytermMove([], ["c"]).moved).toBe(0);
  });
});
