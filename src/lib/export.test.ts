import { beforeEach, describe, expect, it, vi } from "vitest";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { exportMeetingMinutes, exportStudyNotes, exportToMarkdown, exportToSRT, saveExportFile } from "./export";
import { useScenarioStore } from "../stores/scenarioStore";
import type { Meeting, ScenarioTemplate } from "./types";

vi.mock("@tauri-apps/plugin-dialog", () => ({ save: vi.fn() }));
vi.mock("@tauri-apps/plugin-fs", () => ({ writeTextFile: vi.fn() }));
vi.mock("../stores/toastStore", () => ({ showToast: vi.fn() }));

const exportTitle = (defaultName: string) => saveExportFile({
  defaultName,
  extension: "md",
  filterLabel: "Markdown",
  content: "Meeting notes",
});

describe("Markdown export's scenario", () => {
  const markdown = (ai_scenario: Meeting["ai_scenario"]) =>
    exportToMarkdown({ id: "m-1", title: "Standup", start_time: "2026-10-19T13:00:00Z", transcript: [], ai_interactions: [], ai_scenario } as unknown as Meeting);

  it("reads a built-in scenario's id as words", () => {
    expect(markdown("team_meeting")).toContain("**Scenario:** team meeting");
  });

  it("uses a custom scenario's name", () => {
    useScenarioStore.setState({
      customScenarios: [{ id: "custom_1", name: "Board review", is_custom: true } as ScenarioTemplate],
    });
    expect(markdown("custom_1")).toContain("**Scenario:** Board review");
    useScenarioStore.setState({ customScenarios: [] });
  });
});

describe("export filenames", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(save).mockResolvedValue(null);
  });

  it.each([
    "项目讨论 2026", "專案會議", "日本語の会議", "한국어 회의",
    "Réunion café", "Cafe\u0301", "Обсуждение", "اجتماع ١٢٣",
    "Sprint_42 - review", "Release v2.3 (final) — notes, 100%! 🎉",
  ])("preserves valid filename characters in %s", async (title) => {
    await exportTitle(title);
    expect(save).toHaveBeenCalledWith({
      defaultPath: `${title}.md`,
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
  });

  it("removes path separators, reserved punctuation and control characters", async () => {
    await exportTitle('项目<>:"/\\|?*\u0000\u0001\u001f讨论');
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ defaultPath: "项目讨论.md" }));
  });

  it.each(["", "   ", '<>:"/\\|?*', ".", "..", "... "])("falls back for an empty sanitized title %j", async (title) => {
    await exportTitle(title);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ defaultPath: "meeting.md" }));
  });

  it("removes trailing dots and spaces", async () => {
    await exportTitle("  项目讨论. . ");
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ defaultPath: "项目讨论.md" }));
  });

  it.each(["CON", "prn", "Aux", "NUL", "COM1", "LPT9", "COM¹", "LPT²", "con.notes"])("escapes Windows device name %s", async (title) => {
    await exportTitle(title);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ defaultPath: `_${title}.md` }));
  });

  it("writes to the Unicode path selected by the user", async () => {
    vi.mocked(save).mockResolvedValue("/exports/项目讨论.md");
    expect(await exportTitle("项目讨论")).toBe(true);
    expect(writeTextFile).toHaveBeenCalledWith("/exports/项目讨论.md", "Meeting notes");
  });
});

describe("export of a line given to another person", () => {
  it("goes by the person it was given to", () => {
    const meeting = {
      id: "m-1",
      title: "Call",
      start_time: "2026-10-19T13:00:00Z",
      ai_interactions: [],
      speakers: [{ id: "them:S2", display_name: "Erin", source: "remote_tag" }],
      transcript: [
        { id: "a", text: "Hello there", speaker: "Them", speaker_id: "them", speaker_tag: "S1", timestamp_ms: 0, is_final: true, confidence: 1, edited_speaker_key: "them:S2" },
        { id: "b", text: "And me", speaker: "Them", speaker_id: "them", speaker_tag: "S1", timestamp_ms: 5000, is_final: true, confidence: 1 },
      ],
    } as unknown as Meeting;
    const md = exportToMarkdown(meeting);
    expect(md).toContain("Erin");
    expect(md).toContain("Speaker 1");
  });
});

describe("minutes' attendees when lines were given to others", () => {
  const line = (id: string, tag: string, extra: Record<string, unknown> = {}) => ({ id, text: id, speaker: "Them", speaker_id: "them", speaker_tag: tag, timestamp_ms: 1000, is_final: true, confidence: 1, ...extra });
  const speaker = (id: string, name: string) => ({ id, display_name: name, source: "remote_tag" });
  const minutes = (transcript: unknown[], speakers: unknown[]) =>
    exportMeetingMinutes({ id: "m", title: "T", start_time: "2026-10-19T13:00:00Z", transcript, speakers, ai_interactions: [] } as unknown as Meeting);

  it("leaves out a speaker whose lines were all given away, and keeps everyone else", () => {
    const md = minutes(
      [line("a", "S1"), line("b", "S2", { edited_speaker_key: "them:S1" }), line("c", "S3")],
      [speaker("them:S1", "Ana"), speaker("them:S2", "Bo"), speaker("them:S3", "Cy")],
    );
    expect(md).toContain("**Attendees:** Ana, Cy");
  });

  it("keeps a speaker who still has a line, and the saved speakers of a transcript with no tags", () => {
    const some = minutes([line("a", "S1"), line("b", "S2", { edited_speaker_key: "them:S1" }), line("c", "S2")], [speaker("them:S1", "Ana"), speaker("them:S2", "Bo")]);
    expect(some).toContain("**Attendees:** Ana, Bo");
    const untagged = minutes([{ id: "a", text: "a", speaker: "Them", speaker_id: "them", timestamp_ms: 1, is_final: true, confidence: 1 }], [speaker("them:S1", "Ana")]);
    expect(untagged).toContain("**Attendees:** Ana");
  });
});

describe("chapters of the study notes and the minutes", () => {
  const START = Date.parse("2026-10-19T13:00:00Z");
  const seg = (id: string, text: string, timestamp_ms: number) =>
    ({ id, text, speaker: "Them", speaker_id: "them", timestamp_ms, is_final: true, confidence: 1 });
  const chapters = [
    { id: "t1", title: "Intro", start_ms: 10_000, end_ms: 20_000 },
    { id: "t2", title: "Main", start_ms: 20_000, end_ms: 40_000 },
  ];
  // Seconds since the start: before the first chapter, in each, between (none), after the last.
  const offsets = [2, 12, 25, 45];
  const meetingOf = (clock: (s: number) => number, start_time = new Date(START).toISOString()) => ({
    id: "m-1",
    title: "Class",
    start_time,
    ai_interactions: [],
    topic_sections: chapters,
    transcript: offsets.map((s, i) => seg(`s${i}`, `line${i}`, clock(s * 1000))),
  }) as unknown as Meeting;
  const epoch = (ms: number) => START + ms;
  const relative = (ms: number) => ms;

  const lineCount = (md: string, text: string) => md.split(text).length - 1;

  for (const [name, render] of [["study notes", exportStudyNotes], ["minutes", exportMeetingMinutes]] as const) {
    for (const [clockName, clock] of [["epoch", epoch], ["relative", relative]] as const) {
      it(`${name} put each ${clockName}-stamped line under its chapter, and keep the others once, in order`, () => {
        const md = render(meetingOf(clock));
        for (let i = 0; i < offsets.length; i++) expect(lineCount(md, `line${i}`)).toBe(1);
        const at = (t: string) => md.indexOf(t);
        // line0 is before the first chapter, line3 after the last.
        expect(at("line0")).toBeLessThan(at("### Intro"));
        expect(at("### Intro")).toBeLessThan(at("line1"));
        expect(at("line1")).toBeLessThan(at("### Main"));
        expect(at("### Main")).toBeLessThan(at("line2"));
        expect(at("line2")).toBeLessThan(at("line3"));
        expect(at("line3")).toBeGreaterThan(at("### Main"));
      });
    }

    it(`${name} order every line when the meeting has no usable start time`, () => {
      const md = render(meetingOf(epoch, "not a date"));
      for (let i = 0; i < offsets.length; i++) expect(lineCount(md, `line${i}`)).toBe(1);
      expect(md.indexOf("### Intro")).toBeLessThan(md.indexOf("line1"));
      expect(md.indexOf("line1")).toBeLessThan(md.indexOf("### Main"));
    });
  }

  it("study notes show lines in the gap between two chapters", () => {
    const m = meetingOf(epoch);
    m.topic_sections = [
      { id: "t1", title: "Intro", start_ms: 10_000, end_ms: 15_000 },
      { id: "t2", title: "Main", start_ms: 30_000, end_ms: 40_000 },
    ];
    const md = exportStudyNotes(m);
    for (let i = 0; i < offsets.length; i++) expect(lineCount(md, `line${i}`)).toBe(1);
    // line1 (12 s) is in Intro, line2 (25 s) is between the chapters.
    expect(md.indexOf("line1")).toBeLessThan(md.indexOf("line2"));
    expect(md.indexOf("line2")).toBeLessThan(md.indexOf("### Main"));
  });

  it("study notes show the time of a line since the start, whatever the engine's clock", () => {
    expect(exportStudyNotes(meetingOf(epoch))).toContain("**[0:12]** line1");
    expect(exportStudyNotes(meetingOf(relative))).toContain("**[0:12]** line1");
  });

  it("subtitles and bookmarks count from the first line when the start time is unusable", () => {
    const m = meetingOf(epoch, "not a date");
    expect(exportToSRT(m.transcript, Number.NaN)).toContain("00:00:10,000 --> 00:00:23,000");
    m.bookmarks = [{ id: "b", timestamp_ms: epoch(12_000), note: "x" }] as unknown as Meeting["bookmarks"];
    expect(exportToMarkdown(m)).toContain("**[0:10]** x");
  });
});
