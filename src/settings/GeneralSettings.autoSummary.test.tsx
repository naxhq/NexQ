// Settings > General > Write a summary after each meeting: on by default, with plain help, saved when turned off.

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

beforeEach(() => {
  persisted.length = 0;
  useConfigStore.setState({ autoSummary: true });
});

afterEach(() => cleanup());

describe("Write a summary after each meeting", () => {
  it("is on by default, says what it skips, and has hover help in plain words", async () => {
    const user = userEvent.setup();
    render(<GeneralSettings />);
    await act(async () => {});
    const sw = screen.getByRole("switch", { name: "Write a summary after each meeting" });
    expect(sw).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/Very short meetings and meetings kept out of AI are skipped/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "About Write a summary after each meeting" }));
    const help = (await screen.findByRole("tooltip")).textContent ?? "";
    expect(help).toMatch(/same summary the Summary tab makes/);
    expect(help).toMatch(/never does this for a meeting kept out of AI, nor for a very short one/);
    expect(help).toMatch(/the meeting's Summary tab shows the error with Try again/);
    expect(help).not.toMatch(/recap/i);
  });

  it("turning it off is saved", async () => {
    const user = userEvent.setup();
    render(<GeneralSettings />);
    await act(async () => {});
    await user.click(screen.getByRole("switch", { name: "Write a summary after each meeting" }));
    expect(persisted.filter((p) => p.key === "autoSummary").map((p) => p.value)).toEqual([false]);
    expect(useConfigStore.getState().autoSummary).toBe(false);
  });
});
