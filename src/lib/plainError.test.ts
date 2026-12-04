import { describe, expect, it } from "vitest";
import { BackendError } from "./backendMessage";
import { genericError, messageOf, plainError } from "./plainError";

describe("plainError", () => {
  it("keeps the backend's own sentence", () => {
    expect(plainError("Usage limit reached, resets at 5pm")).toBe("Usage limit reached, resets at 5pm");
    expect(plainError(new Error("The database is busy"))).toBe("The database is busy");
  });

  it("never lets a JavaScript error reach the screen", () => {
    expect(plainError(new TypeError("Cannot read properties of null (reading 'meeting_id')"), "Live notes couldn't be read. Try again.")).toBe("Live notes couldn't be read. Try again.");
    expect(plainError(new ReferenceError("x is not defined"))).toBe(genericError());
    expect(plainError(new Error("foo is not a function"))).toBe(genericError());
    expect(plainError("Cannot read properties of undefined (reading 'length')")).toBe(genericError());
    expect(plainError(new SyntaxError("Unexpected end of JSON input"))).toBe(genericError());
  });

  it("never replaces a sentence of the catalog that holds the words of a JavaScript error", () => {
    const coded = new BackendError({ code: "no.such.code", params: {}, message: "This is not valid JSON (line 3)." });
    expect(plainError(coded)).toBe("This is not valid JSON (line 3).");
    expect(plainError("Claude Code's config is not valid JSON (line 3).")).toBe("Claude Code's config is not valid JSON (line 3).");
    // the real JSON.parse failure still is replaced
    let thrown: unknown;
    try {
      JSON.parse("undefined");
    } catch (e) {
      thrown = e;
    }
    expect(plainError(thrown)).toBe(genericError());
    expect(plainError(new Error('"foo" is not valid JSON'))).toBe(genericError());
    expect(plainError('"foo" is not valid JSON')).toBe(genericError());
  });

  it("says something when there is nothing to say", () => {
    expect(plainError(undefined)).toBe(genericError());
    expect(plainError("")).toBe(genericError());
    expect(plainError(new Error(""))).toBe(genericError());
    expect(messageOf(new TypeError("nope"))).toBe(genericError());
  });
});
