import { describe, expect, it } from "vitest";
import { shortReason } from "./meetingAiCheck";

describe("shortReason", () => {
  it("keeps a short reason as it is", () => {
    expect(shortReason("Ollama isn't running.")).toBe("Ollama isn't running.");
  });
  it("keeps only the first sentence", () => {
    expect(shortReason("Connection refused. The server at the address did not answer. Try again.")).toBe("Connection refused.");
  });
  it("cuts a long sentence at a word and marks it", () => {
    const long = "error sending request for url " + "word ".repeat(60);
    const out = shortReason(long);
    expect(out.length).toBeLessThanOrEqual(141);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/\s…$/);
  });
});
