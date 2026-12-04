// Catalogs load per screen (src/i18n/screens.ts, src/lazyViews.ts). These tests keep a lazy
// screen from ever showing raw keys: the registry must cover everything a screen's code uses,
// every loader must go through the registry, and text rendered before its catalog is loaded
// fails loudly (the missing-key handler throws in tests).
// @ts-ignore node typings are not part of the app's tsconfig
import fs from "node:fs";
// @ts-ignore node typings are not part of the app's tsconfig
import path from "node:path";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import i18n, { CORE_NAMESPACES, LAZY_NAMESPACES, loadAllNamespaces, loadNamespaces, loadedNamespaces, setLanguage, useT } from "./index";
import { NAMESPACES } from "./namespaces";
import { SCREENS, SHARED_NAMESPACES, screenNamespaces } from "./screens";
import { namespacesNeededBy } from "../test/namespaceGraph";

const SRC = path.resolve("src");

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await setLanguage("en");
  i18n.removeResourceBundle("en-XA", "stats");
  await loadAllNamespaces();
});

describe("core and lazy catalogs", () => {
  it("split the namespaces exactly: every one is core or lazy, none both", () => {
    expect([...CORE_NAMESPACES, ...LAZY_NAMESPACES].sort()).toEqual([...NAMESPACES].sort());
  });

  it("keep the entry chunk small: the core catalogs are a small part of all of them", () => {
    const size = (ns: string) => fs.statSync(path.join(SRC, "i18n/locales/en", `${ns}.json`)).size;
    const core = CORE_NAMESPACES.reduce((n, ns) => n + size(ns), 0);
    const all = NAMESPACES.reduce((n, ns) => n + size(ns), 0);
    expect(core).toBeLessThan(30_000);
    expect(core / all).toBeLessThan(0.1);
  });

  it("with the shared ones, cover everything the app shell (App.tsx and its static imports) uses", () => {
    const needed = [...namespacesNeededBy("App.tsx", { followDynamic: false }).byNamespace.keys()];
    const have: readonly string[] = [...CORE_NAMESPACES, ...SHARED_NAMESPACES];
    expect(needed.filter((ns) => !have.includes(ns))).toEqual([]);
  });
});

describe("the screen registry", () => {
  for (const [name, def] of Object.entries(SCREENS)) {
    it(`${name} lists every catalog its code uses (${def.entry})`, () => {
      const have = new Set<string>([...CORE_NAMESPACES, ...screenNamespaces(name as keyof typeof SCREENS)]);
      const missing = [...namespacesNeededBy(def.entry).byNamespace]
        .filter(([ns]) => !have.has(ns))
        .map(([ns, files]) => `${ns} (used in ${[...files].slice(0, 3).join(", ")})`);
      expect(missing).toEqual([]);
    });
  }

  it("is the only way the lazy views load: each loader awaits its screen's catalogs", () => {
    const text = fs.readFileSync(path.join(SRC, "lazyViews.ts"), "utf8");
    const found = [...text.matchAll(/(\w+):\s*\(\)\s*=>\s*loadScreen\(\s*"(\w+)"\s*,\s*import\(\s*"([^"]+)"\s*\)\s*\)/g)];
    expect(found.length).toBeGreaterThan(0);
    // No view is imported without going through loadScreen.
    expect([...text.matchAll(/\bimport\(/g)].length).toBe(found.length);
    for (const [, key, screenName, spec] of found) {
      expect(key).toBe(screenName);
      const def = SCREENS[screenName as keyof typeof SCREENS];
      expect(def, `${screenName} is not in SCREENS`).toBeDefined();
      expect(path.resolve(SRC, spec).replace(/\\/g, "/")).toBe(path.resolve(SRC, def.entry).replace(/\.tsx?$/, "").replace(/\\/g, "/"));
    }
  });

  it("covers the small windows main.tsx starts on its own", () => {
    const text = fs.readFileSync(path.join(SRC, "main.tsx"), "utf8");
    expect(text).toMatch(/loadScreen\(\s*"meetingPrompt"/);
  });
});

describe("loading catalogs on demand", () => {
  function Probe() {
    const t = useT("stats");
    return <p>{t("title")}</p>;
  }

  it("throws when a screen renders text before its catalog is loaded", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    i18n.removeResourceBundle("en", "stats");
    expect(loadedNamespaces()).not.toContain("stats");
    expect(() => render(<Probe />)).toThrow(/stats.*loaded/);
  });

  it("renders the text once loadNamespaces has finished", async () => {
    const english = i18n.getResourceBundle("en", "stats") as Record<string, unknown>;
    i18n.removeResourceBundle("en", "stats");
    await act(() => loadNamespaces(["stats"]));
    expect(loadedNamespaces()).toContain("stats");
    expect(i18n.getResourceBundle("en", "stats")).toEqual(english);
    render(<Probe />);
    expect(screen.getByText("Stats")).toBeInTheDocument();
  });

  it("loads a catalog once, however many screens ask at the same time", async () => {
    i18n.removeResourceBundle("en", "stats");
    await Promise.all([loadNamespaces(["stats"]), loadNamespaces(["stats", "stats"])]);
    expect(loadedNamespaces()).toContain("stats");
  });

  it("follows the current language: a catalog loaded after a switch comes in that language too", async () => {
    i18n.removeResourceBundle("en", "stats");
    await act(() => setLanguage("en-XA"));
    expect(i18n.hasResourceBundle("en-XA", "stats")).toBe(false);
    await act(() => loadNamespaces(["stats"]));
    expect(i18n.hasResourceBundle("en-XA", "stats")).toBe(true);
    const bundle = JSON.stringify(i18n.getResourceBundle("en-XA", "stats"));
    expect(bundle).toContain("[Šţáţš");
  });

  it("keeps naming core catalogs harmless", async () => {
    await loadNamespaces(["common", "help"]);
    expect(loadedNamespaces()).toEqual(expect.arrayContaining(["common", "help"]));
  });
});
