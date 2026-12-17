import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ get: async () => undefined, set: async () => {}, onKeyChange: async () => () => {} }),
}));

import { ScenarioSettings } from "./ScenarioSettings";
import { useScenarioStore } from "../stores/scenarioStore";
import { getScenarioById } from "../lib/scenarios";

afterEach(() => {
  useScenarioStore.setState({ activeScenarioId: "team_meeting", customScenarios: [], scenarioOverrides: {} });
});

describe("the scenario prompts", () => {
  it("are two: System Prompt and Summary Prompt (question detection does not use a scenario)", () => {
    render(<ScenarioSettings />);
    expect(screen.getByText("System Prompt")).toBeTruthy();
    expect(screen.getByText("Summary Prompt")).toBeTruthy();
    expect(screen.queryByText("Question Detection")).toBeNull();
  });

  it("a scenario whose saved override holds only the removed field is not shown as Modified", () => {
    useScenarioStore.setState({ scenarioOverrides: { team_meeting: { question_detection_prompt: "old" } as never } });
    render(<ScenarioSettings />);
    expect(screen.queryByText("Modified")).toBeNull();
    expect(screen.queryByText("Reset all")).toBeNull();
  });

  it("a real edit still shows as Modified", () => {
    useScenarioStore.setState({ scenarioOverrides: { team_meeting: { summary_prompt: "Mine", question_detection_prompt: "old" } as never } });
    render(<ScenarioSettings />);
    expect(screen.getAllByText("Modified").length).toBeGreaterThan(0);
  });
});

describe("a new custom scenario", () => {
  it("starts with the summary prompt of Team Meeting (the five standard sections), not a two-part starter", () => {
    render(<ScenarioSettings />);
    fireEvent.click(screen.getByText("Create Custom"));
    fireEvent.change(screen.getByPlaceholderText("e.g. Sales Call, 1:1 Meeting"), { target: { value: "Sales" } });
    fireEvent.click(screen.getByText("Create"));
    const [created] = useScenarioStore.getState().customScenarios;
    expect(created.name).toBe("Sales");
    expect(created.summary_prompt).toBe(getScenarioById("team_meeting")!.summary_prompt);
  });
});
