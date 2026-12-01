import { describe, expect, it } from "vitest";
import {
  MAX_TERMS_PER_LIST,
  cleanTerm,
  parseCsvRows,
  parseTermsCsv,
  previewCsv,
  previewTerms,
  splitPasted,
  termsToCsv,
} from "./vocabulary";

describe("cleanTerm", () => {
  it("trims, folds whitespace and refuses empty, over-long and unreadable terms", () => {
    expect(cleanTerm("  NexQ  ")).toEqual({ term: "NexQ" });
    expect(cleanTerm("Acme \t\n Corp")).toEqual({ term: "Acme Corp" });
    expect(cleanTerm("﻿Kubernetes")).toEqual({ term: "Kubernetes" });
    expect(cleanTerm("   ")).toEqual({ problem: "empty" });
    expect(cleanTerm("x".repeat(100))).toEqual({ term: "x".repeat(100) });
    expect(cleanTerm("x".repeat(101))).toEqual({ problem: "too_long" });
    // 100 characters, not 100 UTF-16 units: an emoji is one character
    expect(cleanTerm("😀".repeat(100))).toEqual({ term: "😀".repeat(100) });
    expect(cleanTerm("bad\u0007term")).toEqual({ problem: "unreadable" });
  });
});

describe("previewTerms", () => {
  it("counts added, duplicate (case-insensitive) and invalid terms", () => {
    const r = previewTerms(["NexQ", "nexq", " NEXQ ", "Zoom", "", "x".repeat(101)], []);
    expect(r.terms).toEqual(["NexQ", "Zoom"]);
    expect([r.added, r.duplicates, r.invalid, r.overLimit]).toEqual([2, 2, 2, 0]);
  });

  it("counts a term already in the list as a duplicate", () => {
    const r = previewTerms(["zoom", "Teams"], ["Zoom"]);
    expect(r.terms).toEqual(["Teams"]);
    expect(r.duplicates).toBe(1);
  });

  it("stops at the list limit", () => {
    const existing = Array.from({ length: MAX_TERMS_PER_LIST - 1 }, (_, i) => `t${i}`);
    const r = previewTerms(["a", "b", "c"], existing);
    expect(r.terms).toEqual(["a"]);
    expect(r.overLimit).toBe(2);
  });
});

describe("parseCsvRows", () => {
  it("reads quoted fields, escaped quotes, commas and line breaks inside quotes", () => {
    expect(parseCsvRows('a,"b, c","say ""hi""","line\nbreak"')).toEqual([["a", "b, c", 'say "hi"', "line\nbreak"]]);
  });

  it("accepts CRLF, LF and CR, and skips blank lines", () => {
    expect(parseCsvRows("a\r\nb\n\nc\rd")).toEqual([["a"], ["b"], ["c"], ["d"]]);
  });

  it("keeps a quoted empty field as a row (an invalid term, not a blank line)", () => {
    expect(parseCsvRows('a\n""\nb')).toEqual([["a"], [""], ["b"]]);
  });

  it("ignores a byte order mark and a missing final newline", () => {
    expect(parseCsvRows("﻿term\nNexQ")).toEqual([["term"], ["NexQ"]]);
  });
});

describe("parseTermsCsv", () => {
  it("skips a header row (any case) and reads the term column", () => {
    expect(parseTermsCsv("term\nNexQ\nZoom")).toEqual(["NexQ", "Zoom"]);
    expect(parseTermsCsv("Term\r\nNexQ")).toEqual(["NexQ"]);
    expect(parseTermsCsv("TERMS\nNexQ")).toEqual(["NexQ"]);
  });

  it("works without a header", () => {
    expect(parseTermsCsv("NexQ\nZoom\n")).toEqual(["NexQ", "Zoom"]);
  });

  it("takes the first column of a header-less file with several columns", () => {
    expect(parseTermsCsv("NexQ,product\nZoom,app")).toEqual(["NexQ", "Zoom"]);
  });

  it("takes the column called term when there is one", () => {
    expect(parseTermsCsv("kind,term\nproduct,NexQ\napp,Zoom")).toEqual(["NexQ", "Zoom"]);
  });

  it("does not drop a first line that only looks like a header (a term called Terminal)", () => {
    expect(parseTermsCsv("Terminal\nNexQ")).toEqual(["Terminal", "NexQ"]);
  });

  it("is empty for an empty file", () => {
    expect(parseTermsCsv("")).toEqual([]);
    expect(parseTermsCsv("﻿\n\n")).toEqual([]);
  });
});

describe("previewCsv", () => {
  it("previews a file with a BOM, quotes, duplicates and invalid rows", () => {
    const text =
      "﻿term\r\nNexQ\r\n\"Acme, Inc.\"\r\nnexq\r\n\"\"\r\n" + "x".repeat(101) + "\r\nZoom\r\n";
    const r = previewCsv(text, ["zoom"]);
    expect(r.terms).toEqual(["NexQ", "Acme, Inc."]);
    expect([r.added, r.duplicates, r.invalid]).toEqual([2, 2, 2]);
  });

  it("previews a header-less list", () => {
    const r = previewCsv("A\nB\na", []);
    expect(r.terms).toEqual(["A", "B"]);
    expect(r.duplicates).toBe(1);
  });
});

describe("termsToCsv", () => {
  it("writes a header and one term per line, quoting what needs it, with a BOM", () => {
    const csv = termsToCsv(["NexQ", "Acme, Inc.", 'Say "hi"']);
    expect(csv.startsWith("﻿term\r\n")).toBe(true);
    expect(csv).toBe('﻿term\r\nNexQ\r\n"Acme, Inc."\r\n"Say ""hi"""\r\n');
  });

  it("round-trips through the parser", () => {
    const terms = ["NexQ", "Acme, Inc.", 'Say "hi"', "Müller", "会议"];
    expect(parseTermsCsv(termsToCsv(terms))).toEqual(terms);
  });
});

describe("splitPasted", () => {
  it("makes a term of every non-empty line", () => {
    expect(splitPasted("A\r\n B \n\nC")).toEqual(["A", "B", "C"]);
  });
});
