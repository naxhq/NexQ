import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContextBar, ContextLayerInfo } from "../lib/types";
import { ContextWave } from "./ContextWave";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const bar = (id: string, layer: ContextBar["layer"], title: string, tokens: number): ContextBar => ({ id, layer, title, tokens, relevance: 0.6, pinned: false, included: true });
const BARS: ContextBar[] = [
  bar("instructions:workspace", "instructions", "Instructions", 300),
  bar("meeting:m1", "meetings", "Kickoff", 2400),
  bar("document:d1", "documents", "Contract", 1800),
];
const LAYERS: ContextLayerInfo[] = [
  { layer: "meetings", available: 54_000, sources: 6, searched: true },
  { layer: "folders", available: 90_000, sources: 12, searched: true },
];

const legendButton = (container: HTMLElement, name: RegExp) => within(container.querySelector<HTMLElement>("[data-wave-legend]")!).getByRole("button", { name });
const seg = (container: HTMLElement, layer: string) => container.querySelector<HTMLElement>(`[data-wave-seg="${layer}"]`)!;

function mediaQuery(reduce: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: reduce && q.includes("prefers-reduced-motion"),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

describe("the legend and the bars light each other up", () => {
  it("hovering a legend entry lifts its bars and dims the rest, and leaving puts them back", () => {
    const { container } = render(<ContextWave bars={BARS} window={200000} budget={60000} layers={LAYERS} />);
    const docs = legendButton(container, /^Documents/);
    expect(seg(container, "documents")).not.toHaveAttribute("data-hot");
    fireEvent.mouseEnter(docs);
    expect(docs).toHaveAttribute("data-hot", "on");
    expect(seg(container, "documents")).toHaveAttribute("data-hot", "on");
    expect(seg(container, "meetings")).toHaveAttribute("data-hot", "dim");
    expect(seg(container, "instructions")).toHaveAttribute("data-hot", "dim");
    fireEvent.mouseLeave(docs);
    expect(docs).not.toHaveAttribute("data-hot");
    for (const l of ["documents", "meetings", "instructions"]) expect(seg(container, l)).not.toHaveAttribute("data-hot");
  });

  it("gives keyboard focus on a legend entry the same highlight", () => {
    const { container } = render(<ContextWave bars={BARS} window={200000} budget={60000} layers={LAYERS} />);
    const summaries = legendButton(container, /^Meeting summaries/);
    fireEvent.focus(summaries);
    expect(seg(container, "meetings")).toHaveAttribute("data-hot", "on");
    expect(seg(container, "documents")).toHaveAttribute("data-hot", "dim");
    fireEvent.blur(summaries);
    expect(seg(container, "meetings")).not.toHaveAttribute("data-hot");
  });

  it("hovering or focusing a bar lights its legend entry, and only that bar", () => {
    const { container } = render(<ContextWave bars={BARS} window={200000} budget={60000} layers={LAYERS} />);
    fireEvent.mouseEnter(seg(container, "documents"));
    expect(legendButton(container, /^Documents/)).toHaveAttribute("data-hot", "on");
    expect(legendButton(container, /^Meeting summaries/)).not.toHaveAttribute("data-hot");
    expect(seg(container, "meetings")).toHaveAttribute("data-hot", "dim");
    fireEvent.mouseLeave(seg(container, "documents"));
    expect(legendButton(container, /^Documents/)).not.toHaveAttribute("data-hot");

    fireEvent.focus(seg(container, "meetings"));
    expect(legendButton(container, /^Meeting summaries/)).toHaveAttribute("data-hot", "on");
    // the transcripts are the same layer but have no bars of their own: they stay quiet
    expect(legendButton(container, /^Meeting transcripts/)).not.toHaveAttribute("data-hot");
    fireEvent.blur(seg(container, "meetings"));
    expect(legendButton(container, /^Meeting summaries/)).not.toHaveAttribute("data-hot");
  });

  it("dims nothing when an entry with no bars is hovered", () => {
    const { container } = render(<ContextWave bars={BARS} window={200000} budget={60000} layers={LAYERS} />);
    const transcripts = legendButton(container, /^Meeting transcripts/);
    fireEvent.mouseEnter(transcripts);
    expect(transcripts).toHaveAttribute("data-hot", "on");
    expect(seg(container, "meetings")).not.toHaveAttribute("data-hot");
    expect(seg(container, "documents")).not.toHaveAttribute("data-hot");
  });

  it("outlines what a searched layer can find when its entry is hovered", () => {
    const { container } = render(<ContextWave bars={BARS} window={200000} budget={60000} layers={LAYERS} />);
    fireEvent.mouseEnter(legendButton(container, /^Folders/));
    expect(container.querySelector('[data-wave-hint="folders"]')).toHaveAttribute("data-hot", "on");
    expect(container.querySelector('[data-wave-hint="meetings"]')).not.toHaveAttribute("data-hot");
  });
});

describe("the graph animates its changes", () => {
  it("slides and grows its bars (a 250 ms transition class) and its strokes", () => {
    mediaQuery(false);
    const { container } = render(<ContextWave bars={BARS} window={200000} budget={60000} layers={LAYERS} />);
    expect(seg(container, "documents").className).toContain("ui-wave-seg");
    expect(seg(container, "documents").querySelector("svg")?.getAttribute("class")).toContain("ui-wave-svg");
    expect(container.querySelector("rect.ui-wave-rect")).not.toBeNull();
  });

  it("draws no transition at all when the system asks for reduced motion", () => {
    mediaQuery(true);
    const { container } = render(<ContextWave bars={BARS} window={200000} budget={60000} layers={LAYERS} />);
    for (const l of ["instructions", "meetings", "documents"]) {
      expect(seg(container, l).className).not.toContain("ui-wave-seg");
      expect(seg(container, l).querySelector("svg")?.getAttribute("class")).not.toContain("ui-wave-svg");
    }
    expect(container.querySelector("rect.ui-wave-rect")).toBeNull();
    // the highlight still works, only the motion is gone
    fireEvent.mouseEnter(seg(container, "documents"));
    expect(seg(container, "documents")).toHaveAttribute("data-hot", "on");
  });

  it("keeps the legend entries free of transitions too", () => {
    mediaQuery(true);
    const { container } = render(<ContextWave bars={BARS} window={200000} budget={60000} layers={LAYERS} />);
    expect(legendButton(container, /^Documents/).className).not.toContain("transition");
    cleanup();
    mediaQuery(false);
    const again = render(<ContextWave bars={BARS} window={200000} budget={60000} layers={LAYERS} />);
    expect(legendButton(again.container, /^Documents/).className).toContain("transition");
  });
});

describe("the legend, restyled", () => {
  it("has small uppercase muted group labels and chips for the entries", () => {
    const { container } = render(<ContextWave bars={BARS} window={200000} budget={60000} layers={LAYERS} />);
    const label = container.querySelector<HTMLElement>('[data-legend-group="sent"]')!;
    expect(label).toHaveTextContent("Always sent");
    expect(label.className).toContain("uppercase");
    expect(label.className).toContain("text-muted-foreground");
    const chip = legendButton(container, /^Documents/);
    expect(chip.className).toContain("rounded-md");
    expect(chip.className).toContain("border");
    expect(screen.getByRole("list", { name: "Searched when you ask" }).className).toContain("flex-wrap");
  });
});
