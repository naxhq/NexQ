import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { loadNamespaces } from "../../i18n";
import { RetentionNote, retentionNoteText } from "./RetentionNote";

beforeAll(async () => {
  await loadNamespaces(["backend"]);
});

afterEach(() => cleanup());

describe("RetentionNote", () => {
  it("says what was removed, from the codes saved with the meeting", () => {
    render(<RetentionNote meeting={{ transcript_removed_note: "retention.transcriptRemoved.month", recording_removed_note: "retention.recordingRemoved.week" }} />);
    expect(screen.getByRole("note")).toHaveTextContent("Transcript removed after 1 month");
    expect(screen.getByRole("note")).toHaveTextContent("Recording removed after 1 week");
  });

  it("reads a note an older version saved as English text", () => {
    render(<RetentionNote meeting={{ transcript_removed_note: "Transcript removed after 3 months", recording_removed_note: "Recording removed after 1 year" }} />);
    expect(screen.getByRole("note")).toHaveTextContent("Transcript removed after 3 months");
    expect(screen.getByRole("note")).toHaveTextContent("Recording removed after 1 year");
  });

  it("shows any other note as it is", () => {
    expect(retentionNoteText("Something else")).toBe("Something else");
  });

  it("shows nothing for a meeting that lost nothing", () => {
    render(<RetentionNote meeting={{}} />);
    expect(screen.queryByRole("note")).toBeNull();
  });
});
