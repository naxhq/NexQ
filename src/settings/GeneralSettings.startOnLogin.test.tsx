// Settings > General > Start on Login: the switch registers (or removes) the Windows login item
// through the backend, and the saved value is kept in step with what the backend could do.

import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ipc = vi.hoisted(() => ({
  hasProxyPassword: vi.fn(async () => true),
  getStealthSupport: vi.fn(async () => ({ supported: true, note: null })),
  getLogInfo: vi.fn(async () => ({ file: "C:/logs/nexq.log", verbose: false })),
  getRecentLogs: vi.fn(async () => ""),
  setLoginItem: vi.fn(async (_enabled: boolean): Promise<void> => {}),
}));
vi.mock("../lib/ipc", async (orig) => ({ ...(await orig<typeof import("../lib/ipc")>()), ...ipc }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
const persisted = vi.hoisted(() => [] as Array<{ key: string; value: unknown }>);
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    set: async (key: string, value: unknown) => void persisted.push({ key, value }),
    get: async () => undefined,
    onKeyChange: async () => () => {},
  }),
}));

import { useConfigStore } from "../stores/configStore";
import { GeneralSettings } from "./GeneralSettings";

const savedStartOnLogin = () => persisted.filter((p) => p.key === "startOnLogin").map((p) => p.value);

beforeEach(() => {
  ipc.setLoginItem.mockReset().mockResolvedValue(undefined);
  persisted.length = 0;
  useConfigStore.setState({ startOnLogin: false });
});

afterEach(() => cleanup());

async function toggle() {
  render(<GeneralSettings />);
  await act(async () => {});
  return screen.getByRole("switch", { name: "Start on Login" });
}

describe("Start on Login switch", () => {
  it("turning it on asks the backend for the login item and saves the choice", async () => {
    const user = userEvent.setup();
    const sw = await toggle();
    expect(sw).toHaveAttribute("aria-checked", "false");
    await user.click(sw);
    await act(async () => {});
    expect(ipc.setLoginItem).toHaveBeenCalledTimes(1);
    expect(ipc.setLoginItem).toHaveBeenCalledWith(true);
    expect(sw).toHaveAttribute("aria-checked", "true");
    expect(savedStartOnLogin()).toEqual([true]);
  });

  it("turning it off removes the login item", async () => {
    useConfigStore.setState({ startOnLogin: true });
    const user = userEvent.setup();
    const sw = await toggle();
    expect(sw).toHaveAttribute("aria-checked", "true");
    await user.click(sw);
    await act(async () => {});
    expect(ipc.setLoginItem).toHaveBeenCalledWith(false);
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(savedStartOnLogin()).toEqual([false]);
  });

  it("goes back to off, and saves that, when the backend could not register it", async () => {
    ipc.setLoginItem.mockRejectedValue("cannot write the login item (Windows error 5)");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const user = userEvent.setup();
    const sw = await toggle();
    await user.click(sw);
    await act(async () => {});
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(useConfigStore.getState().startOnLogin).toBe(false);
    expect(savedStartOnLogin()).toEqual([true, false]);
    warn.mockRestore();
  });

  it("says what it does in the help text: tray, no window, never records by itself", async () => {
    const { englishText } = await import("../i18n");
    const help = englishText("settings", "general.startOnLogin.help") ?? "";
    expect(help).toMatch(/tray/);
    expect(help).toMatch(/No window shows/);
    expect(help).toMatch(/never starts recording by itself/);
  });
});
