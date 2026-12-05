import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefSource } from "../lib/types";

// The meeting window raises the request; the launcher window handles it. Both ends are run here,
// joined by the payload that `emit` carried.
const wire = vi.hoisted(() => ({ sent: [] as unknown[], shown: 0 }));
vi.mock("@tauri-apps/api/event", () => ({
  emit: async (_name: string, payload: unknown) => void wire.sent.push(payload),
  listen: async () => () => {},
}));
vi.mock("../lib/windows", () => ({
  showLauncherWindow: async () => void (wire.shown += 1),
}));
vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

import { openBriefSource } from "./openSource";
import { handleOpenRequest, type OpenRequest } from "../workspace/openRequest";
import { useMeetingStore } from "../stores/meetingStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { detailOf, item, mockBackend, seedWorkspaces, ws } from "../workspace/testUtils";

const GEN = ws();

beforeEach(() => {
  wire.sent.length = 0;
  wire.shown = 0;
  seedWorkspaces([GEN], "general");
  useWorkspaceStore.setState({ focus: null, librarySheetOpen: false });
  useMeetingStore.setState({ selectedMeetingId: null, selectedMeetingMoment: null });
  mockBackend({ get_workspace: detailOf(GEN, [item({ ref_id: "d1" }), item({ kind: "folder", ref_id: "f1", name: "Notes" })]) });
});

/** A source as `sheet_to_contract` builds it from a passage id `kind:ref_id#n` (the folder file is its `sub_ref`). */
const src = (over: Partial<BriefSource>): BriefSource => ({ kind: "transcript", ref_id: "m-old", sub_ref: null, title: "T", start_ms: null, ...over });

async function raise(s: BriefSource): Promise<OpenRequest> {
  await openBriefSource(s);
  expect(wire.sent).toHaveLength(1);
  return wire.sent[0] as OpenRequest;
}

describe("a brief source reaches the launcher and shows its target", () => {
  it("a past meeting opens at the cited moment", async () => {
    await handleOpenRequest(await raise(src({ start_ms: 5000 })));
    expect(useMeetingStore.getState().selectedMeetingId).toBe("m-old");
    expect(useMeetingStore.getState().selectedMeetingMoment?.ms).toBe(5000);
  });

  it("a document opens in the Library, on its row", async () => {
    await handleOpenRequest(await raise(src({ kind: "document", ref_id: "d1" })));
    expect(useWorkspaceStore.getState().librarySheetOpen).toBe(true);
    expect(useWorkspaceStore.getState().focus).toMatchObject({ kind: "document", refId: "d1" });
  });

  it("a file of a folder opens that file, not only the folder", async () => {
    // The contract carries the file the passage was cut from (`sub_ref`).
    const raised = await raise(src({ kind: "folder", ref_id: "f1", sub_ref: "clients/acme.md" }));
    await handleOpenRequest(raised);
    expect(useWorkspaceStore.getState().focus).toMatchObject({ kind: "folder", refId: "f1", subRef: "clients/acme.md" });
  });

  it("a talking point opens its editor", async () => {
    await handleOpenRequest(await raise(src({ kind: "talking_point", ref_id: "tp1" })));
    expect(useWorkspaceStore.getState().focus).toMatchObject({ kind: "talking_point", refId: "tp1" });
  });
});
