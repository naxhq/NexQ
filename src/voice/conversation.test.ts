import { describe, expect, it } from "vitest";
import type { VoiceTurn } from "../lib/types";
import { applyToken, applyTurn } from "./conversation";

const turn = (id: string, patch: Partial<VoiceTurn> = {}): VoiceTurn => ({
  request_id: id,
  question: `q ${id}`,
  spoken: true,
  answer: "",
  sources: [],
  searched: false,
  status: "answering",
  error: null,
  model: "",
  ...patch,
});

describe("the question window's conversation", () => {
  it("adds a new turn at the end and replaces a known one", () => {
    let list = applyTurn([], 0, turn("a"));
    list = applyTurn(list, 1, turn("b"));
    list = applyTurn(list, 0, turn("a", { status: "done", answer: "final" }));
    expect(list.map((t) => [t.request_id, t.status, t.answer])).toEqual([
      ["a", "done", "final"],
      ["b", "answering", ""],
    ]);
  });

  it("grows the answer token by token and leaves the searching state on the first one", () => {
    let list = [turn("a", { status: "searching" })];
    list = applyToken(list, "a", "Hel");
    list = applyToken(list, "a", "lo");
    expect(list[0]).toMatchObject({ answer: "Hello", status: "answering" });
  });

  it("ignores tokens of a turn it doesn't have, and empty ones", () => {
    const list = [turn("a")];
    expect(applyToken(list, "zzz", "x")).toBe(list);
    expect(applyToken(list, "a", "")).toBe(list);
  });
});
