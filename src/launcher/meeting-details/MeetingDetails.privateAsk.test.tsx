import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {}, onKeyChange: async () => () => {} }) }));
vi.mock("./TranscriptView", () => ({
  TranscriptView: (p: { onTranslateSegment?: (id: string, text: string) => void; onRetranslateAll?: () => void }) => (
    <div>
      <button onClick={() => p.onTranslateSegment?.("s0", "the plan")}>translate line</button>
    </div>
  ),
}));

import { MeetingDetails } from "./MeetingDetailsContainer";
import { useMeetingStore } from "../../stores/meetingStore";
import { useConfigStore } from "../../stores/configStore";
import { useTranslationStore } from "../../stores/translationStore";
import { mockBackend } from "../../workspace/testUtils";

const START = Date.parse("2026-11-10T10:00:00Z");
const meeting = (aiPrivate: boolean) =>
  JSON.stringify({
    id: "m1",
    title: "Security review",
    start_time: new Date(START).toISOString(),
    end_time: new Date(START + 60_000).toISOString(),
    duration_seconds: 60,
    transcript: [{ id: "s0", text: "the plan", speaker: "Them", timestamp_ms: START + 1_000, is_final: true, confidence: 1 }],
    ai_interactions: [],
    summary: null,
    config_snapshot: null,
    ai_private: aiPrivate,
  });

const backend = (aiPrivate: boolean) =>
  mockBackend({
    get_meeting: meeting(aiPrivate),
    get_recording_info: null,
    get_transcript_edit_status: null,
    list_transcript_versions: [],
    list_meeting_chat: [],
    get_agent_sessions: [],
    translate_segments: null,
    ask_meeting: null,
    generate_assist: null,
  });

beforeEach(() => {
  useMeetingStore.setState({ selectedMeetingId: null, selectedMeetingMoment: null, recentMeetings: [], activeMeeting: null, aiPrivateNow: {} });
  useConfigStore.setState({ llmProvider: "openai" });
  useTranslationStore.setState({ provider: "google", targetLang: "fr" });
});
afterEach(() => cleanup());

async function open(aiPrivate: boolean) {
  const mocked = backend(aiPrivate);
  render(<MeetingDetails meetingId="m1" onBack={() => {}} />);
  await screen.findByRole("button", { name: "translate line" });
  return mocked;
}

describe("a meeting kept out of AI: what you start asks first", () => {
  it("asks before a cloud translation, names the service, and sends the yes with it", async () => {
    const mocked = await open(true);
    await userEvent.click(screen.getByRole("button", { name: "translate line" }));
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent("Translate this private meeting?");
    expect(ask).toHaveTextContent("sent to Google Translate");
    expect(mocked.called("translate_segments")).toHaveLength(0);
    await userEvent.click(within(ask).getByRole("button", { name: "Translate" }));
    await waitFor(() => expect(mocked.called("translate_segments")).toHaveLength(1));
    expect(mocked.called("translate_segments")[0].args).toMatchObject({ meetingId: "m1", targetLang: "fr", confirmPrivate: true });
  });

  it("translates nothing on a no", async () => {
    const mocked = await open(true);
    await userEvent.click(screen.getByRole("button", { name: "translate line" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(mocked.called("translate_segments")).toHaveLength(0);
  });

  it("names the AI when the translation goes through it", async () => {
    useTranslationStore.setState({ provider: "llm" });
    await open(true);
    await userEvent.click(screen.getByRole("button", { name: "translate line" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("sent to OpenAI");
  });

  it.each([
    ["an offline model", () => useTranslationStore.setState({ provider: "opus-mt" })],
    ["an AI on this PC", () => { useTranslationStore.setState({ provider: "llm" }); useConfigStore.setState({ llmProvider: "ollama" }); }],
  ])("asks nothing when %s translates", async (_name, setup) => {
    setup();
    const mocked = await open(true);
    await userEvent.click(screen.getByRole("button", { name: "translate line" }));
    await waitFor(() => expect(mocked.called("translate_segments")).toHaveLength(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocked.called("translate_segments")[0].args).not.toHaveProperty("confirmPrivate");
  });

  it("marks the page of a private meeting, so selecting its text can ask before translating", async () => {
    await open(true);
    expect(document.querySelector("[data-ai-private]")).not.toBeNull();
    cleanup();
    await open(false);
    expect(document.querySelector("[data-ai-private]")).toBeNull();
  });

  it("asks before the Bookmarks tab suggests bookmarks, and sends the yes to the backend", async () => {
    const mocked = await open(true);
    await userEvent.click(screen.getByRole("tab", { name: /^Bookmarks/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Suggest Bookmarks" }));
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent("Send this private meeting to AI?");
    expect(mocked.called("generate_assist")).toHaveLength(0);
    await userEvent.click(within(ask).getByRole("button", { name: "Send this once" }));
    await waitFor(() => expect(mocked.called("generate_assist")).toHaveLength(1));
    expect(mocked.called("generate_assist")[0].args).toMatchObject({ mode: "BookmarkSuggestions", pastMeetingId: "m1", confirmPrivate: true });
  });

  it("asks before the Summary tab writes a summary, and sends the yes to the backend", async () => {
    const mocked = await open(true);
    await userEvent.click(screen.getByRole("button", { name: "AI actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Generate summary" }));
    const ask = await screen.findByRole("alertdialog");
    expect(mocked.called("generate_assist")).toHaveLength(0);
    await userEvent.click(within(ask).getByRole("button", { name: "Send this once" }));
    await waitFor(() => expect(mocked.called("generate_assist")).toHaveLength(1));
    expect(mocked.called("generate_assist")[0].args).toMatchObject({ mode: "MeetingSummary", pastMeetingId: "m1", confirmPrivate: true });
  });

  it("sends nothing from the Bookmarks tab on a no", async () => {
    const mocked = await open(true);
    await userEvent.click(screen.getByRole("tab", { name: /^Bookmarks/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Suggest Bookmarks" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(mocked.called("generate_assist")).toHaveLength(0);
  });

  it("asks nothing from the Bookmarks tab for a meeting that is not private, and sends no yes", async () => {
    const mocked = await open(false);
    await userEvent.click(screen.getByRole("tab", { name: /^Bookmarks/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Suggest Bookmarks" }));
    await waitFor(() => expect(mocked.called("generate_assist")).toHaveLength(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocked.called("generate_assist")[0].args).not.toHaveProperty("confirmPrivate");
  });

  it("asks nothing for a meeting that is not private", async () => {
    const mocked = await open(false);
    await userEvent.click(screen.getByRole("button", { name: "translate line" }));
    await waitFor(() => expect(mocked.called("translate_segments")).toHaveLength(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocked.called("translate_segments")[0].args).not.toHaveProperty("confirmPrivate");
  });

  it("asks before a question about the meeting (it no longer refuses), then asks the backend with the yes", async () => {
    const mocked = await open(true);
    await userEvent.click(screen.getByRole("tab", { name: /^Ask/ }));
    const box = await screen.findByRole("textbox");
    expect(screen.queryByText(/Turn off Keep out of AI/)).toBeNull();
    await userEvent.type(box, "Who owns the plan?{Enter}");
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent("Send this private meeting to AI?");
    expect(ask).toHaveTextContent("sent to OpenAI");
    expect(mocked.called("ask_meeting")).toHaveLength(0);
    await userEvent.click(within(ask).getByRole("button", { name: "Send this once" }));
    await waitFor(() => expect(mocked.called("ask_meeting")).toHaveLength(1));
    expect(mocked.called("ask_meeting")[0].args).toMatchObject({ meetingId: "m1", question: "Who owns the plan?", confirmPrivate: true });
  });

  it("keeps the typed question in the box when the answer is no", async () => {
    const mocked = await open(true);
    await userEvent.click(screen.getByRole("tab", { name: /^Ask/ }));
    const box = await screen.findByRole("textbox");
    await userEvent.type(box, "Who owns the plan?{Enter}");
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(mocked.called("ask_meeting")).toHaveLength(0);
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue("Who owns the plan?"));
  });

  it("asks a meeting that is not private straight away, with no yes attached", async () => {
    const mocked = await open(false);
    await userEvent.click(screen.getByRole("tab", { name: /^Ask/ }));
    await userEvent.type(await screen.findByRole("textbox"), "Who owns the plan?{Enter}");
    await waitFor(() => expect(mocked.called("ask_meeting")).toHaveLength(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocked.called("ask_meeting")[0].args).not.toHaveProperty("confirmPrivate");
  });
});
