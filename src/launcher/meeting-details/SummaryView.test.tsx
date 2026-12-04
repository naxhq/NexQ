import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SummaryView } from "./SummaryView";
import type { SummaryGenerationState } from "../../hooks/useSummaryGeneration";
import type { Meeting } from "../../lib/types";
import { useSummaryStatusStore } from "../../stores/summaryStatusStore";
import { expectHelpOnEveryControl } from "../../test/helpCoverage";

afterEach(() => {
  cleanup();
  useSummaryStatusStore.setState({ writing: {}, failed: {} });
});

const meeting = (over: Partial<Meeting> = {}): Meeting =>
  ({
    id: "m1",
    title: "Weekly sync",
    start_time: "2026-11-30T14:05:00Z",
    end_time: "2026-11-30T14:35:00Z",
    duration_seconds: 1800,
    transcript: [{ id: "s1", text: "We ship in March", speaker: "User", timestamp_ms: 0, is_final: true, confidence: 1 }],
    ai_interactions: [],
    summary: null,
    config_snapshot: null,
    ...over,
  }) as Meeting;

const idle = (over: Partial<SummaryGenerationState> = {}): SummaryGenerationState => ({
  isGenerating: false,
  streamedContent: "",
  error: null,
  generate: vi.fn(async () => {}),
  cancel: vi.fn(),
  ...over,
});

describe("the Summary tab: one summary, written by NexQ or by hand", () => {
  it("offers Summarize, with help, for a meeting without a summary", async () => {
    const generation = idle();
    const { container } = render(<SummaryView meeting={meeting()} generation={generation} onExport={() => {}} />);
    const button = screen.getByRole("button", { name: "Summarize" });
    await userEvent.click(button);
    expect(generation.generate).toHaveBeenCalledTimes(1);
    expectHelpOnEveryControl(container);
  });

  it("shows the normal error state with Try again when the automatic summary failed", async () => {
    const generation = idle({ error: "The summary couldn't be written: no key" });
    const { container } = render(<SummaryView meeting={meeting()} generation={generation} onExport={() => {}} />);
    expect(screen.getByText("The summary couldn't be written: no key")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(generation.generate).toHaveBeenCalledTimes(1);
    expectHelpOnEveryControl(container);
  });

  it("shows the summary itself, with no word about a recap", () => {
    const { container } = render(<SummaryView meeting={meeting({ summary: "Overview: the launch moved to March" })} generation={idle()} onExport={() => {}} />);
    expect(screen.getByText(/the launch moved to March/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/recap/i);
  });
});

describe("the status of a summary written without a view", () => {
  it("a failure is kept for that meeting only, and starting again clears it", () => {
    const s = useSummaryStatusStore.getState();
    s.fail("m1", "no key");
    expect(useSummaryStatusStore.getState().failed).toEqual({ m1: "no key" });
    s.begin("m1");
    expect(useSummaryStatusStore.getState().failed).toEqual({});
    expect(useSummaryStatusStore.getState().writing).toEqual({ m1: true });
    s.finish("m1");
    expect(useSummaryStatusStore.getState().writing).toEqual({});
  });
});
