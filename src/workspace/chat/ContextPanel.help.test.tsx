import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContextReport, ItemPref } from "../../lib/types";
import { expectHelpOnEveryControl } from "../../test/helpCoverage";

vi.mock("../../lib/ipc", async (orig) => ({
  ...(await orig<typeof import("../../lib/ipc")>()),
  setChatItemPref: vi.fn().mockResolvedValue(undefined),
  setChatMeetingIncluded: vi.fn().mockResolvedValue(undefined),
  listChatItemPrefs: vi.fn().mockResolvedValue([]),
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
    await userEvent.setup().click(screen.getByRole("button", { name: /^Meetings: Weekly sync/ }));
    expect(screen.getByRole("region", { name: "Meetings items" })).toBeInTheDocument();

    expectHelpOnEveryControl(container, {
      ignore: WAVE,
      allow: [/^Close$/], // closes the item list; the word says it all
    });
  });
});
