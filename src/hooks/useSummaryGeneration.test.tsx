import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const generateAssist = vi.fn().mockResolvedValue(undefined);
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/ipc")>()),
  generateAssist: (...args: unknown[]) => generateAssist(...args),
  updateMeetingSummary: vi.fn(),
}));
vi.mock("../lib/events", () => ({
  onStreamToken: async () => () => {},
  onStreamEnd: async () => () => {},
  onStreamError: async () => () => {},
}));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ get: async () => undefined, set: async () => {}, onKeyChange: async () => () => {} }),
}));

import { useSummaryGeneration } from "./useSummaryGeneration";
import { useScenarioStore } from "../stores/scenarioStore";
import { getScenarioById } from "../lib/scenarios";
import type { Meeting, ScenarioTemplate } from "../lib/types";

const meeting = (ai_scenario?: string) => ({ id: "m1", transcript: [], speakers: [], ai_scenario }) as unknown as Meeting;

async function summarize(m: Meeting) {
  const { result } = renderHook(() => useSummaryGeneration(m));
  await act(async () => {
    await result.current.generate();
  });
  expect(generateAssist).toHaveBeenCalledTimes(1);
  return generateAssist.mock.calls[0][2] as { summaryPrompt?: string; pastMeetingId?: string };
}

beforeEach(() => {
  generateAssist.mockClear();
  useScenarioStore.setState({ activeScenarioId: "team_meeting", customScenarios: [], scenarioOverrides: {} });
});

describe("the Summary tab's request", () => {
  it("carries the summary prompt of the scenario the meeting was held with, not the one picked now", async () => {
    useScenarioStore.setState({
      activeScenarioId: "interview",
      customScenarios: [{ id: "custom_1", name: "Board", summary_prompt: "Write a board memo." } as ScenarioTemplate],
    });
    expect((await summarize(meeting("custom_1"))).summaryPrompt).toBe("Write a board memo.");
    expect(generateAssist.mock.calls[0][0]).toBe("MeetingSummary");
  });

  it("uses a built-in scenario's text with the person's edit", async () => {
    useScenarioStore.setState({ scenarioOverrides: { lecture: { summary_prompt: "My study notes" } } });
    expect((await summarize(meeting("lecture"))).summaryPrompt).toBe("My study notes");
  });

  it("sends none for a deleted scenario or a meeting without one: the standard summary", async () => {
    expect((await summarize(meeting("custom_gone"))).summaryPrompt).toBeUndefined();
    generateAssist.mockClear();
    expect((await summarize(meeting(undefined))).summaryPrompt).toBeUndefined();
  });

  it("sends the current text of a built-in scenario whose old text a clone holds", async () => {
    const old = (await import("../lib/legacyScenarioPrompts")).LEGACY_BUILT_IN_SUMMARY_PROMPTS.interview;
    useScenarioStore.setState({ customScenarios: [{ id: "custom_2", name: "Mine", summary_prompt: old } as ScenarioTemplate] });
    expect((await summarize(meeting("custom_2"))).summaryPrompt).toBe(getScenarioById("interview")!.summary_prompt.trim());
  });
});
