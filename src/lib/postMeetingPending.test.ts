import { describe, expect, it } from "vitest";
import { PENDING_MAX_AGE_MS, livePending, withExported, withPending, withoutPending } from "./postMeetingPending";

describe("the pending marker", () => {
  it("adds a meeting once and removes it", () => {
    const one = withPending([], "m1", 1000);
    expect(withPending(one, "m1", 2000)).toEqual([{ id: "m1", at: 1000 }]);
    expect(withoutPending(withPending(one, "m2", 2000), "m1")).toEqual([{ id: "m2", at: 2000 }]);
  });

  it("remembers the export, only for that meeting, and keeps it through a read of the saved file", () => {
    const list = withExported(withPending(withPending([], "m1", 1000), "m2", 1000), "m1");
    expect(list).toEqual([{ id: "m1", at: 1000, exported: true }, { id: "m2", at: 1000 }]);
    expect(livePending(list, 2000)).toEqual(list);
    expect(withPending(list, "m1", 3000)[0]).toMatchObject({ exported: true });
  });

  it("an old saved file without the key means nothing is pending", () => {
    expect(livePending(undefined, 5)).toEqual([]);
    expect(livePending(null, 5)).toEqual([]);
    expect(livePending("nope", 5)).toEqual([]);
  });

  it("drops junk and markers older than a day", () => {
    const now = PENDING_MAX_AGE_MS * 3;
    const raw = [{ id: "fresh", at: now - 1000 }, { id: "stale", at: now - PENDING_MAX_AGE_MS - 1 }, { id: 4 }, null, { id: "", at: now }];
    expect(livePending(raw, now)).toEqual([{ id: "fresh", at: now - 1000 }]);
  });
});
