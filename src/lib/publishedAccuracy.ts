// How a model's published error rates are laid out: one line per source, with ONE link. Numbers
// that come from the same page (LibriSpeech clean and other from one model card) share a line
// instead of linking the page twice.

import type { PublishedWer } from "./types";

/** One number on a line. `metric` is set on the first number and wherever the metric changes. */
export interface AccuracyPart {
  metric: string | null;
  percent: number;
  dataset: string;
  /** The decoding detail of this number, only when the numbers on the line do not share one. */
  note: string;
}

export interface AccuracyLine {
  source: string;
  url: string;
  parts: AccuracyPart[];
  /** A decoding detail all the numbers on the line share ("greedy decoding"), else empty. */
  sharedNote: string;
}

/** "LibriSpeech test-clean" is "LibriSpeech clean": the split is the part people read. */
export function shortDataset(dataset: string): string {
  return dataset.replace(/^LibriSpeech test-(clean|other)$/, "LibriSpeech $1");
}

/** The lines of a model's published numbers, in the order the registry lists them. */
export function groupAccuracy(benchmarks: readonly PublishedWer[]): AccuracyLine[] {
  const lines: AccuracyLine[] = [];
  for (const b of benchmarks) {
    let line = lines.find((l) => l.url === b.source_url);
    if (!line) {
      line = { source: b.source, url: b.source_url, parts: [], sharedNote: "" };
      lines.push(line);
    }
    line.parts.push({
      metric: lastMetric(line) === b.metric ? null : b.metric,
      percent: b.percent,
      dataset: shortDataset(b.dataset),
      note: b.note,
    });
  }
  for (const line of lines) {
    const notes = new Set(line.parts.map((p) => p.note));
    if (notes.size === 1) {
      line.sharedNote = [...notes][0];
      for (const p of line.parts) p.note = "";
    }
  }
  return lines;
}

/** The metric the last part of a line is counted under (parts only carry it when it changes). */
function lastMetric(line: AccuracyLine): string | null {
  for (let i = line.parts.length - 1; i >= 0; i--) {
    const m = line.parts[i].metric;
    if (m !== null) return m;
  }
  return null;
}
