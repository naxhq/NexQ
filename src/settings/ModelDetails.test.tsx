import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalSTTModelDetails } from "../lib/types";

const shell = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("@tauri-apps/plugin-shell", () => ({ open: (url: string) => shell.open(url) }));

import { ModelDetails, formatRam, languageNames } from "./ModelDetails";

const english: LocalSTTModelDetails = {
  license: "NVIDIA Open Model License",
  license_url: "https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/",
  ram_mb: 750,
  live: true,
  languages: [],
};

const multilingual: LocalSTTModelDetails = {
  license: "OpenMDW-1.1",
  license_url: "https://openmdw.ai/license/1-1/",
  ram_mb: 1536,
  live: true,
  languages: ["en", "es", "ja"],
};

describe("ModelDetails", () => {
  beforeEach(() => shell.open.mockReset().mockResolvedValue(undefined));
  afterEach(cleanup);

  it("says a model is live, what it costs in memory, that it is English and under which licence", () => {
    render(<ModelDetails info={english} />);
    expect(screen.getByText("Live")).toBeTruthy();
    expect(screen.getByText("750 MB memory per side")).toBeTruthy();
    expect(screen.getByText("English only")).toBeTruthy();
    expect(screen.getByRole("link", { name: "NVIDIA Open Model License" })).toBeTruthy();
    expect(screen.queryByText("Languages")).toBeNull();
  });

  it("opens the licence in the browser, not inside the app", async () => {
    render(<ModelDetails info={english} />);
    await userEvent.click(screen.getByRole("link", { name: "NVIDIA Open Model License" }));
    expect(shell.open).toHaveBeenCalledWith(english.license_url);
  });

  it("counts the languages of a multilingual model and lists them by name", () => {
    render(<ModelDetails info={multilingual} />);
    expect(screen.getByText("3 languages")).toBeTruthy();
    expect(screen.getByText("1.5 GB memory per side")).toBeTruthy();
    expect(screen.getByText("Languages")).toBeTruthy();
    expect(screen.getByText(/English, Spanish, Japanese/)).toBeTruthy();
  });

  it("does not claim Live for a model that is not", () => {
    render(<ModelDetails info={{ ...english, live: false }} />);
    expect(screen.queryByText("Live")).toBeNull();
  });
});

describe("helpers", () => {
  it("formats memory", () => {
    expect(formatRam(750)).toBe("750 MB");
    expect(formatRam(1024)).toBe("1.0 GB");
  });

  it("falls back to the code for a language the browser cannot name", () => {
    expect(languageNames(["en", "zz-not-a-language-code-at-all"], "en")[0]).toBe("English");
    expect(languageNames(["not a code!"], "en")).toEqual(["not a code!"]);
  });
});
