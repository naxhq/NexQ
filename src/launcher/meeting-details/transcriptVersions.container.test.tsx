import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));
vi.mock("./TranscriptView", () => ({
  TranscriptView: (p: { editing?: unknown }) => <div data-testid="tv" data-editable={String(!!p.editing)} />,
}));
const summary = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock("../../hooks/useSummaryGeneration", () => ({
  useSummaryGeneration: () => ({ isGenerating: false, generate: summary.generate, error: null, streamedText: "" }),
}));

import { MeetingDetails } from "./MeetingDetailsContainer";
import { useMeetingStore } from "../../stores/meetingStore";
import { mockBackend } from "../../workspace/testUtils";
import type { TranscriptEditStatus, TranscriptVersion } from "../../lib/types";

const START = Date.parse("2026-11-10T10:00:00Z");
const meeting = (summaryText: string | null) =>
  JSON.stringify({
    id: "m1",
    title: "Security review",
    start_time: new Date(START).toISOString(),
    end_time: new Date(START + 60_000).toISOString(),
    duration_seconds: 60,
    transcript: [{ id: "s0", text: "teh plan", speaker: "Them", timestamp_ms: START + 1_000, is_final: true, confidence: 1 }],
    ai_interactions: [],
    summary: summaryText,
    config_snapshot: null,
  });

const status = (over: Partial<TranscriptEditStatus> = {}): TranscriptEditStatus => ({ active_version_id: "live", edited_count: 1, hidden_count: 0, changed_at: "2026-11-10T12:00:00Z", summary_at: "2026-11-10T11:00:00Z", summary_stale: true, ...over });

const version = (id: string, active: boolean): TranscriptVersion => ({
  id,
  meeting_id: "m1",
  label: id === "live" ? "Live" : "Transcribed again",
  source: id === "live" ? "live" : "retranscribe",
  provider: null,
  model: null,
  language: null,
  created_at: "2026-11-10T11:00:00Z",
  status: "ready",
  is_active: active,
  line_count: 1,
  word_count: 2,
  edited_count: 0,
});

beforeEach(() => {
  useMeetingStore.setState({ selectedMeetingId: null, selectedMeetingMoment: null, recentMeetings: [], activeMeeting: null });
  summary.generate.mockClear();
});
afterEach(() => cleanup());

describe("a saved meeting whose transcript was edited", () => {
  it("shows the stale-summary banner only when there is a summary older than the last edit", async () => {
    mockBackend({ get_meeting: meeting("Old summary"), get_recording_info: null, get_transcript_edit_status: status(), list_transcript_versions: [version("live", true)] });
    render(<MeetingDetails meetingId="m1" onBack={() => {}} />);
    expect(await screen.findByText("Transcript edited since this summary")).toBeTruthy();
    expect(screen.getByTestId("tv")).toHaveAttribute("data-editable", "true");
  });

  it("shows no banner when the summary is current, or when there is no summary to be stale", async () => {
    mockBackend({ get_meeting: meeting("Old summary"), get_recording_info: null, get_transcript_edit_status: status({ summary_stale: false }), list_transcript_versions: [] });
    render(<MeetingDetails meetingId="m1" onBack={() => {}} />);
    await screen.findByTestId("tv");
    await waitFor(() => expect(screen.queryByTestId("stale-summary-banner")).toBeNull());
    cleanup();
    mockBackend({ get_meeting: meeting(null), get_recording_info: null, get_transcript_edit_status: status(), list_transcript_versions: [] });
    render(<MeetingDetails meetingId="m1" onBack={() => {}} />);
    await screen.findByTestId("tv");
    expect(screen.queryByTestId("stale-summary-banner")).toBeNull();
  });

  it("never writes the summary again by itself; Regenerate opens the Summary tab and does it", async () => {
    mockBackend({ get_meeting: meeting("Old summary"), get_recording_info: null, get_transcript_edit_status: status(), list_transcript_versions: [] });
    render(<MeetingDetails meetingId="m1" onBack={() => {}} />);
    await screen.findByText("Transcript edited since this summary");
    expect(summary.generate).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(summary.generate).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("tab", { name: /Summary/ })).toHaveAttribute("aria-selected", "true");
  });
});

describe("switching the transcript", () => {
  it("reads the meeting again and offers to regenerate the summary, which is written only on a yes", async () => {
    const backend = mockBackend({
      get_meeting: meeting("Old summary"),
      get_recording_info: null,
      get_transcript_edit_status: status({ summary_stale: false, edited_count: 0 }),
      list_transcript_versions: [version("again", false), version("live", true)],
      set_active_transcript_version: [version("again", true), version("live", false)],
    });
    render(<MeetingDetails meetingId="m1" onBack={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: /Versions/ }));
    const panel = await screen.findByRole("dialog", { name: "Transcript versions" });
    await userEvent.click(within(panel).getByRole("button", { name: "Use this transcript" }));
    await waitFor(() => expect(backend.called("set_active_transcript_version")).toHaveLength(1));
    expect(backend.called("set_active_transcript_version")[0].args).toMatchObject({ meetingId: "m1", versionId: "again" });

    const ask = await screen.findByRole("alertdialog", { name: "Regenerate the summary?" });
    expect(ask.textContent).toContain("Transcribed again");
    expect(summary.generate).not.toHaveBeenCalled();
    await userEvent.click(within(ask).getByRole("button", { name: "Not now" }));
    expect(summary.generate).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("regenerates when the user says yes", async () => {
    mockBackend({
      get_meeting: meeting("Old summary"),
      get_recording_info: null,
      get_transcript_edit_status: status({ summary_stale: false, edited_count: 0 }),
      list_transcript_versions: [version("again", false), version("live", true)],
      set_active_transcript_version: [version("again", true), version("live", false)],
    });
    render(<MeetingDetails meetingId="m1" onBack={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: /Versions/ }));
    const panel = await screen.findByRole("dialog", { name: "Transcript versions" });
    await userEvent.click(within(panel).getByRole("button", { name: "Use this transcript" }));
    const ask = await screen.findByRole("alertdialog", { name: "Regenerate the summary?" });
    await userEvent.click(within(ask).getByRole("button", { name: "Regenerate summary" }));
    expect(summary.generate).toHaveBeenCalledTimes(1);
  });

  it("does not offer a summary to a meeting that has none", async () => {
    mockBackend({
      get_meeting: meeting(null),
      get_recording_info: null,
      get_transcript_edit_status: status({ summary_stale: false, edited_count: 0 }),
      list_transcript_versions: [version("again", false), version("live", true)],
      set_active_transcript_version: [version("again", true), version("live", false)],
    });
    render(<MeetingDetails meetingId="m1" onBack={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: /Versions/ }));
    const panel = await screen.findByRole("dialog", { name: "Transcript versions" });
    await userEvent.click(within(panel).getByRole("button", { name: "Use this transcript" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Transcript versions" })).toBeNull());
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
