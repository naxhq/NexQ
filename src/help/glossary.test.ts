import { describe, expect, it } from "vitest";
import help from "../i18n/locales/en/help.json";
import { GLOSSARY, GLOSSARY_IDS, glossaryLink } from "./glossary";

// The terms the 3.4.0 plan lists, in the plan's words.
const PLANNED = [
  "wer", "cer", "speed", "liveVsFiles", "partialFinal", "latency", "vad", "tellingSpeakersApart", "keyterm",
  "vocabulary", "soundFromThisPc", "echoCancellation", "int8", "memoryPerSide", "onPcVsOnline", "stt", "llm", "rag",
  "embeddings", "mcp", "cliAgent", "workspace", "transcriptVersion", "editedLines", "retention", "proxy", "icsFeed",
  "hideFromScreenShare", "splitRecording", "librispeechFleurs", "tokens",
];

const entries = help as Record<string, { term?: string; body?: string }>;

describe("glossary", () => {
  it("has every planned term, and the catalog has nothing the glossary does not list", () => {
    expect([...GLOSSARY_IDS].sort()).toEqual([...PLANNED].sort());
    expect(Object.keys(entries).sort()).toEqual([...GLOSSARY_IDS].sort());
  });

  it.each(GLOSSARY_IDS)("%s has a term and a short plain body", (id) => {
    const { term, body } = entries[id];
    expect(term && term.trim().length).toBeGreaterThan(0);
    expect(body && body.trim().length).toBeGreaterThan(0);
    // What it does, the trade-off: two sentences at most.
    expect(body!.split(/(?<=[.!?])\s+/).length).toBeLessThanOrEqual(2);
    expect(`${term} ${body}`).not.toMatch(/[–—]/); // no dashes used as breaks
  });

  it("links go to https pages", () => {
    for (const id of GLOSSARY_IDS) {
      const link = glossaryLink(id);
      if (link) expect(link).toMatch(/^https:\/\//);
    }
    expect(Object.keys(GLOSSARY).length).toBe(GLOSSARY_IDS.length);
  });
});
