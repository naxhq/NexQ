import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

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

describe("resetting one prompt", () => {
  it("leaves the other prompt's edit of the scenario in place", () => {
    useScenarioStore.setState({ scenarioOverrides: { team_meeting: { system_prompt: "Mine", summary_prompt: "Mine too" } } });
    render(<ScenarioSettings />);
    fireEvent.click(screen.getByLabelText("Reset Summary Prompt to default"));
    expect(useScenarioStore.getState().scenarioOverrides.team_meeting).toEqual({ system_prompt: "Mine" });
  });
});

describe("an unsaved draft", () => {
  it("is dropped when another scenario is picked, so Save never writes it into the wrong scenario", () => {
    render(<ScenarioSettings />);
    fireEvent.click(screen.getByLabelText("Edit Summary Prompt"));
    fireEvent.change(screen.getByRole("textbox", { name: /Summary Prompt/ }), { target: { value: "Draft for the team" } });
    act(() => useScenarioStore.getState().setActiveScenario("lecture"));
    // the card of the new scenario starts closed, with no draft
    expect(screen.queryByDisplayValue("Draft for the team")).toBeNull();
    fireEvent.click(screen.getByLabelText("Edit Summary Prompt"));
    expect((screen.getByRole("textbox", { name: /Summary Prompt/ }) as HTMLTextAreaElement).value).toBe(getScenarioById("lecture")!.summary_prompt);
    fireEvent.click(screen.getByText("Save"));
    // saving writes the lecture's own text, never the team draft
    expect(useScenarioStore.getState().scenarioOverrides.team_meeting).toBeUndefined();
    expect(useScenarioStore.getState().scenarioOverrides.lecture?.summary_prompt).toBe(getScenarioById("lecture")!.summary_prompt);
  });
});
