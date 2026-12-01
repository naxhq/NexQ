import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import type { RetentionTotals } from "../lib/types";

const run = vi.hoisted(() => ({ fire: undefined as undefined | ((t: RetentionTotals) => void) }));
vi.mock("../lib/events", () => ({
  onRetentionRunComplete: (fn: (t: RetentionTotals) => void) => {
    run.fire = fn;
    return Promise.resolve(() => {});
  },
}));
const loadRecentMeetings = vi.hoisted(() => vi.fn(async () => {}));
const refresh = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../stores/meetingStore", () => ({ useMeetingStore: { getState: () => ({ loadRecentMeetings }) } }));
vi.mock("../stores/workspaceStore", () => ({ useWorkspaceStore: { getState: () => ({ refresh }) } }));

import { RetentionNotice } from "./RetentionNotice";
import { useToastStore } from "../stores/toastStore";

beforeEach(() => {
  run.fire = undefined;
  loadRecentMeetings.mockClear();
  refresh.mockClear();
  useToastStore.setState({ toasts: [] });
});

describe("RetentionNotice", () => {
  it("says what was removed and reads the meeting lists and workspace homes again", async () => {
    render(<RetentionNotice />);
    await vi.waitFor(() => expect(run.fire).toBeDefined());
    run.fire!({
      audio_meetings: 2, audio_files: 2, audio_bytes: 10, transcript_meetings: 0, transcript_segments: 0,
      transcript_bytes: 0, deleted_meetings: 0, deleted_bytes: 0, failed: 0, meeting_ids: ["a", "b"],
    });
    expect(useToastStore.getState().toasts).toHaveLength(1);
    expect(loadRecentMeetings).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
