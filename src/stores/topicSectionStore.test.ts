import { beforeEach, describe, expect, it } from "vitest";
import { useTopicSectionStore } from "./topicSectionStore";

const sec = (id: string, title: string, start_ms: number) => ({ id, title, start_ms });
const s = () => useTopicSectionStore.getState();

describe("topicSectionStore chapters", () => {
  beforeEach(() => s().clearSections());

  it("closes a chapter where the next one begins", () => {
    s().addSection(sec("a", "Intro", 0));
    s().addSection(sec("b", "Budget", 60_000));
    expect(s().sections.map((x) => x.end_ms)).toEqual([60_000, undefined]);
  });

  it("a rename with the same id replaces the title in place and keeps the end", () => {
    s().addSection(sec("a", "Intro", 0));
    s().addSection(sec("b", "Budget", 60_000));
    s().addSection(sec("a", "Introductions", 0));
    expect(s().sections).toHaveLength(2);
    expect(s().sections[0]).toMatchObject({ id: "a", title: "Introductions", end_ms: 60_000 });
  });

  it("keeps chapters in time order", () => {
    s().addSection(sec("b", "Second", 5_000));
    s().addSection(sec("a", "First", 1_000));
    expect(s().sections.map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("a removed chapter leaves the one before it to run on", () => {
    s().addSection(sec("a", "Intro", 0));
    s().addSection(sec("b", "Budget", 60_000));
    s().removeSection("b");
    expect(s().sections).toEqual([{ id: "a", title: "Intro", start_ms: 0, end_ms: undefined }]);
    s().removeSection("nope");
    expect(s().sections).toHaveLength(1);
  });
});
