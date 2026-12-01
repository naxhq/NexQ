import { describe, expect, it } from "vitest";
import { postMeetingNotice } from "./postMeetingNotice";

const base = { pending: true, autoSummary: true, aiTitles: true, llmProvider: "openai", llmModel: "gpt-x" };

describe("postMeetingNotice", () => {
  it("says what now runs and with which provider", () => {
    expect(postMeetingNotice(base)).toEqual({ show: true, message: "Auto-Summary and AI titles now run during and after each meeting with OpenAI." });
  });

  it("names only what is on, and says during only when titles can run live", () => {
    expect(postMeetingNotice({ ...base, aiTitles: false })).toMatchObject({ show: true, message: "Auto-Summary now runs after each meeting with OpenAI." });
    expect(postMeetingNotice({ ...base, autoSummary: false })).toMatchObject({ show: true, message: "AI titles now run during and after each meeting with OpenAI." });
  });

  it("says after only for a local AI", () => {
    expect(postMeetingNotice({ ...base, autoSummary: false, llmProvider: "ollama" })).toMatchObject({ show: true, message: "AI titles now run after each meeting with Ollama." });
  });

  it("names a subscription agent without a model", () => {
    expect(postMeetingNotice({ ...base, llmProvider: "claude_cli", llmModel: "" })).toMatchObject({ show: true, message: expect.stringContaining("with Claude.") });
  });

  it("calls a custom endpoint your custom AI server, and treats a local one as local", () => {
    expect(postMeetingNotice({ ...base, llmProvider: "custom" })).toEqual({
      show: true,
      message: "Auto-Summary and AI titles now run during and after each meeting with your custom AI server.",
    });
    expect(postMeetingNotice({ ...base, llmProvider: "custom", customLlmBaseUrl: "http://localhost:8080" })).toEqual({
      show: true,
      message: "Auto-Summary and AI titles now run after each meeting with your custom AI server.",
    });
  });

  it("says nothing when nothing is pending (new install, or already shown)", () => {
    expect(postMeetingNotice({ ...base, pending: false })).toEqual({ show: false, markShown: false });
  });

  it("waits while no AI provider is set up, and remembers when both are off", () => {
    expect(postMeetingNotice({ ...base, llmModel: "" })).toEqual({ show: false, markShown: false });
    expect(postMeetingNotice({ ...base, autoSummary: false, aiTitles: false })).toEqual({ show: false, markShown: true });
  });
});
