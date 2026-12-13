import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => [] as Array<{ cmd: string; args: Record<string, unknown> }>);
const refuse = vi.hoisted(() => ({ key: "" }));
vi.mock("@tauri-apps/api/core", () => ({
  Channel: class<T> {
    onmessage: (m: T) => void;
    constructor(onmessage: (m: T) => void) {
      this.onmessage = onmessage;
    }
  },
  invoke: async (cmd: string, args: Record<string, unknown>) => {
    calls.push({ cmd, args });
    if (args.shortcut === refuse.key) throw "HotKey already registered";
  },
}));
vi.mock("@tauri-apps/plugin-global-shortcut", () => ({ unregister: async () => {} }));

import { register } from "./globalShortcut";

describe("register", () => {
  beforeEach(() => {
    calls.length = 0;
    refuse.key = "";
  });

  it("holds the key through the backend command, not the plugin's register", async () => {
    const seen: string[] = [];
    await register("CmdOrCtrl+M", (e) => seen.push(e.state));
    expect(calls.map((c) => c.cmd)).toEqual(["hold_global_shortcut"]);
    expect(calls[0].args.shortcut).toBe("CmdOrCtrl+M");
    const channel = calls[0].args.onEvent as { onmessage: (m: unknown) => void };
    channel.onmessage({ shortcut: "CmdOrCtrl+M", id: 1, state: "Pressed" });
    expect(seen).toEqual(["Pressed"]);
  });

  it("rejects when the OS refuses the key", async () => {
    refuse.key = "CmdOrCtrl+K";
    await expect(register("CmdOrCtrl+K", () => {})).rejects.toBe("HotKey already registered");
  });
});
