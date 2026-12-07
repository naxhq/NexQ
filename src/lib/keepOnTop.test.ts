import { describe, expect, it } from "vitest";
import { keepOnTopMode, keepOnTopShownOn, windowsOnTop } from "./keepOnTop";

describe("keep on top modes", () => {
  it("a config that never set it keeps today's behaviour: the meeting window only", () => {
    expect(keepOnTopMode(undefined)).toBe("meeting");
    expect(windowsOnTop(keepOnTopMode(undefined))).toEqual({ overlay: true, launcher: false });
  });

  it("on keeps the meeting window and the dashboard on top", () => {
    expect(keepOnTopMode(true)).toBe("all");
    expect(windowsOnTop("all")).toEqual({ overlay: true, launcher: true });
  });

  it("off keeps no window on top", () => {
    expect(keepOnTopMode(false)).toBe("off");
    expect(windowsOnTop("off")).toEqual({ overlay: false, launcher: false });
  });

  it("the pin and the switch read as on for everything but an explicit off", () => {
    expect(keepOnTopShownOn(undefined)).toBe(true);
    expect(keepOnTopShownOn(true)).toBe(true);
    expect(keepOnTopShownOn(false)).toBe(false);
  });
});
