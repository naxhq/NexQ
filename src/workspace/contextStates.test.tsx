import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

import { ContextMeter } from "./ContextMeter";
import { ContextPanel } from "./chat/ContextPanel";
import { libraryContext, mergeLayers } from "./contextEstimate";
import { resetContextBudgetForTests, useContextReport } from "./useContextReport";
import { resetWorkspaceChatForTests, writeWaveOpen } from "../stores/workspaceChatStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { useMemoryStore } from "../memory/memoryStore";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import type { ContextReport, WorkspaceItem } from "../lib/types";
import { detailOf, item, mockBackend, seedWorkspaces, ws } from "./testUtils";

const ACME = ws({ id: "acme", name: "Acme", is_default: false, meeting_count: 3 });
const EMPTY = ws({ id: "acme", name: "Acme", is_default: false, meeting_count: 0 });

const NOTE = item({ workspace_id: "acme", ref_id: "n1", name: "Pricing notes", detail: "note", tokens: 640 });
const FOLDERS: WorkspaceItem[] = [
  item({ workspace_id: "acme", kind: "folder", ref_id: "f1", name: "C:/Work/Contracts", tokens: 1_200_000 }),
  item({ workspace_id: "acme", kind: "folder", ref_id: "f2", name: "C:/Work/Research", tokens: 48_000 }),
  item({ workspace_id: "acme", kind: "server", ref_id: "s1", name: "Issue tracker", tokens: null }),
];

const chat = { id: "c1", workspace_id: "acme", title: "t", provider: null, model: null, effort: null, depth: "balanced", include_meetings: true, condensed_upto: null, created_at: 1, updated_at: 1 };
const AFTER_CHAT: ContextReport = {
  strategy: "ladder",
  depth: "balanced",
  budget: 60_000,
  window: 200_000,
  used: 3_050,
  omitted: 0,
  notices: [],
  estimate: false,
  bars: [
    { id: "instructions:workspace", layer: "instructions", title: "Instructions", tokens: 90, relevance: 1, pinned: true, included: true },
    { id: "document:n1", layer: "documents", title: "Pricing notes", tokens: 640, relevance: 0.6, pinned: false, included: true },
    { id: "meeting:m1", layer: "meetings", title: "Kickoff", tokens: 1_100, relevance: 0.7, pinned: false, included: true },
    { id: "conversation:chat", layer: "conversation", title: "Conversation", tokens: 360, relevance: 1, pinned: false, included: true },
  ],
  layers: [
    { layer: "meetings", available: 9_400, sources: 3, searched: true },
    { layer: "documents", available: 640, sources: 1, searched: false },
    { layer: "folders", available: 1_248_000, sources: 638, searched: true },
  ],
  depth_budgets: { lean: 16_000, balanced: 60_000, deep: 120_000 },
};

type State = "empty" | "folders" | "note" | "noteAndFolders" | "afterChat";
const STATES: Record<State, { summary: ReturnType<typeof ws>; items: WorkspaceItem[]; instructions: string }> = {
  empty: { summary: EMPTY, items: [], instructions: "" },
  folders: { summary: EMPTY, items: FOLDERS, instructions: "" },
  note: { summary: EMPTY, items: [NOTE], instructions: "" },
  noteAndFolders: { summary: ACME, items: [NOTE, ...FOLDERS], instructions: "x".repeat(400) },
  afterChat: { summary: ACME, items: [NOTE, ...FOLDERS], instructions: "x".repeat(400) },
};

function setup(state: State) {
  const s = STATES[state];
  seedWorkspaces([s.summary], "acme");
  useWorkspaceStore.setState({ details: { acme: detailOf(s.summary, s.items, s.instructions) } });
  mockBackend({
    list_workspace_chats: state === "afterChat" ? [chat] : [],
    preview_chat_context: AFTER_CHAT,
    get_context_budget: { depth: "balanced", budget: 24_000, window: 128_000 },
    list_memory: [],
    list_talking_points: [],
  });
}

const legend = (c: HTMLElement) => within(c.querySelector<HTMLElement>("[data-wave-legend]")!);
/** "Instructions and memory none" -> ["Instructions and memory", "none"] by the layer names the legend always has. */
const NAMES = ["Instructions and memory", "Meeting summaries", "Documents", "Conversation", "Meeting transcripts", "Folders", "Tools"];
function row(c: HTMLElement, name: string): string {
  const b = legend(c).getByRole("button", { name: new RegExp(`^${name}`) });
  return (b.textContent ?? "").replace(name, "").trim();
}
const hints = (c: HTMLElement) => [...c.querySelectorAll("[data-wave-hint]")].map((e) => e.getAttribute("data-wave-hint"));

beforeEach(() => {
  localStorage.clear();
  resetWorkspaceChatForTests();
  resetContextBudgetForTests();
  useMemoryStore.setState({ byWorkspace: {}, loadError: {}, suggest: {} });
});
afterEach(() => cleanup());

describe("the context graphic in the Library panel, in every state", () => {
  it("is drawn when there is nothing at all: 0 used, every layer listed as none, no boxes for what is searched", async () => {
    setup("empty");
    const { container } = render(<ContextMeter workspaceId="acme" />);
    expect(await screen.findByText(/About 0 of 24k tokens [(]estimate[)]/)).toBeInTheDocument();
    for (const n of NAMES) expect(row(container, n)).toBe("none");
    expect(hints(container)).toEqual([]);
    expect(screen.getByText("Nothing in the context yet")).toBeInTheDocument();
    expect(screen.queryByText(/No files or instructions yet/)).toBeNull();
  });

  it("with only folders and a tool: nothing is sent, and both are shown as searched when you ask", async () => {
    setup("folders");
    const { container } = render(<ContextMeter workspaceId="acme" />);
    expect(await screen.findByText(/About 0 of 24k tokens [(]estimate[)]/)).toBeInTheDocument();
    expect(row(container, "Folders")).toBe("1.2M indexed");
    expect(row(container, "Tools")).toBe("1 tool");
    expect(row(container, "Instructions and memory")).toBe("none");
    expect(row(container, "Documents")).toBe("none");
    expect(row(container, "Conversation")).toBe("none");
    expect(row(container, "Meeting summaries")).toBe("none"); // the workspace has no meetings
    expect(row(container, "Meeting transcripts")).toBe("none");
    expect(hints(container)).toEqual(["folders", "tools"]);
  });

  it("with only a pasted note: it is sent, and the searched layers are listed as none", async () => {
    setup("note");
    const { container } = render(<ContextMeter workspaceId="acme" />);
    expect(await screen.findByText(/About 664 of 24k tokens [(]estimate[)]/)).toBeInTheDocument();
    expect(row(container, "Documents")).toBe("664");
    expect(row(container, "Folders")).toBe("none");
    expect(hints(container)).toEqual([]);
  });

  it("with a note and folders: the note is solid, the folders, tools and meetings are dotted", async () => {
    setup("noteAndFolders");
    const { container } = render(<ContextMeter workspaceId="acme" />);
    expect(await screen.findByText(/About 764 of 24k tokens [(]estimate[)]/)).toBeInTheDocument(); // 100 for the instructions, 640 and a 24 token wrapper for the note
    expect(row(container, "Instructions and memory")).toBe("100");
    expect(row(container, "Documents")).toBe("664");
    expect(row(container, "Meeting summaries")).toBe("3 meetings"); // while the real sizes load: how many meetings, never "up to"
    expect(row(container, "Meeting transcripts")).toBe("3 meetings");
    expect(row(container, "Folders")).toBe("1.2M indexed");
    expect(row(container, "Tools")).toBe("1 tool");
    expect(row(container, "Conversation")).toBe("none");
    expect(hints(container)).toEqual(["meetings", "folders", "tools"]);
  });

  it("after a chat: the chat's own numbers, the same layers and the same dotted boxes, with the tool still listed", async () => {
    setup("afterChat");
    const { container } = render(<ContextMeter workspaceId="acme" />);
    expect(await screen.findByText(/Using 3.1k of 60k tokens/)).toBeInTheDocument();
    expect(row(container, "Instructions and memory")).toBe("90");
    expect(row(container, "Documents")).toBe("640");
    expect(row(container, "Meeting summaries")).toBe("1 · 1.1k");
    expect(row(container, "Meeting transcripts")).toBe("9.4k indexed");
    expect(row(container, "Folders")).toBe("1.2M indexed");
    expect(row(container, "Conversation")).toBe("360");
    expect(row(container, "Tools")).toBe("1 tool");
    expect(hints(container)).toEqual(["meetings", "folders", "tools"]);
  });

  it("has the same legend (the same two groups, the same six layers) in every state", async () => {
    for (const state of ["empty", "folders", "note", "noteAndFolders", "afterChat"] as const) {
      setup(state);
      const { container, unmount } = render(<ContextMeter workspaceId="acme" />);
      await waitFor(() => expect(container.querySelector("[data-wave-legend]")).not.toBeNull());
      const l = legend(container);
      expect(l.getAllByRole("list").map((u) => u.getAttribute("aria-label"))).toEqual(["Always sent", "Searched when you ask"]);
      // the two meeting entries are in different groups: the summaries are always sent, the transcripts are searched
      expect(l.getAllByRole("list").flatMap((u) => within(u).getAllByRole("button")).map((b) => NAMES.find((n) => (b.textContent ?? "").startsWith(n))).filter(Boolean)).toEqual(NAMES);
      expect(within(l.getByRole("list", { name: "Always sent" })).getByRole("button", { name: /^Meeting summaries/ })).toBeInTheDocument();
      expect(within(l.getByRole("list", { name: "Searched when you ask" })).getByRole("button", { name: /^Meeting transcripts/ })).toBeInTheDocument();
      unmount();
    }
  });

  it("has hover help on every control of the legend, and the groups say which is always sent and which is searched", async () => {
    setup("noteAndFolders");
    const { container } = render(<ContextMeter workspaceId="acme" />);
    await screen.findByText(/About 764 of 24k tokens [(]estimate[)]/);
    expectHelpOnEveryControl(container, { ignore: '[role="group"] *' });
    // one hover per label, no extra (i) beside any legend entry or group name
    expect(container.querySelector('[data-legend-group="sent"]')).toHaveAttribute("data-has-tooltip");
    expect(container.querySelector('[data-legend-group="searched"]')).toHaveAttribute("data-has-tooltip");
    expect(container.querySelector("[data-wave-legend] [data-helptip]")).toBeNull();
    expect(screen.getByRole("button", { name: /^Meeting summaries/ }).closest("[data-has-tooltip]")).not.toBeNull();
    expect(screen.getByRole("button", { name: /^Meeting transcripts/ }).closest("[data-has-tooltip]")).not.toBeNull();
  });
});

describe("the context graphic over the question box, in every state", () => {
  function Panel() {
    const report = useContextReport("acme", null, true);
    return <ContextPanel report={report} subject="estimate" estimating={false} failed={false} workspaceId="acme" chatId={null} excluded={[]} itemPrefs={[]} openers={{}} />;
  }

  it("is there before the first question, even with nothing in the library", async () => {
    setup("empty");
    writeWaveOpen(true);
    const { container } = render(<Panel />);
    expect(await screen.findByText("What the next answer will see")).toBeInTheDocument();
    expect(screen.getByLabelText(/next answer will see: About 0 of 24k/)).toBeInTheDocument();
    for (const n of NAMES) expect(row(container, n)).toBe("none");
    expect(screen.queryByText(/Start typing to see what would be sent/)).toBeNull();
  });

  it("shows the notes and the dotted folders before any chat, as the Library panel does", async () => {
    setup("noteAndFolders");
    writeWaveOpen(true);
    const { container } = render(<Panel />);
    expect(await screen.findByLabelText(/next answer will see: About 764 of 24k/)).toBeInTheDocument();
    expect(row(container, "Documents")).toBe("664");
    expect(hints(container)).toEqual(["meetings", "folders", "tools"]);
  });

  it("is a one-line strip with the same boxes when it is closed", async () => {
    setup("noteAndFolders");
    writeWaveOpen(false);
    const { container } = render(<Panel />);
    expect(await screen.findByLabelText(/next answer will see: About 764 of 24k/)).toBeInTheDocument();
    expect(hints(container)).toEqual(["meetings", "folders", "tools"]);
    expect(container.querySelector("[data-wave-legend]")).not.toBeNull(); // present, hidden by the strip's CSS
  });
});

describe("the estimate before a chat", () => {
  it("sends small notes and files whole, smallest first, up to a fifth of the budget; the rest is searched", () => {
    const small = item({ ref_id: "a", name: "a.txt", tokens: 1_000 });
    const big = item({ ref_id: "b", name: "b.pdf", tokens: 30_000 });
    const { bars, layers } = libraryContext({ instructions: "", items: [big, small] }, 24_000);
    expect(bars.map((b) => b.id)).toEqual(["document:a"]);
    expect(layers).toEqual([{ layer: "documents", available: 31_000, sources: 2, searched: true }]);
    // a pinned one is always sent
    const pinned = libraryContext({ instructions: "", items: [{ ...big, pinned: true }] }, 24_000);
    expect(pinned.bars.map((b) => [b.id, b.pinned])).toEqual([["document:b", true]]);
  });

  it("counts saved memory and notes marked as AI context, and leaves out suggestions, files that are off and chats that leave meetings out", () => {
    const memory = [
      { id: "m1", title: "Budget", text: "x".repeat(80), status: "saved" },
      { id: "m2", title: "Maybe", text: "y", status: "suggested" },
    ] as never;
    const points = [
      { id: "p1", title: "Intro", plain_text: "z".repeat(40), in_context: true },
      { id: "p2", title: "Private", plain_text: "z".repeat(40), in_context: false },
    ] as never;
    const { bars, layers } = libraryContext({ instructions: "", items: [item({ status: "off", tokens: 100 })], memory, points, meetings: 4, meetingsOn: false });
    expect(bars.map((b) => b.id)).toEqual(["memory:m1", "talking_point:p1"]);
    expect(layers.map((l) => l.layer)).toEqual(["documents"]); // no meetings layer: this chat leaves them out
  });

  it("keeps the report's own sizes and adds what it lacks (the tools, and a pool it has not measured)", () => {
    const lib = libraryContext({ instructions: "", items: FOLDERS, meetings: 3 });
    expect(mergeLayers(AFTER_CHAT.layers, lib.layers).map((l) => [l.layer, l.available])).toEqual([
      ["meetings", 9_400],
      ["documents", 640],
      ["folders", 1_248_000],
      ["tools", 0],
    ]);
    expect(mergeLayers(undefined, lib.layers)).toEqual(lib.layers); // a report saved by an older version
    expect(mergeLayers([{ layer: "documents", available: 5, sources: 1, searched: false }], lib.layers).map((l) => l.layer)).toEqual(["documents", "meetings", "folders", "tools"]);
  });
});
