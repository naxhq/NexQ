import { describe, expect, it } from "vitest";
import { CAPABILITY_TEXT, capabilityOf } from "./catalog";

describe("what each kind of model can do in a chat", () => {
  it("sorts subscription agents, tool-calling API and local models, and the rest", () => {
    expect(capabilityOf("claude_cli")).toBe("tools");
    for (const p of ["anthropic", "openai", "groq", "openrouter", "lm_studio", "custom", "ollama"]) expect(capabilityOf(p), p).toBe("ask");
    expect(capabilityOf("gemini")).toBe("passages");
  });

  it("explains each in plain words", () => {
    expect(CAPABILITY_TEXT.tools).toBe("Reads your meetings and folders itself");
    expect(CAPABILITY_TEXT.ask).toBe("Can ask for more of your material");
    expect(CAPABILITY_TEXT.passages).toBe("Uses passages found by search");
  });
});
