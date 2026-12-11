import { beforeEach, describe, expect, it, vi } from "vitest";

// The settings file, in memory: what was saved before this window opened.
const saved: Record<string, unknown> = {};
let readFails = false;
let releaseRead: () => void = () => {};

vi.mock("./configStore", () => ({
  useConfigStore: { getState: () => ({ sttLanguage: "en-US", micDeviceId: null }) },
  getStore: async () => ({
    get: async (key: string) => {
      // The read is slow: a change can come before it is done.
      await new Promise<void>((resolve) => (releaseRead = resolve));
      if (readFails) throw new Error("unreadable");
      return saved[key];
    },
    set: async (key: string, value: unknown) => {
      saved[key] = value;
    },
    onKeyChange: async () => () => {},
  }),
}));
vi.mock("../lib/ipc", () => ({ setVoiceSettings: vi.fn() }));

async function freshStore() {
  vi.resetModules();
  return (await import("./voiceStore")).useVoiceStore;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("changing the voice settings", () => {
  beforeEach(() => {
    for (const k of Object.keys(saved)) delete saved[k];
    readFails = false;
  });

  it("before the saved ones are read, keeps them and changes only what was asked", async () => {
    saved.voice = { dictation: true, ask: true, trigger: "hold", ask_options: { length: "detailed" } };
    const store = await freshStore();
    store.getState().update({ ask_options: { workspace_id: "acme" } });
    await flush();
    releaseRead();
    await flush();
    await flush();
    const now = saved.voice as Record<string, unknown>;
    expect(now).toMatchObject({ dictation: true, ask: true, trigger: "hold", ask_options: { length: "detailed", workspace_id: "acme" } });
    expect(store.getState().settings.dictation).toBe(true);
  });

  it("never overwrites settings that couldn't be read", async () => {
    saved.voice = { dictation: true, ask: true };
    readFails = true;
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
    const store = await freshStore();
    store.getState().update({ sounds: false });
    await flush();
    releaseRead();
    await flush();
    await flush();
    expect(saved.voice).toEqual({ dictation: true, ask: true });
    expect(store.getState().settings.sounds).toBe(false);
    errors.mockRestore();
    warnings.mockRestore();
  });
});
