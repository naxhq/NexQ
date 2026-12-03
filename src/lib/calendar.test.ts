import { describe, expect, it } from "vitest";
import { feedStatusLine, nextEventLabel, whenLabel } from "./calendar";

const clock = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

describe("feedStatusLine", () => {
  it("says when the calendar was last read", () => {
    const at = new Date(2026, 11, 1, 10, 42);
    expect(feedStatusLine({ last_updated: at.toISOString(), error: null })).toBe(`Last updated ${clock(at)}`);
  });

  it("says the calendar could not be reached and keeps the last good time", () => {
    const at = new Date(2026, 11, 1, 10, 42);
    expect(feedStatusLine({ last_updated: at.toISOString(), error: "Couldn't reach the calendar" })).toBe(`Couldn't reach the calendar. Last updated ${clock(at)}`);
    expect(feedStatusLine({ last_updated: null, error: "Couldn't reach the calendar" })).toBe("Couldn't reach the calendar");
  });

  it("waits quietly before the first read", () => {
    expect(feedStatusLine({ last_updated: null, error: null })).toBe("Reading the calendar...");
    expect(feedStatusLine({ last_updated: "garbage", error: null })).toBe("Reading the calendar...");
  });
});

describe("nextEventLabel", () => {
  const now = new Date(2026, 11, 1, 9, 0);

  it("names an upcoming event with its time", () => {
    const start = new Date(2026, 11, 1, 14, 0);
    const label = nextEventLabel({ title: "Weekly sync", start: start.toISOString(), end: new Date(2026, 11, 1, 14, 30).toISOString(), in_progress: false }, now);
    expect(label).toEqual({ lead: "Next", title: "Weekly sync", when: `at ${clock(start)}` });
  });

  it("says Now for a running event and when it ends", () => {
    const end = new Date(2026, 11, 1, 14, 30);
    const label = nextEventLabel({ title: "Weekly sync", start: new Date(2026, 11, 1, 14, 0).toISOString(), end: end.toISOString(), in_progress: true }, now);
    expect(label).toEqual({ lead: "Now", title: "Weekly sync", when: `until ${clock(end)}` });
  });

  it("labels tomorrow and later days, and an untitled event", () => {
    const tomorrow = new Date(2026, 11, 2, 9, 30);
    expect(whenLabel(tomorrow, now)).toBe(`tomorrow at ${clock(tomorrow)}`);
    const later = new Date(2026, 11, 4, 9, 30);
    expect(whenLabel(later, now)).toBe(`${later.toLocaleDateString([], { weekday: "short" })} at ${clock(later)}`);
    expect(nextEventLabel({ title: "  ", start: later.toISOString(), end: later.toISOString(), in_progress: false }, now).title).toBe("Untitled event");
  });
});
