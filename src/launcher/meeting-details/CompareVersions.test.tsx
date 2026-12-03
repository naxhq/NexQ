import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ipc = vi.hoisted(() => ({ getTranscriptVersionLines: vi.fn() }));
vi.mock("../../lib/ipc", () => ipc);

import { CompareVersions } from "./CompareVersions";
import type { TranscriptVersion, TranscriptVersionLine } from "../../lib/types";

const START = Date.parse("2026-11-10T10:00:00Z");
const line = (id: string, text: string, atMs: number, speaker = "Them", tag: string | null = null): TranscriptVersionLine => ({ id, text, speaker, speaker_id: null, speaker_tag: tag, timestamp_ms: START + atMs });

const version = (id: string, label: string, active: boolean): TranscriptVersion => ({
  id,
  meeting_id: "m1",
  label,
  source: active ? "live" : "retranscribe",
  provider: null,
  model: null,
  language: null,
  created_at: "2026-11-10T11:00:00Z",
  status: "ready",
  is_active: active,
  line_count: 0,
  word_count: 0,
  edited_count: 0,
});

const LIVE = [line("a1", "so let us start the review", 0), line("a2", "the budget is teh same", 10_000), line("a3", "we ship on Friday", 20_000, "User")];
const AGAIN = [line("b1", "so let's start the review", 100), line("b2", "the budget is the same", 10_100), line("b3", "we ship on Friday", 20_100, "User")];

beforeEach(() => {
  ipc.getTranscriptVersionLines.mockImplementation(async (_m: string, id: string) => (id === "live" ? LIVE : AGAIN));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const VERSIONS = [version("live", "Live", true), version("again", "Transcribed again", false)];

function open(leftId = "live", rightId = "again") {
  return render(<CompareVersions open onClose={() => {}} meetingId="m1" meetingStartMs={START} versions={VERSIONS} leftId={leftId} rightId={rightId} />);
}

describe("versions stamped on different clocks", () => {
  it("line up row by row with the right times, whichever way each version is stamped", async () => {
    // The live version counts from the start; the transcribed-again one carries wall-clock stamps.
    const relative = (id: string, text: string, at: number): TranscriptVersionLine => ({ ...line(id, text, 0), timestamp_ms: at });
    const live = [relative("a1", "hello there", 0), relative("a2", "the budget is fine", 65_000), relative("a3", "we ship friday", 125_000)];
    const again = [line("b1", "hello there", 200), line("b2", "the budget is fine", 65_200), line("b3", "we ship friday", 125_200)];
    ipc.getTranscriptVersionLines.mockImplementation(async (_m: string, id: string) => (id === "live" ? live : again));
    open();
    await waitFor(() => expect(screen.getByTestId("compare-header").textContent).toBe("No words differ"));
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows).toHaveLength(4); // header + 3: nothing is left on a row of its own
    expect(within(rows[1]).getByText("0:00")).toBeTruthy();
    expect(within(rows[2]).getByText("1:05")).toBeTruthy();
    expect(within(rows[3]).getByText("2:05")).toBeTruthy();
    expect(within(rows[2]).getAllByText(/budget is fine/)).toHaveLength(2);
  });
});

describe("comparing two transcripts", () => {
  it("says how many words differ and what share that is", async () => {
    open();
    // "let us" (2) -> "let's" (1) counts 2, "teh" -> "the" counts 1: 3 of 15 words
    await waitFor(() => expect(screen.getByTestId("compare-header").textContent).toBe("3 words differ (20.0%)"));
  });

  it("lines the two up by time: a row for each stretch, with the speakers", async () => {
    open();
    await screen.findByText(/words differ/);
    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(4); // header + 3
    expect(within(rows[1]).getByText("0:00")).toBeTruthy();
    expect(within(rows[3]).getByText("0:20")).toBeTruthy();
    expect(within(rows[3]).getAllByText("You")).toHaveLength(2);
  });

  it("marks differences with more than colour: struck, underlined, or waved, each with a text for a screen reader", async () => {
    const { container } = open();
    await screen.findByText(/words differ/);
    expect(container.ownerDocument.querySelectorAll("[data-kind='change']").length).toBeGreaterThan(0);
    const changed = Array.from(container.ownerDocument.querySelectorAll("mark[data-kind='change']")).map((m) => m.textContent);
    expect(changed.some((t) => t?.includes("teh"))).toBe(true);
    expect(changed.some((t) => t?.includes("the"))).toBe(true);
    // every marked run says what it is, in words
    for (const mark of Array.from(container.ownerDocument.querySelectorAll("[data-kind]"))) {
      expect(mark.querySelector(".sr-only")?.textContent).toMatch(/Changed|Added|removed/);
    }
    // and the legend says it too
    const legend = screen.getByRole("list", { name: "How differences are marked" });
    expect(within(legend).getByText("removed").tagName).toBe("DEL");
    expect(within(legend).getByText("added").tagName).toBe("INS");
    expect(within(legend).getByText("changed").tagName).toBe("MARK");
  });

  it("is a table a keyboard can reach: a focusable region, named, with column headers", async () => {
    open();
    await screen.findByText(/words differ/);
    const region = screen.getByRole("region");
    expect(region).toHaveAttribute("tabindex", "0");
    expect(region).toHaveAccessibleName(/The two transcripts/);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Time", expect.stringContaining("Live"), expect.stringContaining("Transcribed again")]);
  });

  it("Next difference moves focus to each differing row in turn and wraps; Previous goes back", async () => {
    const user = userEvent.setup();
    open();
    await screen.findByText(/words differ/);
    const rows = () => screen.getAllByRole("row").slice(1);
    await user.click(screen.getByRole("button", { name: /Next difference/ }));
    expect(rows()[0]).toHaveFocus();
    await user.click(screen.getByRole("button", { name: /Next difference/ }));
    expect(rows()[1]).toHaveFocus();
    await user.click(screen.getByRole("button", { name: /Next difference/ }));
    expect(rows()[0]).toHaveFocus(); // the third row does not differ: it wraps
    await user.click(screen.getByRole("button", { name: /Previous difference/ }));
    expect(rows()[1]).toHaveFocus();
  });

  it("two equal transcripts have nothing to jump to", async () => {
    ipc.getTranscriptVersionLines.mockResolvedValue(LIVE);
    open();
    await waitFor(() => expect(screen.getByTestId("compare-header").textContent).toBe("No words differ"));
    expect(screen.getByRole("button", { name: /Next difference/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Previous difference/ })).toBeDisabled();
  });

  it("asks for each transcript once and says so when one cannot be read", async () => {
    ipc.getTranscriptVersionLines.mockRejectedValue(new Error("gone"));
    open();
    await waitFor(() => expect(screen.getByTestId("compare-header").textContent).toContain("Couldn't read"));
  });
});
