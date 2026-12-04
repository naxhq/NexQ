import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./ExportDropdown", () => ({ ExportDropdown: () => null }));

import { MeetingTabBar } from "./MeetingTabBar";
import type { Meeting } from "../../lib/types";

const meeting = {
  id: "m1",
  title: "Sync",
  start_time: "2026-11-30T14:05:00Z",
  transcript: [{ id: "s0", text: "hello", speaker: "Them", timestamp_ms: 1, is_final: true, confidence: 1 }],
  ai_interactions: [],
  summary: null,
} as unknown as Meeting;

afterEach(cleanup);

describe("the AI actions menu of a meeting", () => {
  it("explains each action on hover and says it sends the transcript to the model", async () => {
    render(
      <MeetingTabBar activeTab="transcript" setActiveTab={() => {}} meeting={meeting} onGenerateSummary={() => {}} onExtractActions={() => {}} onSuggestBookmarks={() => {}} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "AI actions" }));
    const seen = async (name: string, text: RegExp) => {
      await userEvent.hover(screen.getByRole("menuitem", { name }));
      await waitFor(() => expect(screen.getAllByRole("tooltip").map((x) => x.textContent).join(" ")).toMatch(text));
    };
    await seen("Generate summary", /Writes the summary of this meeting with your AI model\. It sends the transcript to that model\./);
    await seen("Extract action items", /Finds the action items in this meeting with your AI model/);
    await seen("Suggest bookmarks", /Suggests bookmarks for the key moments of this meeting/);
  });
});
