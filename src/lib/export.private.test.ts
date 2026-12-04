import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));
const dialog = vi.hoisted(() => ({ save: vi.fn() }));
const fs = vi.hoisted(() => ({ writeTextFile: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => dialog);
vi.mock("@tauri-apps/plugin-fs", () => fs);
vi.mock("../stores/toastStore", () => ({ showToast: vi.fn() }));

import { saveExportFile } from "./export";
import { DEFAULT_SOURCES_CONFIG, useSourcesStore } from "../stores/sourcesStore";
import { usePrivateExportStore } from "../stores/privateExportStore";

const save = (aiPrivate?: boolean) => saveExportFile({ defaultName: "Standup", extension: "md", filterLabel: "Markdown", content: "# Standup", aiPrivate });
const asked = () => usePrivateExportStore.getState().pending;

beforeEach(() => {
  dialog.save.mockReset();
  fs.writeTextFile.mockReset().mockResolvedValue(undefined);
  usePrivateExportStore.setState({ pending: null });
  useSourcesStore.setState({ config: { ...DEFAULT_SOURCES_CONFIG, notes_folders: [{ id: "f1", label: "Team vault", path: "D:\\Notes\\Vault", enabled: true }] } });
});
afterEach(() => useSourcesStore.setState({ config: DEFAULT_SOURCES_CONFIG }));

describe("saving a meeting kept out of AI", () => {
  it("asks first when the file goes into a library folder the AI chats read, naming the folder, and writes it on a yes", async () => {
    dialog.save.mockResolvedValue("D:\\Notes\\Vault\\Standup.md");
    const saved = save(true);
    await vi.waitFor(() => expect(asked()).not.toBeNull());
    expect(asked()?.folder).toBe("Team vault");
    expect(fs.writeTextFile).not.toHaveBeenCalled();
    usePrivateExportStore.getState().answer(true);
    expect(await saved).toBe(true);
    expect(fs.writeTextFile).toHaveBeenCalledWith("D:\\Notes\\Vault\\Standup.md", "# Standup");
  });

  it("writes nothing on a no", async () => {
    dialog.save.mockResolvedValue("D:\\Notes\\Vault\\Standup.md");
    const saved = save(true);
    await vi.waitFor(() => expect(asked()).not.toBeNull());
    usePrivateExportStore.getState().answer(false);
    expect(await saved).toBe(false);
    expect(fs.writeTextFile).not.toHaveBeenCalled();
    expect(asked()).toBeNull();
  });

  it("asks nothing for a folder the AI chats do not read", async () => {
    dialog.save.mockResolvedValue("D:\\Elsewhere\\Standup.md");
    expect(await save(true)).toBe(true);
    expect(asked()).toBeNull();
    expect(fs.writeTextFile).toHaveBeenCalledTimes(1);
  });

  it("asks nothing for a meeting that is not private, even in a library folder", async () => {
    dialog.save.mockResolvedValue("D:\\Notes\\Vault\\Standup.md");
    expect(await save(false)).toBe(true);
    expect(asked()).toBeNull();
  });

  it("answers an open question with no when a new one comes", async () => {
    dialog.save.mockResolvedValue("D:\\Notes\\Vault\\Standup.md");
    const first = save(true);
    await vi.waitFor(() => expect(asked()).not.toBeNull());
    const open = asked();
    const second = save(true);
    expect(await first).toBe(false);
    await vi.waitFor(() => expect(asked()).not.toBe(open));
    expect(asked()).not.toBeNull();
    usePrivateExportStore.getState().answer(true);
    expect(await second).toBe(true);
  });
});
