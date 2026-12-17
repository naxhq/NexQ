import { emit } from "@tauri-apps/api/event";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));
vi.mock("./TranscriptView", () => ({
  TranscriptView: (p: {
    segments: Array<{ id: string; text: string; edited_text?: string | null; speaker_id?: string; speaker_tag?: string }>;
    editing?: {
      onSave: (row: { originalIds: string[]; text: string; originalText: string }, text: string) => void;
      speakers?: { people: () => Array<{ key: string; name: string }> };
    };
  }) => (
    <div>
      {p.segments.map((s) => (
        <div key={s.id} data-testid={`line-${s.id}`}>{`${s.speaker_id}|${s.speaker_tag ?? ""}|${s.edited_text ?? s.text}`}</div>
      ))}
      <div data-testid="people">{p.editing?.speakers?.people().map((x) => `${x.key}=${x.name}`).join(",")}</div>
      <button onClick={() => p.editing?.onSave({ originalIds: ["a"], text: "text a", originalText: "text a" }, "my own words")}>edit a</button>
    </div>
  ),
}));
vi.mock("../../hooks/useSummaryGeneration", () => ({
  useSummaryGeneration: () => ({ isGenerating: false, generate: vi.fn(), error: null, streamedText: "" }),
}));

import { MeetingDetails } from "./MeetingDetailsContainer";
import { useMeetingStore } from "../../stores/meetingStore";
import { mockBackend } from "../../workspace/testUtils";

const START = Date.parse("2026-11-10T10:00:00Z");
const line = (id: string, tag: string, speakerId = "them") => ({
  id,
  text: `text ${id}`,
  speaker: "Them",
  speaker_id: speakerId,
  speaker_tag: tag,
  timestamp_ms: START + 1_000,
  is_final: true,
  confidence: 1,
});
const meeting = (lines: ReturnType<typeof line>[], speakers: unknown[] = []) =>
  JSON.stringify({
    id: "m1",
    title: "Review",
    start_time: new Date(START).toISOString(),
    end_time: new Date(START + 60_000).toISOString(),
    duration_seconds: 60,
    transcript: lines,
    ai_interactions: [],
    summary: null,
    config_snapshot: null,
    speakers,
  });

beforeEach(() => {
  useMeetingStore.setState({ selectedMeetingId: null, selectedMeetingMoment: null, recentMeetings: [], activeMeeting: null });
});
afterEach(() => cleanup());

describe("meeting_speakers_updated on an open meeting", () => {
  it("moves the lines to their new speakers and keeps the user's own edits", async () => {
    let saved = meeting([line("a", "S1"), line("b", "S1")]);
    // The edit is on screen at once and takes a moment to be saved: the file answers with the old text.
    const backend = mockBackend({
      get_meeting: () => saved,
      get_recording_info: null,
      get_transcript_edit_status: { active_version_id: "live", edited_count: 0, hidden_count: 0, changed_at: null, summary_at: null, summary_stale: false },
      list_transcript_versions: [],
      set_transcript_line_edits: () => new Promise(() => {}),
    });
    render(<MeetingDetails meetingId="m1" onBack={() => {}} />);
    expect((await screen.findByTestId("line-a")).textContent).toBe("them|S1|text a");

    await userEvent.click(screen.getByRole("button", { name: "edit a" }));
    await waitFor(() => expect(screen.getByTestId("line-a").textContent).toBe("them|S1|my own words"));

    saved = meeting([line("a", "S2"), line("b", "S1", "speaker_3")]);
    const reads = backend.called("get_meeting").length;
    await emit("meeting_speakers_updated", { meeting_id: "m1" });
    await waitFor(() => expect(backend.called("get_meeting").length).toBeGreaterThan(reads));
    await waitFor(() => expect(screen.getByTestId("line-b").textContent).toBe("speaker_3|S1|text b"));
    expect(screen.getByTestId("line-a").textContent).toBe("them|S2|my own words");
  });

  it("ignores another meeting", async () => {
    const backend = mockBackend({
      get_meeting: meeting([line("a", "S1")]),
      get_recording_info: null,
      get_transcript_edit_status: { active_version_id: "live", edited_count: 0, hidden_count: 0, changed_at: null, summary_at: null, summary_stale: false },
      list_transcript_versions: [],
    });
    render(<MeetingDetails meetingId="m1" onBack={() => {}} />);
    await screen.findByTestId("line-a");
    const reads = backend.called("get_meeting").length;
    await emit("meeting_speakers_updated", { meeting_id: "other" });
    await new Promise((r) => setTimeout(r, 30));
    expect(backend.called("get_meeting").length).toBe(reads);
  });
});

describe("who a line can be given to", () => {
  it("offers the people under the names saved with the meeting", async () => {
    mockBackend({
      get_meeting: meeting([line("a", "S8"), line("b", "S9")], [{ id: "them:S8", display_name: "Erin", source: "diarization", color: "#e0a030" }]),
      get_recording_info: null,
      get_transcript_edit_status: { active_version_id: "live", edited_count: 0, hidden_count: 0, changed_at: null, summary_at: null, summary_stale: false },
      list_transcript_versions: [],
    });
    render(<MeetingDetails meetingId="m1" onBack={() => {}} />);
    await waitFor(() => expect(screen.getByTestId("people").textContent).toBe("them:S8=Erin,them:S9=Speaker 9"));
  });
});
