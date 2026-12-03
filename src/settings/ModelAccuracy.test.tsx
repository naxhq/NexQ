import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LocalSTTModelDetails, PublishedWer } from "../lib/types";
import { groupAccuracy } from "../lib/publishedAccuracy";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
// Written by the Rust test `the_frontend_fixture_of_every_models_published_numbers_is_current`
// from the real registry, so this runs over every model NexQ ships.
import registry from "./__fixtures__/registry-benchmarks.json";

vi.mock("@tauri-apps/plugin-shell", () => ({ open: vi.fn() }));

import { ModelDetails, PublishedAccuracy } from "./ModelDetails";

afterEach(cleanup);

const base: LocalSTTModelDetails = { license: "MIT", license_url: "https://opensource.org/license/mit", ram_mb: 750, live: true, languages: [] };

describe("published accuracy", () => {
  it("shows LibriSpeech clean and other on ONE line with ONE link", () => {
    const info = { ...base, benchmarks: registry["parakeet_tdt/parakeet-tdt-0.6b-v3-int8"] as PublishedWer[] };
    render(<PublishedAccuracy info={info} />);
    const box = screen.getByTestId("model-accuracy");
    expect(within(box).getAllByRole("listitem")).toHaveLength(1);
    expect(box).toHaveTextContent("WER 1.93% LibriSpeech clean · 3.59% LibriSpeech other · Model card");
    expect(within(box).getAllByRole("link")).toHaveLength(1);
  });

  it("has the heading Published accuracy with the WER explanation behind it", () => {
    render(<PublishedAccuracy info={{ ...base, benchmarks: registry["whisper_cpp/small"] as PublishedWer[] }} />);
    expect(screen.getByText("Published accuracy")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "About Word error rate (WER)" })).toBeInTheDocument();
    // a decoding detail all the numbers share is said once
    expect(screen.getByTestId("model-accuracy")).toHaveTextContent("7.6% LibriSpeech other (greedy decoding) · Whisper paper, Table 8");
  });

  it("keeps WER and CER apart on a line they share a source on, and explains CER", () => {
    render(<PublishedAccuracy info={{ ...base, benchmarks: registry["sherpa_onnx/sense-voice-small"] as PublishedWer[] }} />);
    const box = screen.getByTestId("model-accuracy");
    expect(within(box).getAllByRole("listitem")).toHaveLength(1);
    expect(box).toHaveTextContent("CER 2.96% AISHELL-1 test · WER 3.15% LibriSpeech clean · SenseVoice paper, Table 6");
    expect(within(box).getByRole("button", { name: "About Character error rate (CER)" })).toBeInTheDocument();
  });

  it("shows numbers with different decoding details each with its own detail", () => {
    const lines = groupAccuracy([
      { metric: "WER", dataset: "A", percent: 1, note: "greedy", source: "S", source_url: "https://x" },
      { metric: "WER", dataset: "B", percent: 2, note: "beam", source: "S", source_url: "https://x" },
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0].sharedNote).toBe("");
    expect(lines[0].parts.map((p) => p.note)).toEqual(["greedy", "beam"]);
  });

  it("no registry model shows the same link twice, and every number is shown once", () => {
    const entries = Object.entries(registry) as [string, PublishedWer[]][];
    expect(entries.length).toBeGreaterThanOrEqual(15);
    let withNumbers = 0;
    for (const [id, benchmarks] of entries) {
      const lines = groupAccuracy(benchmarks);
      const urls = lines.map((l) => l.url);
      expect(new Set(urls).size, `${id} lists a link twice: ${urls.join(" ")}`).toBe(urls.length);
      expect(lines.flatMap((l) => l.parts).length, `${id} drops a number`).toBe(benchmarks.length);
      // and as drawn: one link per line, no link repeated on screen
      cleanup();
      render(<PublishedAccuracy info={{ ...base, benchmarks }} />);
      const hrefs = screen.queryAllByRole("link").map((a) => a.getAttribute("href"));
      expect(new Set(hrefs).size, `${id} shows a link twice on screen`).toBe(hrefs.length);
      expect(hrefs).toHaveLength(lines.length);
      if (benchmarks.length > 0) withNumbers += 1;
    }
    expect(withNumbers).toBeGreaterThanOrEqual(12);
  });

  it("memory, license, live and files only each have help, and so do the numbers' terms", () => {
    const { container } = render(<ModelDetails info={{ ...base, benchmarks: registry["whisper_cpp/tiny"] as PublishedWer[] }} />);
    for (const name of ["About Live and Files only", "About 750 MB memory per side", "About License"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    expectHelpOnEveryControl(container, { allow: [/^MIT$/, /^Model card$/, /^Whisper paper/] });
  });
});
