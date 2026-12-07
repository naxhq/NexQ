// Review-only: the "Recognize people" flow for the browser stub (index.html?stub=1, see sweepStub.ts).
// Meeting m1 gets eleven speakers (ten voices and You) and a recording; "Recognize people" runs a fake job that moves
// through "Separating voices", "Reading voices 4/10" and "Matching" over a few seconds, then reports the review.
// The review has every status: clear matches, a close call, new voices (one named Lucia, who is also a known person),
// two voices that sound alike, a voice with too little speech, confirmed speakers and You.
//   &memory=0          "Recognize people I've named" is off in Settings
//   &rec=0             the meeting has no recording
//   &recognize=fail    the run fails while reading voices (Retry starts it again)
//   &recognize=slow    each step takes three times as long
//   &many=1            the review has 33 speakers of every status (scrolling, sticky header and footer, long names)
// Dev builds only: main.tsx loads sweepInstall behind import.meta.env.DEV, so none of this reaches a release.

type Json = Record<string, unknown>;
export const NOT_HANDLED = Symbol("not handled");

const MIN = 60_000;
const MEETING_ID = "m1";

interface Voice {
  tag: string;
  /** What the speaker is called before the review. */
  name: string;
  color: string;
  talkMin: number;
  words: number;
}

const VOICES: Voice[] = [
  { tag: "S1", name: "Speaker 1", color: "#4a6cf7", talkMin: 11.4, words: 1480 },
  { tag: "S2", name: "Speaker 2", color: "#a855f7", talkMin: 9.8, words: 1290 },
  { tag: "S3", name: "Bartholomew", color: "#22c55e", talkMin: 8.6, words: 1110 },
  { tag: "S4", name: "Speaker 4", color: "#f59e0b", talkMin: 7.1, words: 940 },
  { tag: "S5", name: "Lucia", color: "#ef4444", talkMin: 6.3, words: 820 },
  { tag: "S6", name: "Speaker 6", color: "#06b6d4", talkMin: 5.2, words: 690 },
  { tag: "S7", name: "Speaker 7", color: "#f97316", talkMin: 4.4, words: 560 },
  { tag: "S8", name: "Speaker 8", color: "#ec4899", talkMin: 3.1, words: 410 },
  { tag: "S9", name: "Speaker 9", color: "#84cc16", talkMin: 0.4, words: 40 },
  { tag: "S10", name: "Alexandria Montgomery-Fitzgerald", color: "#14b8a6", talkMin: 2.2, words: 300 },
];

const PEOPLE = [
  { id: "p-you", name: "You", color: "#4f8cff", is_self: true, suffix: null, meetings: 41, last_heard: "2026-12-05T10:00:00Z", positive_prints: 8, seconds: 5400 },
  { id: "p-aaron", name: "Aaron Fischer", color: "#6366f1", is_self: false, suffix: null, meetings: 3, last_heard: "2026-11-20T10:00:00Z", positive_prints: 2, seconds: 300 },
  { id: "p-alexandria", name: "Alexandria Montgomery-Fitzgerald", color: "#14b8a6", is_self: false, suffix: null, meetings: 12, last_heard: "2026-12-02T10:00:00Z", positive_prints: 6, seconds: 2100 },
  { id: "p-bart", name: "Bartholomew", color: "#22c55e", is_self: false, suffix: null, meetings: 9, last_heard: "2026-12-04T10:00:00Z", positive_prints: 5, seconds: 1800 },
  { id: "p-elena", name: "Elena Petrova", color: "#f59e0b", is_self: false, suffix: null, meetings: 7, last_heard: "2026-11-28T10:00:00Z", positive_prints: 4, seconds: 1400 },
  { id: "p-hannah", name: "Hannah Brooks", color: "#e11d48", is_self: false, suffix: null, meetings: 5, last_heard: "2026-11-25T10:00:00Z", positive_prints: 3, seconds: 900 },
  { id: "p-jonas", name: "Jonas Weber", color: "#0ea5e9", is_self: false, suffix: null, meetings: 14, last_heard: "2026-12-03T10:00:00Z", positive_prints: 7, seconds: 2600 },
  { id: "p-lucia", name: "Lucia Dettori", color: "#ef4444", is_self: false, suffix: null, meetings: 6, last_heard: "2026-12-01T10:00:00Z", positive_prints: 4, seconds: 1200 },
  { id: "p-marcus", name: "Marcus Reed", color: "#4a6cf7", is_self: false, suffix: null, meetings: 18, last_heard: "2026-12-05T10:00:00Z", positive_prints: 8, seconds: 3300 },
  { id: "p-priya", name: "Priya Natarajan", color: "#a855f7", is_self: false, suffix: null, meetings: 11, last_heard: "2026-12-04T10:00:00Z", positive_prints: 6, seconds: 2000 },
  { id: "p-tom", name: "Tom Okafor", color: "#f97316", is_self: false, suffix: null, meetings: 8, last_heard: "2026-11-30T10:00:00Z", positive_prints: 5, seconds: 1500 },
  { id: "p-zoe", name: "Zoe Lindqvist", color: "#10b981", is_self: false, suffix: null, meetings: 2, last_heard: "2026-11-10T10:00:00Z", positive_prints: 1, seconds: 120 },
];

const person = (id: string) => PEOPLE.find((p) => p.id === id)!;
const cand = (id: string, pct: number) => {
  const p = person(id);
  return { person_id: id, name: p.name, label: p.name, color: p.color, score: 0.3 + (pct / 100) * 0.6, pct };
};

function speakerRow(v: Voice, over: Json): Json {
  return {
    speaker_id: `them:${v.tag}`, label: v.name, color: v.color, talk_ms: Math.round(v.talkMin * MIN), person_id: null, status: "none",
    reason: null, candidates: [], name_matches: [], clip: { start_ms: 60_000 + Number(v.tag.slice(1)) * 90_000, end_ms: 66_000 + Number(v.tag.slice(1)) * 90_000 }, ...over,
  };
}

/** Twenty-two more speakers, of every status, some with very long names (the `many` flag). */
function manyMore(): Json[] {
  const people = ["p-marcus", "p-priya", "p-elena", "p-hannah", "p-tom"];
  const names = ["Speaker", "Christopher van der Westhuizen-Oyelaran", "Speaker", "Dr. Maria Fernanda Gonzalez-Villanueva", "Speaker"];
  const rows: Json[] = [];
  for (let k = 11; k <= 32; k++) {
    const pick = names[k % names.length];
    const voice: Voice = { tag: `S${k}`, name: pick === "Speaker" ? `Speaker ${k}` : pick, color: `hsl(${(k * 47) % 360} 70% 55%)`, talkMin: Math.max(0.3, 2 - k * 0.05), words: 60 };
    const person = people[k % people.length];
    switch (k % 6) {
      case 0: rows.push(speakerRow(voice, { status: "clear", candidates: [cand(person, 70 + (k % 25))] })); break;
      case 1: rows.push(speakerRow(voice, { status: "close", candidates: [cand(person, 80), cand(people[(k + 1) % people.length], 77)] })); break;
      case 2: rows.push(speakerRow(voice, { status: "none" })); break;
      case 3: rows.push(speakerRow(voice, { status: "no_voice", clip: null, reason: { code: "speakers.noVoice.tooLittle", params: { seconds: 3 } } })); break;
      case 4: rows.push(speakerRow(voice, { status: "confirmed", person_id: person, candidates: [cand(person, 92)] })); break;
      default: rows.push(speakerRow(voice, { status: "clear", candidates: [cand(person, 88)] }));
    }
  }
  return rows;
}

function review(): Json {
  const v = (tag: string) => VOICES.find((x) => x.tag === tag)!;
  const speakers: Json[] = [
    speakerRow(v("S1"), { status: "clear", candidates: [cand("p-marcus", 94)] }),
    speakerRow(v("S2"), { status: "clear", candidates: [cand("p-priya", 91)] }),
    speakerRow(v("S3"), { status: "confirmed", person_id: "p-bart", candidates: [cand("p-bart", 96)] }),
    speakerRow(v("S4"), { status: "close", candidates: [cand("p-elena", 84), cand("p-hannah", 81)] }),
    speakerRow(v("S5"), { status: "none", name_matches: [{ person_id: "p-lucia", label: "Lucia Dettori", pct: 62 }] }),
    speakerRow(v("S6"), { status: "none" }),
    speakerRow(v("S7"), { status: "clear", candidates: [cand("p-tom", 79)] }),
    speakerRow(v("S8"), { status: "clear", candidates: [cand("p-tom", 77)] }),
    speakerRow(v("S9"), { status: "no_voice", clip: null, reason: { code: "speakers.noVoice.tooLittle", params: { seconds: 4 } } }),
    speakerRow(v("S10"), { status: "confirmed", person_id: "p-alexandria", candidates: [cand("p-alexandria", 89)] }),
    { speaker_id: "you", label: "You", color: "#4f8cff", talk_ms: Math.round(5.9 * MIN), person_id: "p-you", status: "you", reason: null, candidates: [], name_matches: [], clip: { start_ms: 30_000, end_ms: 36_000 } },
  ];
  if (new URLSearchParams(window.location.search).get("many") === "1") speakers.push(...manyMore());
  speakers.sort((a, b) => (b.talk_ms as number) - (a.talk_ms as number));
  return { meeting_id: MEETING_ID, speakers, same_voice: [{ a: "them:S7", b: "them:S8", score: 0.83 }] };
}

// -- the fake meeting ---------------------------------------------------------------------------------------------

interface Names {
  /** speaker id -> name shown now */
  names: Record<string, string>;
  /** speaker id -> person id */
  persons: Record<string, string>;
  /** merged speaker id -> the speaker its lines moved to */
  merged: Record<string, string>;
}

function initialNames(): Names {
  const names: Record<string, string> = {};
  for (const v of VOICES) names[`them:${v.tag}`] = v.name;
  return { names, persons: { "them:S3": "p-bart", "them:S10": "p-alexandria", you: "p-you" }, merged: {} };
}

let current: Names = initialNames();
let nameSeq = 0;
const undoStack = new Map<string, Names>();
let customPeople: typeof PEOPLE = [];

function allPeople() {
  return [...PEOPLE, ...customPeople];
}

function stubMeeting(base: Json): Json {
  const t0 = Date.parse(base.start_time as string);
  const lines: Json[] = [];
  let i = 0;
  const say = (speakerKey: string, text: string) => {
    const target = current.merged[speakerKey] ?? speakerKey;
    const tag = target.startsWith("them:") ? target.slice(5) : undefined;
    lines.push({
      id: `seg${i}`, text, speaker: tag ? "Them" : "User", speaker_id: tag ? "them" : "you", ...(tag ? { speaker_tag: tag } : {}),
      timestamp_ms: t0 + i * 20_000, is_final: true, confidence: 0.95,
    });
    i += 1;
  };
  const texts = [
    "Thanks everyone for joining. Let's start with the roadmap for the next quarter.",
    "The migration is about seventy percent done, but authentication is blocking the rest.",
    "I can take the security review this week if someone sends me the architecture document.",
    "What about the pricing page experiment? Marketing wants to ship before the end of the month.",
    "Two risks: the vendor contract renewal and data residency for customers in the European Union.",
  ];
  VOICES.forEach((v, n) => say(`them:${v.tag}`, texts[n % texts.length]));
  say("you", "Let's talk about it after the break.");
  const speakers = [
    { id: "you", display_name: "You", source: "fixed", color: "#4f8cff", stats: { segment_count: 12, word_count: 880, talk_time_ms: 5.9 * MIN, last_spoke_ms: 0 } },
    ...VOICES.filter((v) => !current.merged[`them:${v.tag}`]).map((v) => ({
      id: `them:${v.tag}`, display_name: current.names[`them:${v.tag}`] ?? v.name, source: "remote_tag", color: v.color,
      stats: { segment_count: Math.round(v.words / 40), word_count: v.words, talk_time_ms: v.talkMin * MIN, last_spoke_ms: 0 },
    })),
  ];
  return { ...base, speaker_count: speakers.length, transcript: lines, speakers };
}

// -- the fake job -------------------------------------------------------------------------------------------------

interface Emitter {
  emit: (event: string, payload: unknown) => void;
}

let timers: number[] = [];
let jobSeq = 0;

function jobView(id: string, over: Json): Json {
  return {
    id, kind: "speakers", meeting_id: MEETING_ID, status: "running", progress: 0, provider: "speaker_model", error: null,
    created_at: "2026-12-07T10:00:00Z", updated_at: "2026-12-07T10:00:00Z", phase: null, waiting: null, title: "Quarterly planning with the platform and design teams",
    local: true, workspace_id: "general", recognize: true, step: null, ...over,
  };
}

function runJob(job: string, mode: string | null, bus: Emitter) {
  const slow = mode === "slow" ? 3 : 1;
  const reads = VOICES.length;
  const plan: Array<{ at: number; payload: Json }> = [{ at: 400, payload: { progress: 0.06, step: { code: "separate" } } }, { at: 1500, payload: { progress: 0.16, step: { code: "separate" } } }];
  for (let n = 0; n <= reads; n++) {
    plan.push({ at: 1800 + n * 420, payload: { progress: 0.18 + (n / reads) * 0.66, step: { code: "read", done: n, total: reads } } });
  }
  const readsEnd = 1800 + reads * 420;
  if (mode === "fail") {
    plan.splice(0, plan.length, ...plan.filter((p) => p.at <= 1800 + 3 * 420));
    plan.push({ at: 1800 + 4 * 420, payload: { status: "failed", error: "The speaker model could not be loaded. Check that it is downloaded in Settings > Speakers & People.", step: null } });
  } else {
    plan.push({ at: readsEnd + 300, payload: { progress: 0.92, step: { code: "match" } } });
    plan.push({ at: readsEnd + 1100, payload: { status: "done", progress: 1, step: null } });
  }
  for (const item of plan) {
    timers.push(
      window.setTimeout(() => {
        bus.emit("job_progress", jobView(job, item.payload));
        if (item.payload.status === "done") {
          bus.emit("speakers_found", { meeting_id: MEETING_ID, title: "Quarterly planning with the platform and design teams", kind: "voices", speakers: 11, lines: 0, version_id: null, active: false, recognize: true, review_ready: true });
        }
      }, item.at * slow),
    );
  }
}

/** The speakers setting and anything else the store has to hold for the flow. */
export function recognizeStoreDefaults(params: URLSearchParams): Record<string, unknown> {
  return { speakers: { enabled: true, localOnly: true, recognizePeople: params.get("memory") !== "0" } };
}

/** A short quiet tone as a data address, so the sample buttons have something to play in the browser. */
function toneUrl(): string {
  const rate = 8000;
  const seconds = 2;
  const n = rate * seconds;
  const bytes = new Uint8Array(44 + n);
  const view = new DataView(bytes.buffer);
  const write = (at: number, text: string) => [...text].forEach((c, k) => view.setUint8(at + k, c.charCodeAt(0)));
  write(0, "RIFF"); view.setUint32(4, 36 + n, true); write(8, "WAVE"); write(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  write(36, "data"); view.setUint32(40, n, true);
  for (let k = 0; k < n; k++) bytes[44 + k] = 128 + Math.round(Math.sin((k / rate) * 2 * Math.PI * 220) * 10);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return `data:audio/wav;base64,${btoa(binary)}`;
}

/** Answers the commands of the flow; anything else is left to the caller (`NOT_HANDLED`). */
export function recognizeStub(cmd: string, args: Json, params: URLSearchParams, bus: Emitter, baseMeeting: (id: string) => Json): unknown {
  const mode = params.get("recognize");
  switch (cmd) {
    case "get_meeting":
      return args.meetingId === MEETING_ID ? JSON.stringify(stubMeeting(baseMeeting(MEETING_ID))) : NOT_HANDLED;
    case "get_recording_info":
      return args.meetingId === MEETING_ID && params.get("rec") !== "0"
        ? { path: toneUrl(), size_bytes: 16_000, duration_ms: 3_600_000, waveform_path: "", offset_ms: 0, waveform_data: null, layout: "mixed" }
        : null;
    case "get_recognize_info":
      return params.get("rec") === "0" && args.meetingId === MEETING_ID
        ? { available: false, reason: "This meeting has no recording, so there are no voices to compare.", reason_code: null, reason_params: null, mode: "recognize", running_job: null }
        : { available: true, reason: null, mode: "recognize", running_job: null };
    case "list_people":
      return allPeople();
    case "get_meeting_people":
      return Object.entries(current.persons).map(([speaker_id, id]) => {
        const p = allPeople().find((x) => x.id === id) ?? PEOPLE[0];
        return { speaker_id, person: { id: p.id, name: p.name, color: p.color, is_self: p.is_self }, suggested: null, match_score: 0.9, pending: [] };
      });
    case "start_recognize_people": {
      timers.forEach((t) => window.clearTimeout(t));
      timers = [];
      const id = `job-${++jobSeq}`;
      runJob(id, mode, bus);
      return jobView(id, { status: "running", progress: 0.02, step: { code: "separate" } });
    }
    case "cancel_job":
      timers.forEach((t) => window.clearTimeout(t));
      timers = [];
      bus.emit("job_progress", jobView(String(args.jobId), { status: "cancelled" }));
      return true;
    case "retry_job": {
      const id = `job-${++jobSeq}`;
      runJob(id, null, bus);
      bus.emit("job_progress", jobView(id, { status: "running", progress: 0.02, step: { code: "separate" } }));
      return true;
    }
    case "dismiss_job":
      bus.emit("job_progress", jobView(String(args.jobId), { status: "cancelled" }));
      return true;
    case "get_recognize_review":
      return review();
    case "apply_recognize_review": {
      const undoId = `undo-${++nameSeq}`;
      undoStack.set(undoId, JSON.parse(JSON.stringify(current)) as Names);
      const people = JSON.parse(JSON.stringify(customPeople)) as typeof PEOPLE;
      undoStack.set(`${undoId}:people`, people as unknown as Names);
      let renamed = 0, created = 0, merged = 0;
      for (const d of args.decisions as Array<Json>) {
        const id = d.speaker_id as string;
        if (d.action === "person") {
          const p = allPeople().find((x) => x.id === d.person_id);
          if (p) { current.names[id] = p.name; current.persons[id] = p.id; renamed += 1; }
        } else if (d.action === "new") {
          const pid = `p-new-${nameSeq}-${created}`;
          customPeople.push({ id: pid, name: String(d.name), color: "#64748b", is_self: false, suffix: null, meetings: 1, last_heard: "2026-12-07T10:00:00Z", positive_prints: 1, seconds: 60 });
          current.names[id] = String(d.name); current.persons[id] = pid; renamed += 1; created += 1;
        } else if (d.action === "merge_speaker") {
          current.merged[id] = String(d.into_speaker_id); merged += 1;
        }
      }
      window.setTimeout(() => bus.emit("meeting_speakers_updated", { meeting_id: MEETING_ID }), 50);
      return { undo_id: undoId, renamed, created, learned: renamed, merged };
    }
    case "undo_recognize_people": {
      const before = undoStack.get(String(args.undoId));
      if (!before) return false;
      current = before;
      customPeople = (undoStack.get(`${String(args.undoId)}:people`) as unknown as typeof PEOPLE) ?? [];
      window.setTimeout(() => bus.emit("meeting_speakers_updated", { meeting_id: MEETING_ID }), 50);
      return true;
    }
    default:
      return NOT_HANDLED;
  }
}
