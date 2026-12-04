import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

import { ContextMeter } from "./ContextMeter";
import { ContextPanel } from "./chat/ContextPanel";
import { contextModeOf, resetContextBudgetForTests, useContextReport } from "./useContextReport";
import { resetWorkspaceChatForTests, writeWaveOpen } from "../stores/workspaceChatStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { useMemoryStore } from "../memory/memoryStore";
import { legendText } from "../voiceprint/contextLayout";
import type { ContextReport } from "../lib/types";
import { detailOf, item, mockBackend, seedWorkspaces, ws } from "./testUtils";

const ACME = ws({ id: "acme", name: "Acme", is_default: false, meeting_count: 7 });
const FOLDER = item({ workspace_id: "acme", kind: "folder", ref_id: "f1", name: "DePaul", tokens: 1_377_184 });

/** What the backend's preview says for a subscription agent: one list of the meetings, and folders the agent reads itself (the backend marks them searched: in every ladder mode, as here). */
const AGENT_PREVIEW: ContextReport = {
  strategy: "ladder",
  depth: "balanced",
  budget: 60_000,
  window: 200_000,
  used: 760,
  omitted: 0,
  notices: [],
  estimate: true,
  mode: "agent",
  bars: [
    { id: "instructions:workspace", layer: "instructions", title: "Instructions", tokens: 90, relevance: 1, pinned: true, included: true },
    { id: "meeting_list:list", kind: "meeting_list", ref_id: "list", layer: "meetings", title: "Meeting list, 7 meetings", tokens: 417, relevance: 1, pinned: false, included: true },
  ],
  layers: [
    { layer: "meetings", available: 412_617, sources: 7, searched: false },
    { layer: "folders", available: 1_377_184, sources: 679, searched: true },
  ],
};

beforeEach(() => {
  localStorage.clear();
  resetWorkspaceChatForTests();
  resetContextBudgetForTests();
  useMemoryStore.setState({ byWorkspace: {}, loadError: {}, suggest: {} });
  seedWorkspaces([ACME], "acme");
  useWorkspaceStore.setState({ details: { acme: detailOf(ACME, [FOLDER], "x".repeat(400)) } });
  mockBackend({
    list_workspace_chats: [],
    preview_workspace_context: AGENT_PREVIEW,
    get_context_budget: { depth: "balanced", budget: 60_000, window: 200_000 },
    list_memory: [],
    list_talking_points: [],
  });
});
afterEach(() => cleanup());

const legendOf = (c: HTMLElement) => within(c.querySelector<HTMLElement>("[data-wave-legend]")!);
const rowOf = (c: HTMLElement, name: RegExp) => legendOf(c).getByRole("button", { name }).textContent ?? "";

function Panel() {
  const report = useContextReport("acme", null, true);
  return <ContextPanel report={report} subject="estimate" estimating={false} failed={false} workspaceId="acme" chatId={null} excluded={[]} itemPrefs={[]} openers={{}} />;
}

describe("a subscription agent's folders and meetings, before any chat", () => {
  it("names the folders with their indexed size and who reads them, never 'none'", async () => {
    writeWaveOpen(true);
    const { container } = render(<Panel />);
    await waitFor(() => expect(rowOf(container, /^Meeting list/)).toContain("417"));
    expect(rowOf(container, /^Folders/)).toContain("1.4M indexed · read by the agent");
    expect(rowOf(container, /^Folders/)).not.toContain("none");
  });

  it("the folder box says the agent reads it, not that it is searched when you ask", async () => {
    writeWaveOpen(true);
    const { container } = render(<Panel />);
    await waitFor(() => expect(rowOf(container, /^Meeting list/)).toContain("417"));
    const box = await waitFor(() => {
      const el = container.querySelector<HTMLElement>('[data-wave-hint="folders"]');
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.mouseEnter(box);
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("read by the agent itself");
    expect(tip).not.toHaveTextContent("searched when you ask");
  });

  it("shows the same words in the Context panel and over the composer: the list, not summaries", async () => {
    writeWaveOpen(true);
    const panel = render(<Panel />);
    await waitFor(() => expect(rowOf(panel.container, /^Meeting list/)).toContain("417"));
    const panelRows = [rowOf(panel.container, /^Meeting list/), rowOf(panel.container, /^Folders/), rowOf(panel.container, /^Meeting transcripts/)];
    panel.unmount();

    const meter = render(<ContextMeter workspaceId="acme" />);
    await waitFor(() => expect(rowOf(meter.container, /^Meeting list/)).toContain("417"));
    expect(legendOf(meter.container).queryByRole("button", { name: /^Meeting summaries/ })).toBeNull();
    expect([rowOf(meter.container, /^Meeting list/), rowOf(meter.container, /^Folders/), rowOf(meter.container, /^Meeting transcripts/)]).toEqual(panelRows);
  });
});

describe("the legend of a folder pool", () => {
  const folders = { layer: "folders" as const, available: 1_400_000, sources: 5, searched: false };
  it("says how much is indexed whether it is searched or read by the agent itself", () => {
    expect(legendText("folders", 0, folders, "agent")).toBe("1.4M indexed · read by the agent");
    expect(legendText("folders", 0, folders, "rewrite")).toBe("1.4M indexed");
    expect(legendText("folders", 0, { ...folders, searched: true }, "tools")).toBe("1.4M indexed");
    expect(legendText("folders", 0, { ...folders, available: 0 }, "agent")).toBe("5 folders");
    expect(legendText("folders", 0, undefined, "agent")).toBe("none");
  });
  it("the mode of a report is its own, else the fallback", () => {
    expect(contextModeOf(AGENT_PREVIEW)).toBe("agent");
    expect(contextModeOf(null, "tools")).toBe("tools");
    expect(contextModeOf({ ...AGENT_PREVIEW, mode: undefined })).toBe("rewrite");
  });
});
