// ============================================================================
// NexQ Export Utilities — multi-format meeting export
// ============================================================================

import type { Meeting, TranscriptSegment, TopicSection, AIScenario, SpeakerIdentity, AutoExportConfig, AutoExportFormat } from "./types";
import { formatTimestamp, formatDurationLong, getSpeakerLabel, getModeLabel } from "./utils";
import { showToast } from "../stores/toastStore";
import i18n from "../i18n";
import { scenarioLabel, useScenarioStore } from "../stores/scenarioStore";
import { defaultRemoteSpeakerName, lineIdentity, remoteKeyOf } from "./speakerLabels";
import { speakersEmptiedByMoves } from "./pastLineSpeaker";
import { meetingBase, relMs, segmentsRel } from "./time";
import { effectiveSegments, effectiveText } from "./transcriptText";
import { meetingAiPrivateNow } from "./meetingPrivacy";
import { libraryFolderOf } from "./privateSend";
import { useSourcesStore } from "../stores/sourcesStore";
import { usePrivateExportStore } from "../stores/privateExportStore";

/** The saved lines an export carries, read through the one transcript accessor. */
function transcriptOf(meeting: Pick<Meeting, "transcript">): TranscriptSegment[] {
  return effectiveSegments(meeting.transcript);
}

/** Strip LLM thinking tags from text (Qwen3, DeepSeek, etc.) */
function stripThinkTags(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*/gi, "")
    .trim();
}

// ── Speaker resolution ───────────────────────────────────────────────────────

function buildSpeakerMap(speakers?: SpeakerIdentity[]): Map<string, SpeakerIdentity> | null {
  if (!speakers || speakers.length === 0) return null;
  const map = new Map<string, SpeakerIdentity>();
  for (const s of speakers) map.set(s.id, s);
  return map;
}

function resolveSpeaker(
  seg: TranscriptSegment,
  speakerMap: Map<string, SpeakerIdentity> | null
): string {
  // A speaker the user wrote on the line replaces the one the line had.
  if (seg.edited_speaker && !seg.edited_speaker_key) return seg.edited_speaker;
  // A line given to another person of the meeting goes by that person.
  const { speaker, speaker_id, speaker_tag } = lineIdentity(seg);
  const remoteKey = remoteKeyOf(seg);
  if (remoteKey && speaker_tag) {
    return speakerMap?.get(remoteKey)?.display_name ?? defaultRemoteSpeakerName(speaker_tag);
  }
  if (speakerMap && speaker_id) {
    const s = speakerMap.get(speaker_id);
    if (s) return s.display_name;
  }
  return getSpeakerLabel(speaker);
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function meetingStartMs(meeting: Meeting): number {
  return new Date(meeting.start_time).getTime();
}

/** A saved line with its time in ms since the meeting started, whichever clock its engine stamps with. */
interface TimedLine {
  seg: TranscriptSegment;
  rel: number;
}

/** The lines with their time since the start; one base for all of them (the start, else the earliest stamp). */
function timedLines(segments: TranscriptSegment[], startMs: number): TimedLine[] {
  const rels = segmentsRel(segments, startMs);
  return segments.map((seg, i) => ({ seg, rel: rels[i] }));
}

/** Time since the start of a bookmark, counted from the same base as the lines. */
function bookmarkTime(stamp: number, startMs: number, segments: TranscriptSegment[], stamps: number[]): string {
  return formatTimestamp(relMs(stamp, meetingBase(startMs, [...segments.map((s) => s.timestamp_ms), ...stamps])));
}

/**
 * Put lines under chapters (start_ms/end_ms count from the meeting's start). Every line lands in
 * exactly one place, in transcript order: the first chapter (by start) whose range holds it, else
 * `outside[n]`, where n is the number of chapters that had started by then (0 = before the first).
 */
function lineGroups(
  lines: TimedLine[],
  sections: TopicSection[]
): { chapters: { topic: TopicSection; lines: TimedLine[] }[]; outside: TimedLine[][] } {
  const ordered = [...sections].sort((a, b) => a.start_ms - b.start_ms);
  const chapters = ordered.map((topic) => ({ topic, lines: [] as TimedLine[] }));
  const outside: TimedLine[][] = ordered.map(() => []);
  outside.push([]);
  for (const line of lines) {
    const home = chapters.find((c) => line.rel >= c.topic.start_ms && line.rel < (c.topic.end_ms ?? Infinity));
    if (home) home.lines.push(line);
    else outside[ordered.filter((t) => t.start_ms <= line.rel).length].push(line);
  }
  return { chapters, outside };
}

export function safeFilename(title: string): string {
  // Keep Unicode and valid punctuation; remove characters forbidden in Windows
  // filenames (which also covers macOS path separators).
  const name = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "").trim().replace(/[. ]+$/g, "") || "meeting";
  // Windows reserves device names even when followed by an extension.
  return /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name) ? `_${name}` : name;
}

// ── Export: Markdown ──────────────────────────────────────────────────────────

export function exportToMarkdown(meeting: Meeting): string {
  const startMs = meetingStartMs(meeting);
  const speakerMap = buildSpeakerMap(meeting.speakers);
  let md = `# ${meeting.title}\n\n`;
  md += `**Date:** ${new Date(meeting.start_time).toLocaleString()}\n`;
  if (meeting.duration_seconds) {
    md += `**Duration:** ${formatDurationLong(meeting.duration_seconds * 1000)}\n`;
  }
  if (meeting.audio_mode) {
    md += `**Mode:** ${meeting.audio_mode === "online" ? "Online" : "In-Person"}\n`;
  }
  if (meeting.ai_scenario) {
    md += `**Scenario:** ${scenarioLabel(meeting.ai_scenario, useScenarioStore.getState().customScenarios)}\n`;
  }
  md += `**Segments:** ${transcriptOf(meeting).length}\n\n`;

  if (meeting.summary) {
    md += `## Summary\n\n${stripThinkTags(meeting.summary)}\n\n`;
  }

  if (meeting.action_items && meeting.action_items.length > 0) {
    md += `## Action Items\n\n`;
    for (const item of meeting.action_items) {
      md += `- [${item.completed ? "x" : " "}] ${item.text}\n`;
    }
    md += "\n";
  }

  if (meeting.bookmarks && meeting.bookmarks.length > 0) {
    md += `## Bookmarks\n\n`;
    const sortedBookmarks = [...meeting.bookmarks].sort((a, b) => a.timestamp_ms - b.timestamp_ms);
    const bookmarkStamps = sortedBookmarks.map((b) => b.timestamp_ms);
    for (const b of sortedBookmarks) {
      const ts = bookmarkTime(b.timestamp_ms, startMs, transcriptOf(meeting), bookmarkStamps);
      md += b.note ? `- **[${ts}]** ${b.note}\n` : `- **[${ts}]** *(no note)*\n`;
    }
    md += "\n";
  }

  if (transcriptOf(meeting).length > 0) {
    md += `## Transcript\n\n`;
    for (const { seg, rel } of timedLines(transcriptOf(meeting), startMs)) {
      md += `**[${formatTimestamp(rel)}] ${resolveSpeaker(seg, speakerMap)}:** ${effectiveText(seg)}\n\n`;
    }
  }

  if (meeting.ai_interactions.length > 0) {
    md += `## AI Interactions\n\n`;
    for (const ai of meeting.ai_interactions) {
      md += `### ${getModeLabel(ai.mode)} (${ai.provider}/${ai.model})\n\n${ai.response}\n\n---\n\n`;
    }
  }

  return md;
}

// ── Export: SRT ───────────────────────────────────────────────────────────────

function hms(ms: number, sep: "," | "."): string {
  const total = Math.max(0, Math.round(ms));
  const totalSeconds = Math.floor(total / 1000);
  const millis = total % 1000;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return (
    `${hours.toString().padStart(2, "0")}:` +
    `${minutes.toString().padStart(2, "0")}:` +
    `${seconds.toString().padStart(2, "0")}${sep}` +
    `${millis.toString().padStart(3, "0")}`
  );
}

function msToSrtTime(ms: number): string {
  return hms(ms, ",");
}

/** WebVTT time: HH:MM:SS.mmm */
export function msToVttTime(ms: number): string {
  return hms(ms, ".");
}

interface Cue {
  start: number;
  end: number;
  speaker: string;
  text: string;
}

/** Timed lines for subtitle files: each ends when the next starts (the last lasts 3 s). */
function cuesOf(segments: TranscriptSegment[], startMs: number, speakers?: SpeakerIdentity[]): Cue[] {
  const speakerMap = buildSpeakerMap(speakers);
  const counted = effectiveSegments(segments).filter((s) => effectiveText(s).trim() !== "");
  const timed = timedLines(counted, startMs);
  return timed.map(({ seg, rel: start }, i) => {
    const next = timed[i + 1];
    const end = next ? next.rel : start + 3000;
    return { start, end, speaker: resolveSpeaker(seg, speakerMap), text: effectiveText(seg) };
  });
}

export function exportToSRT(segments: TranscriptSegment[], startMs: number = 0, speakers?: SpeakerIdentity[]): string {
  const lines: string[] = [];
  cuesOf(segments, startMs, speakers).forEach((cue, i) => {
    lines.push(`${i + 1}`);
    lines.push(`${msToSrtTime(cue.start)} --> ${msToSrtTime(cue.end)}`);
    lines.push(`${cue.speaker}: ${cue.text}`);
    lines.push("");
  });
  return lines.join("\n");
}

// ── Export: WebVTT ────────────────────────────────────────────────────────────

/** Cue text may not hold markup characters, a blank line or an arrow. */
function vttText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .join("\n");
}

/** WebVTT subtitles with "You:" / "Them:" (or the speaker's name) in front of each line. */
export function exportToVTT(segments: TranscriptSegment[], startMs: number = 0, speakers?: SpeakerIdentity[]): string {
  const out: string[] = ["WEBVTT", ""];
  cuesOf(segments, startMs, speakers).forEach((cue, i) => {
    out.push(`${i + 1}`);
    out.push(`${msToVttTime(cue.start)} --> ${msToVttTime(cue.end)}`);
    out.push(vttText(`${cue.speaker}: ${cue.text}`));
    out.push("");
  });
  return out.join("\n");
}

// ── Export: JSON ──────────────────────────────────────────────────────────────

export function exportToJSON(meeting: Meeting): string {
  const data = {
    id: meeting.id,
    title: meeting.title,
    start_time: meeting.start_time,
    end_time: meeting.end_time,
    duration_seconds: meeting.duration_seconds,
    audio_mode: meeting.audio_mode,
    ai_scenario: meeting.ai_scenario,
    summary: meeting.summary ? stripThinkTags(meeting.summary) : meeting.summary,
    transcript: transcriptOf(meeting),
    ai_interactions: meeting.ai_interactions,
    speakers: meeting.speakers,
    action_items: meeting.action_items,
    bookmarks: meeting.bookmarks,
    topic_sections: meeting.topic_sections,
  };
  return JSON.stringify(data, null, 2);
}

// ── Export: Study Notes (Lecture scenario) ────────────────────────────────────

export function exportStudyNotes(meeting: Meeting): string {
  const startMs = meetingStartMs(meeting);
  let md = `# Study Notes — ${meeting.title}\n\n`;
  md += `**Date:** ${new Date(meeting.start_time).toLocaleString()}\n`;
  if (meeting.duration_seconds) {
    md += `**Duration:** ${formatDurationLong(meeting.duration_seconds * 1000)}\n`;
  }
  md += "\n";

  if (meeting.summary) {
    md += `## Key Takeaways\n\n${stripThinkTags(meeting.summary)}\n\n`;
  }

  if (meeting.topic_sections && meeting.topic_sections.length > 0) {
    md += `## Topics Covered\n\n`;
    const { chapters, outside } = lineGroups(timedLines(transcriptOf(meeting), startMs), meeting.topic_sections);
    const bullets = (lines: TimedLine[]) => {
      for (const { seg, rel } of lines) md += `- **[${formatTimestamp(rel)}]** ${effectiveText(seg)}\n`;
      md += "\n";
    };
    const other = (lines: TimedLine[]) => {
      if (lines.length === 0) return;
      md += `### Other Notes\n\n`;
      bullets(lines);
    };
    other(outside[0]);
    chapters.forEach(({ topic, lines }, i) => {
      md += `### ${topic.title}\n`;
      md += `*Starts at ${formatTimestamp(topic.start_ms)}*\n\n`;
      bullets(lines);
      other(outside[i + 1]);
    });
  } else if (transcriptOf(meeting).length > 0) {
    md += `## Notes\n\n`;
    for (const { seg, rel } of timedLines(transcriptOf(meeting), startMs)) {
      md += `- **[${formatTimestamp(rel)}]** ${effectiveText(seg)}\n`;
    }
    md += "\n";
  }

  if (meeting.action_items && meeting.action_items.length > 0) {
    md += `## Follow-Up Actions\n\n`;
    for (const item of meeting.action_items) {
      md += `- [${item.completed ? "x" : " "}] ${item.text}\n`;
    }
    md += "\n";
  }

  return md;
}

// ── Export: Meeting Minutes (Team Meeting scenario) ───────────────────────────

export function exportMeetingMinutes(meeting: Meeting): string {
  const startMs = meetingStartMs(meeting);
  const speakerMap = buildSpeakerMap(meeting.speakers);
  let md = `# Meeting Minutes — ${meeting.title}\n\n`;
  md += `**Date:** ${new Date(meeting.start_time).toLocaleString()}\n`;
  if (meeting.duration_seconds) {
    md += `**Duration:** ${formatDurationLong(meeting.duration_seconds * 1000)}\n`;
  }
  // A speaker whose lines were all given to others by hand did not speak any more: not an attendee.
  const emptied = speakersEmptiedByMoves(meeting.transcript ?? []);
  const attendees = (meeting.speakers ?? []).filter((s) => !emptied.has(s.id));
  if (attendees.length > 0) {
    md += `**Attendees:** ${attendees.map((s) => s.display_name).join(", ")}\n`;
  }
  md += "\n";

  if (meeting.summary) {
    md += `## Summary\n\n${stripThinkTags(meeting.summary)}\n\n`;
  }

  if (meeting.topic_sections && meeting.topic_sections.length > 0) {
    md += `## Agenda Items\n\n`;
    const { chapters, outside } = lineGroups(timedLines(transcriptOf(meeting), startMs), meeting.topic_sections);
    const paragraphs = (lines: TimedLine[]) => {
      for (const { seg, rel } of lines) {
        md += `**${resolveSpeaker(seg, speakerMap)}** *(${formatTimestamp(rel)})*: ${effectiveText(seg)}\n\n`;
      }
    };
    const other = (lines: TimedLine[]) => {
      if (lines.length === 0) return;
      md += `### Other Discussion\n\n`;
      paragraphs(lines);
    };
    other(outside[0]);
    chapters.forEach(({ topic, lines }, i) => {
      md += `### ${topic.title}\n\n`;
      paragraphs(lines);
      other(outside[i + 1]);
    });
  } else if (transcriptOf(meeting).length > 0) {
    md += `## Discussion\n\n`;
    for (const { seg, rel } of timedLines(transcriptOf(meeting), startMs)) {
      md += `**${resolveSpeaker(seg, speakerMap)}** *(${formatTimestamp(rel)})*: ${effectiveText(seg)}\n\n`;
    }
  }

  if (meeting.action_items && meeting.action_items.length > 0) {
    md += `## Action Items\n\n`;
    for (const item of meeting.action_items) {
      const assignee = meeting.speakers?.find((s) => s.id === item.assignee_speaker_id);
      md += `- [${item.completed ? "x" : " "}] ${item.text}`;
      if (assignee) md += ` *(${assignee.display_name})*`;
      md += "\n";
    }
    md += "\n";
  }

  return md;
}

// ── Scenario-specific export registry ────────────────────────────────────────

interface ScenarioExportFormat {
  /** The name of the format in the UI language (the menu item, the save dialog's filter and file name). The file's own text stays English, like every other export. */
  label: string;
  extension: string;
  fn: (meeting: Meeting) => string;
}

export function getScenarioExportFormat(scenario: AIScenario | undefined): ScenarioExportFormat | null {
  switch (scenario) {
    case "lecture":
      return { label: i18n.t("meeting:export.scenarioFormats.studyNotes"), extension: "md", fn: exportStudyNotes };
    case "team_meeting":
      return { label: i18n.t("meeting:export.scenarioFormats.meetingMinutes"), extension: "md", fn: exportMeetingMinutes };
    default:
      return null;
  }
}

// ── File save helper ─────────────────────────────────────────────────────────

interface SaveOptions {
  defaultName: string;
  extension: string;
  filterLabel: string;
  content: string;
  /** The meeting is kept out of AI: a file that lands in a library folder the AI chats read is saved only after the person says yes. */
  aiPrivate?: boolean;
}

export async function saveExportFile({ defaultName, extension, filterLabel, content, aiPrivate }: SaveOptions): Promise<boolean> {
  try {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const filePath = await save({
      defaultPath: `${safeFilename(defaultName)}.${extension}`,
      filters: [{ name: filterLabel, extensions: [extension] }],
    });
    if (!filePath) return false;
    if (aiPrivate) {
      const folder = libraryFolderOf(filePath, useSourcesStore.getState().config.notes_folders);
      if (folder && !(await usePrivateExportStore.getState().ask(folder.label))) return false;
    }
    const { writeTextFile } = await import("@tauri-apps/plugin-fs");
    await writeTextFile(filePath, content);
    showToast(i18n.t("app:export.done"), "success");
    return true;
  } catch (err) {
    console.error("[Export] Failed:", err);
    showToast(i18n.t("app:export.failed"), "error");
    return false;
  }
}

// ── Convenience wrappers ──────────────────────────────────────────────────────

export async function exportMeetingAsMarkdown(meeting: Meeting): Promise<boolean> {
  return saveExportFile({
    defaultName: meeting.title,
    extension: "md",
    filterLabel: "Markdown",
    content: exportToMarkdown(meeting),
    aiPrivate: meetingAiPrivateNow(meeting),
  });
}

export async function exportMeetingAsSRT(meeting: Meeting): Promise<boolean> {
  const startMs = meetingStartMs(meeting);
  return saveExportFile({
    defaultName: meeting.title,
    extension: "srt",
    filterLabel: i18n.t("meeting:export.formats.srt.label"),
    content: exportToSRT(transcriptOf(meeting), startMs, meeting.speakers),
    aiPrivate: meetingAiPrivateNow(meeting),
  });
}

export async function exportMeetingAsVTT(meeting: Meeting): Promise<boolean> {
  return saveExportFile({
    defaultName: meeting.title,
    extension: "vtt",
    filterLabel: i18n.t("meeting:export.formats.vtt.label"),
    content: exportToVTT(transcriptOf(meeting), meetingStartMs(meeting), meeting.speakers),
    aiPrivate: meetingAiPrivateNow(meeting),
  });
}

export async function exportMeetingAsJSON(meeting: Meeting): Promise<boolean> {
  return saveExportFile({
    defaultName: meeting.title,
    extension: "json",
    filterLabel: "JSON",
    content: exportToJSON(meeting),
    aiPrivate: meetingAiPrivateNow(meeting),
  });
}

export async function exportMeetingScenario(meeting: Meeting): Promise<boolean> {
  const fmt = getScenarioExportFormat(meeting.ai_scenario);
  if (!fmt) return false;
  return saveExportFile({
    defaultName: `${meeting.title} — ${fmt.label}`,
    extension: fmt.extension,
    filterLabel: fmt.label,
    content: fmt.fn(meeting),
    aiPrivate: meetingAiPrivateNow(meeting),
  });
}


// ── Automatic export ─────────────────────────────────────────────────────────

const AUTO_FORMATS: Record<AutoExportFormat, { extension: string; render: (m: Meeting) => string }> = {
  markdown: { extension: "md", render: exportToMarkdown },
  srt: { extension: "srt", render: (m) => exportToSRT(m.transcript, meetingStartMs(m), m.speakers) },
  vtt: { extension: "vtt", render: (m) => exportToVTT(m.transcript, meetingStartMs(m), m.speakers) },
  json: { extension: "json", render: exportToJSON },
};

export const AUTO_EXPORT_FORMAT_ORDER: AutoExportFormat[] = ["markdown", "srt", "vtt", "json"];

/**
 * File name (no extension) of an automatic export: "2026-11-30 1405 <title>", the
 * date and time the meeting started in local time, the title made safe for Windows.
 */
export function autoExportStem(meeting: Pick<Meeting, "title" | "start_time">): string {
  const d = new Date(meeting.start_time);
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = Number.isNaN(d.getTime())
    ? "meeting"
    : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}`;
  return `${stamp} ${safeFilename(meeting.title)}`.slice(0, 120).trim();
}

/** The formats the setting names, in a fixed order, without repeats or unknown ones. */
export function chosenAutoFormats(formats: readonly string[] | undefined): AutoExportFormat[] {
  return AUTO_EXPORT_FORMAT_ORDER.filter((f) => formats?.includes(f));
}

/**
 * Writes the meeting in each chosen format into the folder the backend keeps (config.folder only mirrors it; Rust reads its own and never
 * overwrites: a taken name gets " (2)"). One failing format does not stop the others.
 * Returns the paths written; `onFailure` hears each format that could not be written.
 */
export async function autoExportMeeting(
  meeting: Meeting,
  config: AutoExportConfig,
  onFailure?: (format: AutoExportFormat, err: unknown) => void,
): Promise<string[]> {
  const folder = config.folder.trim();
  if (!config.enabled || !folder) return [];
  const { writeExportFile } = await import("./ipc");
  const stem = autoExportStem(meeting);
  const written: string[] = [];
  for (const format of chosenAutoFormats(config.formats)) {
    const { extension, render } = AUTO_FORMATS[format];
    try {
      written.push(await writeExportFile(stem, extension, render(meeting)));
    } catch (err) {
      console.warn(`[autoExport] ${format} failed:`, err);
      onFailure?.(format, err);
    }
  }
  return written;
}
