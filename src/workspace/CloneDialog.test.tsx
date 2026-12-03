import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

import { setLanguage } from "../i18n";
import { CloneDialog } from "./CloneDialog";
import { mockBackend, seedWorkspaces, ws } from "./testUtils";

const GEN = ws();
const ACME = ws({ id: "acme", name: "Acme", is_default: false });

beforeEach(() => {
  seedWorkspaces([GEN, ACME], "acme");
  mockBackend({ list_workspaces: [GEN, ACME] });
});
afterEach(async () => {
  cleanup();
  await setLanguage("en");
});

// The copy's suggested name comes from the catalog, so it reads naturally in each language.
describe("CloneDialog suggested name", () => {
  const nameField = () => screen.getByDisplayValue(/Acme/) as HTMLInputElement;

  it("is '<name> copy' in English", () => {
    render(<CloneDialog workspace={ACME} onClose={() => {}} />);
    expect(nameField().value).toBe("Acme copy");
  });

  it("follows the UI language in German", async () => {
    await setLanguage("de");
    render(<CloneDialog workspace={ACME} onClose={() => {}} />);
    expect(nameField().value).toBe("Acme (Kopie)");
  });

  it("follows the UI language in Japanese and uses the General workspace's translated name", async () => {
    await setLanguage("ja");
    render(<CloneDialog workspace={ACME} onClose={() => {}} />);
    expect(nameField().value).toBe("Acmeのコピー");
    cleanup();
    render(<CloneDialog workspace={GEN} onClose={() => {}} />);
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toMatch(/のコピー$/);
    expect((screen.getByRole("textbox") as HTMLInputElement).value).not.toContain("General");
  });
});
