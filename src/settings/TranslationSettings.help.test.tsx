// Every control on the Translation tab has hover help. No allowlist.
// The OPUS-MT model manager is its own component (W3's files), so it is stubbed here.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));

const ipc = vi.hoisted(() => ({
  hasApiKey: vi.fn(),
  getApiKey: vi.fn(),
  getTranslationLanguages: vi.fn(),
  listOpusMtModels: vi.fn(),
  setTranslationProvider: vi.fn(),
  testTranslationConnection: vi.fn(),
  storeApiKey: vi.fn(),
  deleteApiKey: vi.fn(),
}));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/ipc")>()),
  ...ipc,
}));
vi.mock("./OpusMtModelManager", () => ({ OpusMtModelManager: () => <div data-testid="opus-mt-manager" /> }));

import { TranslationSettings } from "./TranslationSettings";
import { useTranslationStore } from "../stores/translationStore";
import { expectHelpOnEveryControl } from "../test/helpCoverage";

async function renderTab() {
  let utils!: ReturnType<typeof render>;
  await act(async () => {
    utils = render(<TranslationSettings />);
  });
  return utils;
}

beforeEach(() => {
  ipc.hasApiKey.mockResolvedValue(false);
  ipc.getApiKey.mockResolvedValue(null);
  ipc.getTranslationLanguages.mockResolvedValue([]);
  ipc.listOpusMtModels.mockResolvedValue([]);
  ipc.setTranslationProvider.mockResolvedValue(undefined);
  ipc.testTranslationConnection.mockResolvedValue({ connected: true, language_count: 30, response_ms: 120, error: null });
  useTranslationStore.setState({ provider: "microsoft" });
});
afterEach(cleanup);

describe("Translation settings help coverage", () => {
  it("cloud provider with no key", async () => {
    const { container } = await renderTab();
    expectHelpOnEveryControl(container);
  });

  it("cloud provider with a typed key (Save & Test) and the key shown", async () => {
    const { container } = await renderTab();
    fireEvent.change(container.querySelector("input[type=password]")!, { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Show API key" }));
    expect(screen.getByRole("button", { name: /Save & Test/ })).toBeInTheDocument();
    expectHelpOnEveryControl(container);
  });

  it("cloud provider with a stored key (Test Connection and Clear)", async () => {
    ipc.hasApiKey.mockResolvedValue(true);
    ipc.getApiKey.mockResolvedValue("stored");
    const { container } = await renderTab();
    expect(screen.getByRole("button", { name: "Clear" })).toBeInTheDocument();
    expectHelpOnEveryControl(container);
  });

  it("DeepL (no region) and the LLM provider with Make Active offered", async () => {
    const { container } = await renderTab();
    fireEvent.click(screen.getByRole("button", { name: /DeepL/ }));
    expectHelpOnEveryControl(container);
    fireEvent.click(screen.getByRole("button", { name: /LLM Translation/ }));
    expect(screen.getByRole("button", { name: /Make Active/ })).toBeInTheDocument();
    expectHelpOnEveryControl(container);
  });

  it("OPUS-MT selected", async () => {
    const { container } = await renderTab();
    fireEvent.click(screen.getByRole("button", { name: /OPUS-MT/ }));
    expect(screen.getByTestId("opus-mt-manager")).toBeInTheDocument();
    expectHelpOnEveryControl(container);
  });

  it("has no title attributes", async () => {
    const { container } = await renderTab();
    expect(container.querySelectorAll("[title]")).toHaveLength(0);
  });
});
