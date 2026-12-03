import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import type { WorkspaceChat } from "../../lib/types";
import { expectHelpOnEveryControl } from "../../test/helpCoverage";

const ipc = vi.hoisted(() => ({
  listWorkspaceMeetings: vi.fn(),
  setChatMeetingIncluded: vi.fn(),
  listChatMeetingPrefs: vi.fn(),
}));
vi.mock("../../lib/ipc", async (orig) => ({ ...(await orig<typeof import("../../lib/ipc")>()), ...ipc }));

import { ScopeControl } from "./ScopeControl";
import { resetWorkspaceChatForTests } from "../../stores/workspaceChatStore";

const chat: WorkspaceChat = {
  id: "c1",
  workspace_id: "w1",
  title: "Pricing talk",
  provider: null,
  model: null,
  effort: null,
  depth: "balanced",
  include_meetings: true,
  condensed_upto: null,
  created_at: 1,
  updated_at: 1,
};
const meeting = (id: string, title: string) => ({ id, title, start_time: "2026-11-01T10:00:00Z", end_time: null, duration_seconds: 9, segment_count: 4, has_summary: false });

beforeEach(() => {
  vi.clearAllMocks();
  resetWorkspaceChatForTests();
  ipc.listWorkspaceMeetings.mockResolvedValue({ meetings: [meeting("m1", "Weekly sync"), meeting("m2", "Pricing review")], total: 80 });
});
afterEach(cleanup);

describe("Scope control help", () => {
  it("has hover help on the button and on every control of the meetings popover", async () => {
    render(<ScopeControl workspaceId="w1" chat={chat} excluded={["m2"]} ensureChat={async () => "c1"} />);
    expectHelpOnEveryControl(document.body);

    await userEvent.setup().click(screen.getByRole("button", { name: "Meetings, 1 left out" }));
    await screen.findByText("Weekly sync");
    // The popover is portalled, so look at the whole page.
    expectHelpOnEveryControl(document.body);
  });
});
