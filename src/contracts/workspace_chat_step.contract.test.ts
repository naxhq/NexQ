import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadFixture } from "./loadFixture";

const ipc = vi.hoisted(() => ({
  listWorkspaceChats: vi.fn(),
  createWorkspaceChat: vi.fn(),
  updateWorkspaceChat: vi.fn(),
  deleteWorkspaceChat: vi.fn(),
  listWorkspaceMessages: vi.fn(),
  askWorkspace: vi.fn(),
  cancelWorkspaceRequest: vi.fn(),
  answerWorkspaceApproval: vi.fn(),
  previewChatContext: vi.fn(),
  setChatMeetingIncluded: vi.fn(),
  listChatMeetingPrefs: vi.fn(),
  setChatItemPref: vi.fn(),
  listChatItemPrefs: vi.fn(),
  getChatCapabilities: vi.fn(),
}));
vi.mock("../lib/ipc", () => ipc);
vi.mock("../lib/events", () => {
  const none = async () => () => {};
  return {
    onWorkspaceChatStart: none,
    onWorkspaceChatToken: none,
    onWorkspaceChatActivity: none,
    onWorkspaceChatContext: none,
    onWorkspaceChatStep: none,
    onWorkspaceChatEnd: none,
    onWorkspaceChatError: none,
    onWorkspaceChatApproval: none,
    onWorkspaceChatApprovalClosed: none,
    onWorkspaceChatApprovalRefused: none,
  };
});

import { chatEventHandlers, resetWorkspaceChatForTests, useWorkspaceChatStore } from "../stores/workspaceChatStore";
import type { ChatStep, WorkspaceChat } from "../lib/types";

const S = () => useWorkspaceChatStore.getState();
const h = () => chatEventHandlers();
const chat = (id: string): WorkspaceChat => ({
  id, workspace_id: "w1", title: "T", provider: null, model: null, effort: null, depth: "balanced",
  include_meetings: true, condensed_upto: null, created_at: 1, updated_at: 1,
});

async function startAsk(requestId: string) {
  vi.spyOn(crypto, "randomUUID").mockReturnValue(requestId as `${string}-${string}-${string}-${string}-${string}`);
  ipc.askWorkspace.mockImplementationOnce(() => new Promise<void>(() => {}));
  void S().ask("c1", "What did we decide?");
  await Promise.resolve();
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetWorkspaceChatForTests();
  ipc.listWorkspaceMessages.mockResolvedValue([]);
  ipc.updateWorkspaceChat.mockImplementation(async (id: string, p: object) => ({ ...chat(id), ...p }));
  useWorkspaceChatStore.setState({ chats: { w1: [chat("c1")] }, activeChat: { w1: "c1" } });
});
afterEach(() => {
  vi.restoreAllMocks();
});

// `workspace_chat_step`: one thing the answer did while it worked, sent as it starts and as it ends.
describe("workspace_chat_step", () => {
  const fixture = loadFixture<{ chat_id: string; request_id: string; step: ChatStep }>("workspace_chat_step");

  it("adds the step to the answer it names", async () => {
    await startAsk(fixture.request_id);
    h().step(fixture as never);
    expect(S().sessions.c1.turn!.steps).toEqual([fixture.step]);
  });

  it("replaces a step with the same id when it ends, and keeps the order of the others", async () => {
    await startAsk(fixture.request_id);
    h().step({ ...fixture, step: { ...fixture.step, id: "t1", status: "running", tokens: 0 } } as never);
    h().step({ ...fixture, step: { ...fixture.step, id: "t2", status: "running", tokens: 0 } } as never);
    h().step({ ...fixture, step: { ...fixture.step, id: "t1", status: "done", tokens: 700 } } as never);
    const steps = S().sessions.c1.turn!.steps;
    expect(steps.map((s) => [s.id, s.status, s.tokens])).toEqual([
      ["t1", "done", 700],
      ["t2", "running", 0],
    ]);
  });

  it("is dropped for another answer", async () => {
    await startAsk("another-answer");
    h().step(fixture as never);
    expect(S().sessions.c1.turn!.steps).toEqual([]);
  });

  it("is also found in the report of the answer, so a step that was missed is not lost", async () => {
    await startAsk(fixture.request_id);
    h().context({
      chat_id: "c1",
      request_id: fixture.request_id,
      report: { strategy: "ladder", depth: "balanced", budget: 24000, window: 128000, used: 1, bars: [], omitted: 0, notices: [], estimate: false, steps: [fixture.step] },
    } as never);
    expect(S().sessions.c1.turn!.steps).toEqual([fixture.step]);
  });
});
