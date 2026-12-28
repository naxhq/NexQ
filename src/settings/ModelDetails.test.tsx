import { cleanup, render, screen, within } from "@testing-library/react";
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
    const names = new Intl.DisplayNames(undefined, { type: "language" });
    expect(screen.getByText(["en", "es", "ja"].map((code) => names.of(code)).join(", "))).toBeTruthy();
  });

  it("does not claim Live for a model that is not", () => {
    render(<ModelDetails info={{ ...english, live: false }} />);
    expect(screen.queryByText("Live")).toBeNull();
  });
});

describe("benchmarks, Files only and unknown languages", () => {
  beforeEach(() => shell.open.mockReset().mockResolvedValue(undefined));
  afterEach(cleanup);

  it("names the dataset of a published number and opens its source in the browser", async () => {
    const info: LocalSTTModelDetails = {
      ...english,
      benchmarks: [
        { metric: "WER", dataset: "LibriSpeech test-clean", percent: 2.46, note: "560 ms chunks", source: "Model card", source_url: "https://huggingface.co/nvidia/x" },
        { metric: "CER", dataset: "AISHELL-1 test", percent: 2.96, note: "", source: "SenseVoice paper, Table 6", source_url: "https://arxiv.org/abs/2407.04051" },
      ],
    };
    render(<ModelDetails info={info} />);
    const list = screen.getByTestId("model-accuracy");
    expect(list).toHaveTextContent("WER 2.46% LibriSpeech clean (560 ms chunks) · Model card");
    expect(list).toHaveTextContent("CER 2.96% AISHELL-1 test · SenseVoice paper, Table 6");
    await userEvent.click(screen.getByRole("link", { name: "Model card" }));
    expect(shell.open).toHaveBeenCalledWith("https://huggingface.co/nvidia/x");
  });

  it("says not published instead of inventing a number", () => {
    render(<ModelDetails info={{ ...english, benchmarks: [] }} />);
    expect(screen.getByTestId("model-accuracy")).toHaveTextContent("Published accuracy: not published");
    cleanup();
    render(<ModelDetails info={english} />);
    expect(screen.getByTestId("model-accuracy")).toHaveTextContent("not published");
  });

  it("marks a Files-only model and an estimated memory figure, and shows unknown languages", () => {
    render(<ModelDetails info={{ ...english, live: false, ram_mb: 180, ram_source: "Estimated from the model files (about 1.3 times their size), not measured", languages_known: false, license: "Unknown", license_url: "" }} />);
    expect(screen.getByText("Files only")).toBeTruthy();
    expect(screen.queryByText("Live")).toBeNull();
    expect(screen.getByText("~180 MB memory per side")).toBeTruthy();
    expect(screen.getByText("Languages: Unknown")).toBeTruthy();
    expect(screen.getByText("Unknown")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Unknown" })).toBeNull();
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

describe("ModelDetails for a whisper model that is too slow for live", () => {
  afterEach(cleanup);

  it("says Files only on most PCs, with the honest reason, instead of Live", () => {
    render(<ModelDetails info={multilingual} tooSlowForLive />);
    expect(screen.queryByText("Live")).toBeNull();
    const badge = screen.getByText("Files only on most PCs");
    expect(badge).not.toHaveAttribute("title");
    // The reason is in the help bubble, drawn by the app.
    expect(within(badge).getByRole("button", { name: "About Files only on most PCs" })).toBeInTheDocument();
  });
});
