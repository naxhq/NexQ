import { describe, expect, it } from "vitest";
import { scenarioSummaryPrompt } from "./scenarioSummary";
import { BUILT_IN_SCENARIOS, getScenarioById } from "./scenarios";
import { LEGACY_BUILT_IN_SUMMARY_PROMPTS, LEGACY_CUSTOM_SUMMARY_STARTER } from "./legacyScenarioPrompts";
import type { ScenarioTemplate } from "./types";
import promptTemplates from "../../src-tauri/src/intelligence/prompt_templates.rs?raw";

const custom = (id: string, summary_prompt: string) => ({ id, summary_prompt });

describe("the summary prompt of a meeting's scenario", () => {
  it("is a custom scenario's own text, by its id", () => {
    const list = [custom("custom_1", "  Write a board memo.\n"), custom("custom_2", "Other")];
    expect(scenarioSummaryPrompt("custom_1", list, {})).toBe("Write a board memo.");
    expect(scenarioSummaryPrompt("custom_2", list, {})).toBe("Other");
  });

  it("is a built-in scenario's text, with the person's edit on top", () => {
    expect(scenarioSummaryPrompt("lecture", [], {})).toBe(getScenarioById("lecture")!.summary_prompt.trim());
    expect(scenarioSummaryPrompt("lecture", [], { lecture: { summary_prompt: "My notes format" } })).toBe("My notes format");
    // an edit of another prompt of the scenario leaves the summary prompt alone
    expect(scenarioSummaryPrompt("lecture", [], { lecture: { system_prompt: "Mine" } })).toBe(getScenarioById("lecture")!.summary_prompt.trim());
  });

  it("is nothing for a deleted custom scenario, an unknown or missing id (the standard summary)", () => {
    const list = [custom("custom_1", "Write a board memo.")];
    expect(scenarioSummaryPrompt("custom_9", list, {})).toBeUndefined();
    expect(scenarioSummaryPrompt("custom", list, {})).toBeUndefined();
    expect(scenarioSummaryPrompt("nope", list, {})).toBeUndefined();
    expect(scenarioSummaryPrompt("", list, {})).toBeUndefined();
    expect(scenarioSummaryPrompt(undefined, list, {})).toBeUndefined();
    expect(scenarioSummaryPrompt(null, list, {})).toBeUndefined();
  });

  it("is nothing for a blank prompt, a custom one and an edited built-in one alike", () => {
    expect(scenarioSummaryPrompt("custom_1", [custom("custom_1", " \n ")], {})).toBeUndefined();
    expect(scenarioSummaryPrompt("custom_1", [custom("custom_1", undefined as unknown as string)], {})).toBeUndefined();
    expect(scenarioSummaryPrompt("interview", [], { interview: { summary_prompt: "  " } })).toBeUndefined();
  });

  it("reads an old saved config: extra fields (the removed question prompt) change nothing", () => {
    const old = { id: "custom_1", name: "Old", summary_prompt: "Write notes.", question_detection_prompt: "Detect it.", system_prompt: "S", is_custom: true };
    expect(scenarioSummaryPrompt("custom_1", [old], { webinar: { question_detection_prompt: "x" } as unknown as Partial<ScenarioTemplate> })).toBe("Write notes.");
    expect(scenarioSummaryPrompt("webinar", [], { webinar: { question_detection_prompt: "x" } as unknown as Partial<ScenarioTemplate> })).toBe(getScenarioById("webinar")!.summary_prompt.trim());
  });

  it("swaps an old built-in text kept word for word by a clone (or an unchanged edit) for the current one", () => {
    for (const [id, old] of Object.entries(LEGACY_BUILT_IN_SUMMARY_PROMPTS)) {
      // Team Meeting's current text is the standard summary: nothing is sent for it
      const current = id === "team_meeting" ? undefined : getScenarioById(id)!.summary_prompt.trim();
      expect(old.trim()).not.toBe(getScenarioById(id)!.summary_prompt.trim());
      expect(scenarioSummaryPrompt("custom_7", [custom("custom_7", old)], {})).toBe(current);
      // with the edges the settings box may add
      expect(scenarioSummaryPrompt("custom_7", [custom("custom_7", `\n${old}\n `)], {})).toBe(current);
      expect(scenarioSummaryPrompt(id, [], { [id]: { summary_prompt: old } })).toBe(current);
    }
    // a text that only starts like an old one is the person's own
    const own = `${LEGACY_BUILT_IN_SUMMARY_PROMPTS.team_meeting}\n\n## Risks\nList the risks.`;
    expect(scenarioSummaryPrompt("custom_7", [custom("custom_7", own)], {})).toBe(own);
  });
});

describe("an unedited Team Meeting", () => {
  const team = () => getScenarioById("team_meeting")!.summary_prompt;

  it("sends nothing, so the summary is the standard prompt exactly as before scenarios", () => {
    expect(scenarioSummaryPrompt("team_meeting", [], {})).toBeUndefined();
    expect(scenarioSummaryPrompt("team_meeting", [], { team_meeting: { system_prompt: "Mine" } })).toBeUndefined();
    expect(scenarioSummaryPrompt("team_meeting", [], { team_meeting: { summary_prompt: `\n${team()} \n` } })).toBeUndefined();
  });

  it("sends nothing when an old Team Meeting text (saved by an edit or a clone) maps to the current one", () => {
    const old = LEGACY_BUILT_IN_SUMMARY_PROMPTS.team_meeting;
    expect(scenarioSummaryPrompt("team_meeting", [], { team_meeting: { summary_prompt: old } })).toBeUndefined();
    expect(scenarioSummaryPrompt("custom_3", [custom("custom_3", old)], {})).toBeUndefined();
    expect(scenarioSummaryPrompt("custom_3", [custom("custom_3", team())], {})).toBeUndefined();
  });

  it("still sends its own text once it is edited", () => {
    expect(scenarioSummaryPrompt("team_meeting", [], { team_meeting: { summary_prompt: `${team()}\n- risks` } })).toBe(`${team().trim()}\n- risks`);
    expect(scenarioSummaryPrompt("team_meeting", [], { team_meeting: { summary_prompt: "Board memo" } })).toBe("Board memo");
  });
});

describe("the starter text old custom scenarios were created with", () => {
  it("is no text of one's own: the standard summary (it never had an effect before)", () => {
    expect(LEGACY_CUSTOM_SUMMARY_STARTER).toBe("Summarize this meeting with key points and action items.");
    expect(scenarioSummaryPrompt("custom_4", [custom("custom_4", LEGACY_CUSTOM_SUMMARY_STARTER)], {})).toBeUndefined();
    expect(scenarioSummaryPrompt("custom_4", [custom("custom_4", `\n  ${LEGACY_CUSTOM_SUMMARY_STARTER} \n`)], {})).toBeUndefined();
  });

  it("is the person's own once changed even a little", () => {
    const own = `${LEGACY_CUSTOM_SUMMARY_STARTER} Mention risks.`;
    expect(scenarioSummaryPrompt("custom_4", [custom("custom_4", own)], {})).toBe(own);
    expect(scenarioSummaryPrompt("custom_4", [custom("custom_4", LEGACY_CUSTOM_SUMMARY_STARTER.toLowerCase())], {})).toBe(LEGACY_CUSTOM_SUMMARY_STARTER.toLowerCase());
  });
});

describe("the built-in summary prompts", () => {
  it("describe their sections instead of spelling English headers (a model copies a header it is shown, #306)", () => {
    for (const s of BUILT_IN_SCENARIOS) {
      const lines = s.summary_prompt.split("\n");
      expect(lines.filter((l) => /^\s*(#|\|)/.test(l)), s.id).toEqual([]);
      expect(s.summary_prompt, s.id).not.toContain("**");
      expect(s.summary_prompt, s.id).toContain("transcript's language");
    }
  });

  it("keep the sections they had, and Team Meeting the five of the standard summary with the action table", () => {
    const text = (id: string) => getScenarioById(id)!.summary_prompt;
    const team = text("team_meeting");
    for (const part of ["overview", "key discussion points", "decisions", "action items", "open questions"]) expect(team).toContain(part);
    expect(team).toContain("markdown table");
    expect(team).toContain("task, owner, and deadline or timeline");
    expect(team.match(/^- /gm)).toHaveLength(5);
    expect(text("lecture").match(/^- /gm)).toHaveLength(4);
    expect(text("interview").match(/^- /gm)).toHaveLength(3);
    expect(text("webinar").match(/^- /gm)).toHaveLength(3);
    expect(text("oral_exam").match(/^- /gm)).toHaveLength(4);
  });
});

describe("Team Meeting, the default scenario", () => {
  it("describes the five sections of the standard summary word for word, so an ordinary summary does not change", () => {
    const sections = getScenarioById("team_meeting")!.summary_prompt.split("\n").filter((l) => l.startsWith("- "));
    expect(sections).toHaveLength(5);
    for (const line of sections) expect(promptTemplates, line).toContain(line);
  });
});

describe("times in a summary", () => {
  it("are asked for only where the transcript lines show them (the stateless route sends lines without times)", () => {
    for (const id of ["lecture", "webinar"]) {
      const text = getScenarioById(id)!.summary_prompt;
      expect(text, id).toContain("where the transcript lines show times");
      // no bare request for timestamps
      expect(text, id).not.toMatch(/with timestamps/i);
    }
  });

  it("are not asked for by a layout that did not ask (no other built-in mentions times)", () => {
    for (const id of ["team_meeting", "interview", "oral_exam"]) {
      expect(getScenarioById(id)!.summary_prompt, id).not.toMatch(/timestamp|times?\b/i);
    }
  });
});
