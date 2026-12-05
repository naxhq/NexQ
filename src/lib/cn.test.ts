import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn", () => {
  it("keeps the text-meta size when a text colour follows", () => {
    expect(cn("text-meta font-bold", "text-success")).toBe("text-meta font-bold text-success");
  });

  it("still lets a later size replace text-meta", () => {
    expect(cn("text-meta", "text-xs")).toBe("text-xs");
  });
});
