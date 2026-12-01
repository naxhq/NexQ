import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RetentionNote } from "./RetentionNote";

afterEach(() => cleanup());

describe("RetentionNote", () => {
  it("says what was removed, in the words saved with the meeting", () => {
    render(<RetentionNote meeting={{ transcript_removed_note: "Transcript removed after 1 month", recording_removed_note: "Recording removed after 1 week" }} />);
    expect(screen.getByRole("note")).toHaveTextContent("Transcript removed after 1 month");
    expect(screen.getByRole("note")).toHaveTextContent("Recording removed after 1 week");
  });

  it("shows nothing for a meeting that lost nothing", () => {
    render(<RetentionNote meeting={{}} />);
    expect(screen.queryByRole("note")).toBeNull();
  });
});
