import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContextReport, ItemPref } from "../../lib/types";
import { expectHelpOnEveryControl } from "../../test/helpCoverage";

vi.mock("../../lib/ipc", async (orig) => ({
  ...(await orig<typeof import("../../lib/ipc")>()),
  setChatItemPref: vi.fn().mockResolvedValue(undefined),
  setChatMeetingIncluded: vi.fn().mockResolvedValue(undefined),
  listChatItemPrefs: vi.fn().mockResolvedValue([]),
  // the 10 newest meetings send their summary (or an extract) every time: m1 is the newest and has a summary, "old" the eleventh has none
  listWorkspaceMeetings: vi.fn().mockResolvedValue({
    meetings: [
      { id: "m1", title: "Weekly sync", start_time: "2026-03-01T10:00:00Z", has_summary: true },
      ...Array.from({ length: 9 }, (_, i) => ({ id: `n${i}`, title: `Sync ${i}`, start_time: `2026-02-0${i + 1}T10:00:00Z` })),
      { id: "old", title: "Old sync", start_time: "2025-01-01T10:00:00Z" },
    ],
    total: 11,
  }),
}));

import { ContextPanel } from "./ContextPanel";
import { resetWorkspaceChatForTests } from "../../stores/workspaceChatStore";

const report: ContextReport = {
  strategy: "ladder",
  depth: "balanced",
  budget: 24000,
  window: 200000,
  used: 1234,
  omitted: 2,
  notices: [],
  estimate: true,
  bars: [
    { id: "meeting:m1", kind: "meeting", ref_id: "m1", layer: "meetings", title: "Weekly sync", tokens: 800, relevance: 0.9, pinned: false, included: true },
    { id: "meeting:old", kind: "meeting", ref_id: "old", layer: "meetings", title: "Old sync", tokens: 200, relevance: 0.8, pinned: false, included: true },
    { id: "document:d1", kind: "document", ref_id: "d1", layer: "documents", title: "Pricing sheet", tokens: 300, relevance: 0.5, pinned: false, included: true },
  ],
};

const prefs: ItemPref[] = [
  { kind: "document", ref_id: "d2", pref: "pin", title: "Roadmap" },
  { kind: "document", ref_id: "d3", pref: "exclude", title: "Old draft" },
] as ItemPref[];

// The wave itself lives in src/voiceprint (its bars and legend carry their own hover read-out
// and are covered by that module); this file checks the controls the panel adds around it.
const WAVE = '[aria-label="What the answer saw"] *';

beforeEach(() => {
  localStorage.clear();
  resetWorkspaceChatForTests();
});
afterEach(cleanup);

describe("Context panel help", () => {
  it("has hover help on every control, in the strip, the expanded view and the item list", async () => {
    const { container } = render(
      <ContextPanel report={report} subject="estimate" estimating={false} failed={false} workspaceId="w1" chatId="c1" excluded={[]} itemPrefs={prefs} openers={{}} />,
    );
    expectHelpOnEveryControl(container, { ignore: WAVE });

    await userEvent.setup().click(screen.getByRole("button", { name: /What the next answer will see/ }));
    // Open a layer: one row per item, each with Open, Pin and Leave out.
    await userEvent.setup().click(screen.getByRole("button", { name: /^2 meeting summaries/ }));
    const recaps = screen.getByRole("region", { name: "Meeting summaries sent with this question" });
    // each row says why it is sent (one of the 10 newest meetings, or the question matched it) and what is sent (its summary, or an extract when it has none); and can be pinned or left out
    expect(await within(recaps).findByText("matches your question")).toBeInTheDocument();
    expect(within(recaps).getByText("newest")).toBeInTheDocument();
    const summary = within(recaps).getByText("summary");
    expect(within(recaps).getByText("extract")).toBeInTheDocument();
    const hoverer = userEvent.setup();
    await hoverer.hover(summary);
    expect(await screen.findByText("This meeting has a summary, so its summary is sent.")).toBeInTheDocument();
    await hoverer.unhover(summary);
    await waitFor(() => expect(screen.queryByText("This meeting has a summary, so its summary is sent.")).toBeNull());
    expect(within(recaps).getAllByRole("button", { name: "Pin" })).toHaveLength(2);
    expect(within(recaps).getAllByRole("button", { name: "Leave out of this chat" })).toHaveLength(2);
    await userEvent.setup().click(within(recaps).getByRole("button", { name: "About Meeting summaries sent with this question" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/10 newest meetings always send one/);

    expectHelpOnEveryControl(container, {
      ignore: WAVE,
      allow: [/^Close$/], // closes the item list; the word says it all
    });
  });
});
