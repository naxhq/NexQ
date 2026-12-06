import { describe, expect, it } from "vitest";
import { acceleratorFromEvent, formatShortcut, normalizeAccelerator, reservedShortcutAction, screenCaptureSupported, stealthSupported } from "./shortcutLabel";

const press = (over: Partial<KeyboardEvent>) =>
  ({ key: "h", code: "KeyH", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...over }) as KeyboardEvent;

describe("formatShortcut", () => {
  it("reads as Ctrl on Windows and as symbols on macOS", () => {
    expect(formatShortcut("CmdOrCtrl+Shift+H", false)).toBe("Ctrl+Shift+H");
    expect(formatShortcut("CmdOrCtrl+Shift+H", true)).toBe("⌘⇧H");
    expect(formatShortcut("CmdOrCtrl+Ctrl+H", true)).toBe("⌘⌃H");
    expect(formatShortcut("CmdOrCtrl+Super+H", false, false)).toBe("Ctrl+Win+H");
  });

  it("reads as Ctrl on Linux, with the logo key as Super", () => {
    expect(formatShortcut("CmdOrCtrl+Shift+H", false, true)).toBe("Ctrl+Shift+H");
    expect(formatShortcut("CmdOrCtrl+Super+H", false, true)).toBe("Ctrl+Super+H");
  });
});

describe("acceleratorFromEvent", () => {
  it("Windows: Ctrl is primary, the Windows key stays separate", () => {
    expect(acceleratorFromEvent(press({ ctrlKey: true, shiftKey: true, key: "H" }), false)).toBe("CmdOrCtrl+Shift+H");
    expect(acceleratorFromEvent(press({ metaKey: true }), false)).toBe("Super+H");
    expect(acceleratorFromEvent(press({ ctrlKey: true, code: "Digit7", key: "7" }), false)).toBe("CmdOrCtrl+7");
    expect(acceleratorFromEvent(press({ ctrlKey: true, shiftKey: true, code: "Space", key: " " }), false)).toBe("CmdOrCtrl+Shift+Space");
  });

  it("macOS: Command is primary, Control stays separate", () => {
    expect(acceleratorFromEvent(press({ metaKey: true, altKey: true, key: "˙" }), true)).toBe("CmdOrCtrl+Alt+H");
    expect(acceleratorFromEvent(press({ ctrlKey: true }), true)).toBe("Ctrl+H");
    expect(acceleratorFromEvent(press({ ctrlKey: true, metaKey: true }), true)).toBe("CmdOrCtrl+Ctrl+H");
  });

  it("rejects lone modifiers, plain keys and unsupported keys", () => {
    expect(acceleratorFromEvent(press({ ctrlKey: true, key: "Control", code: "ControlLeft" }), false)).toBeNull();
    expect(acceleratorFromEvent(press({ shiftKey: true }), false)).toBeNull();
    expect(acceleratorFromEvent(press({ ctrlKey: true, key: "Enter", code: "Enter" }), false)).toBeNull();
  });
});

describe("reserved shortcuts", () => {
  it("matches equivalent spellings on each platform", () => {
    expect(normalizeAccelerator("shift+ctrl+h", false)).toBe("CmdOrCtrl+Shift+H");
    expect(reservedShortcutAction("Ctrl+M", false)).toBe("Start / end meeting");
    expect(reservedShortcutAction("CommandOrControl+B", true)).toBe("Switch between overlay and dashboard");
    expect(reservedShortcutAction("Cmd+M", true)).toBe("Start / end meeting");
    // Control+M on a Mac is not Command+M.
    expect(reservedShortcutAction("Ctrl+M", true)).toBeNull();
    expect(reservedShortcutAction("CmdOrCtrl+Shift+H", false)).toBeNull();
  });
});

describe("stealthSupported", () => {
  it("is on Windows and macOS, not on Linux", () => {
    expect(stealthSupported(false)).toBe(true);
    expect(stealthSupported(true)).toBe(false);
  });
});

describe("screenCaptureSupported", () => {
  it("is Windows only for now", () => {
    expect(screenCaptureSupported(false, false)).toBe(true);
    expect(screenCaptureSupported(true, false)).toBe(false);
    expect(screenCaptureSupported(false, true)).toBe(false);
  });
});
