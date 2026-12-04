import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContextBar, ContextMode, ContextReport } from "../../lib/types";
import { expectHelpOnEveryControl } from "../../test/helpCoverage";

vi.mock("../../lib/ipc", async (orig) => ({
  ...(await orig<typeof import("../../lib/ipc")>()),
  setChatItemPref: vi.fn().mockResolvedValue(undefined),
  setChatMeetingIncluded: vi.fn().mockResolvedValue(undefined),
  listChatItemPrefs: vi.fn().mockResolvedValue([]),
  listWorkspaceMeetings: vi.fn().mockResolvedValue({ meetings: [], total: 0 }),
}));

import { ContextPanel } from "./ContextPanel";
import { resetWorkspaceChatForTests } from "../../stores/workspaceChatStore";

const LIST_BAR: ContextBar = { id: "meeting_list:list", kind: "meeting_list", ref_id: "list", layer: "meetings", title: "Meeting list, 12 meetings", tokens: 900, relevance: 1, pinned: false, included: true };
const CARD_BAR: ContextBar = { id: "meeting:m1", kind: "meeting", ref_id: "m1", layer: "meetings", title: "Weekly sync", tokens: 300, relevance: 0.9, pinned: false, included: true };

const reportOf = (mode: ContextMode | undefined, estimate = false): ContextReport => ({
  strategy: "ladder",
  depth: "balanced",
  budget: 24000,
  window: 200000,
  used: 2000,
  omitted: 0,
  notices: [],
  estimate,
  mode,
  bars: [mode === "agent" ? LIST_BAR : CARD_BAR, { id: "document:d1", kind: "document", ref_id: "d1", layer: "documents", title: "Pricing sheet", tokens: 300, relevance: 0.5, pinned: false, included: true }],
});

const panel = (report: ContextReport, fallback?: ContextMode) => (
  <ContextPanel report={report} subject="estimate" estimating={false} failed={false} workspaceId="w1" chatId="c1" excluded={[]} itemPrefs={[]} openers={{}} mode={fallback} />
);

beforeEach(() => {
  localStorage.clear();
  resetWorkspaceChatForTests();
});
afterEach(cleanup);

async function open() {
  await userEvent.setup().click(screen.getByRole("button", { name: /What the next answer will see/ }));
}

describe("the graphic says what is true of how the answer finds its material", () => {
  const texts: Array<[ContextMode, RegExp]> = [
    ["agent", /subscription agent starts from your instructions/],
    ["tools", /can ask for more while it answers/],
    ["rewrite", /related words the model suggests/],
    ["plain", /searched for the words of your question/],
  ];
  it.each(texts)("the %s mode has its own text under the graphic, whatever the model of the chat is", async (mode, text) => {
    // the report's own mode wins over what the model could do
    render(panel(reportOf(mode), mode === "agent" ? "rewrite" : "agent"));
    await open();
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("shows the agent's meeting list as one labelled item in the legend and the inspector, with no meeting actions", async () => {
    const { container } = render(panel(reportOf("agent")));
    await open();
    expectHelpOnEveryControl(container, { ignore: '[aria-label="What the answer saw"] *' });
    const legend = container.querySelector<HTMLElement>("[data-wave-legend]")!;
    expect(within(legend).getByRole("button", { name: /^Meeting list/ })).toHaveTextContent("900");
    expect(within(legend).queryByRole("button", { name: /^Meeting summaries/ })).toBeNull();
    await userEvent.setup().click(within(legend).getByRole("button", { name: /^Meeting list/ }));
    const region = screen.getByRole("region", { name: "Meeting list sent with this question" });
    expect(within(region).getByText("Meeting list, 12 meetings")).toBeInTheDocument();
    expect(within(region).queryByRole("button", { name: "Pin" })).toBeNull();
    expect(within(region).queryByRole("button", { name: "Leave out of this chat" })).toBeNull();
  });

  // each help is read from a fresh panel, by hovering the label (or the (i)) that carries it
  async function helpOf(report: ContextReport, name: string, expand: boolean): Promise<string> {
    const { container, unmount } = render(panel(report));
    if (expand) await open();
    const target = name.startsWith("About ")
      ? within(container).getAllByRole("button", { name })[0]
      : container.querySelector<HTMLElement>(`[data-legend-group="${name}"]`)!;
    await userEvent.setup().hover(target);
    // the bubble of this very label (the toggle the test clicked may still show its own)
    await waitFor(() => expect(target.getAttribute("aria-describedby")).toBeTruthy());
    const text = document.getElementById(target.getAttribute("aria-describedby")!)?.textContent ?? "";
    unmount();
    return text;
  }

  it("explains the legend of an agent and of a tool-calling model differently from passages found by search", async () => {
    expect(await helpOf(reportOf("agent"), "searched", true)).toMatch(/The agent finds these itself/);
    expect(await helpOf(reportOf("tools"), "searched", true)).toMatch(/The model can also ask for more while it answers/);
    expect(await helpOf(reportOf("rewrite"), "searched", true)).not.toMatch(/agent|ask for more/);
  });

  it("says its own thing about a preview the backend made, and about the library's estimate before it arrives", async () => {
    const preview = await helpOf(reportOf("tools", true), "About Estimate", false);
    expect(preview).toMatch(/A preview of what the next answer starts from/);
    expect(preview).not.toMatch(/leaves out the size of meeting summaries/);
    expect(await helpOf(reportOf(undefined, true), "About Estimate", false)).toMatch(/leaves out the size of meeting summaries/);
  });
});
