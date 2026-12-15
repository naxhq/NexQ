// Review-only: runs the real app in a plain browser with the Tauri bridge answered by fixtures, so
// every screen can be screenshotted in the pseudo-locale (index.html?stub=1&lang=en-XA).
// Dev builds only: main.tsx loads this behind import.meta.env.DEV, so it never reaches a release.
//   &label=launcher|overlay   which window this page plays (default launcher)
//   &wizard=1                 first run not completed (the wizard shows)
//   &star=1                   five finished meetings, the last one just now (the star card)
//   &ctx=empty|folders|note|both|chat|chatfull   what the General workspace's library holds, for the Context graphic:
//                             nothing / folders and a tool / a pasted note / the note and the folders / those plus a chat
//                             (meetings sent as summaries, transcripts searched) / a chat whose whole workspace fits (meetings whole)
//   &them=pc|app|auto|mic     what Them listens to (Settings > Audio): sound from this PC, Chrome, the call app, a microphone
//   &you=mic2                 You on the USB microphone instead of the default one
//   &docs=1                   the clean profile for the user guide's Settings screenshots (see docsStub.ts)
//   window.__nexqEmit(event, payload)   deliver a Tauri event to the page's listeners

import { stubForgetEveryone, stubForgetPerson, stubListPeople, stubMergePeople, stubPersonMeetings, stubRenamePerson } from "./sweepPeople";
import { NOT_HANDLED, recognizeStoreDefaults, recognizeStub } from "./recognizeStub";
import { docsStoreDefaults, docsStub } from "./docsStub";

type Json = Record<string, unknown>;
type Internals = {
  invoke: (cmd: string, args?: Json) => Promise<unknown>;
  transformCallback: (cb: (e: unknown) => void) => number;
  unregisterCallback: (id: number) => void;
  convertFileSrc: (p: string) => string;
  metadata: unknown;
};

const MIN = 60_000;
const HOUR = 60 * MIN;

function iso(msAgo: number): string {
  return new Date(Date.now() - msAgo).toISOString();
}

export const SWEEP_MEETINGS = [
  { id: "m1", title: "Quarterly planning with the platform and design teams", start_time: iso(2 * HOUR), end_time: iso(HOUR), duration_seconds: 3600, segment_count: 84, has_summary: true, audio_mode: "online", ai_scenario: "team_meeting", workspace_id: "general", speaker_count: 4, keep_forever: true },
  { id: "m2", title: "Interview: senior backend engineer candidate", start_time: iso(26 * HOUR), end_time: iso(25 * HOUR), duration_seconds: 2700, segment_count: 61, has_summary: true, audio_mode: "online", ai_scenario: "interview", workspace_id: "w1", speaker_count: 2, ai_private: true },
  { id: "m3", title: "Lecture: distributed systems consensus protocols", start_time: iso(50 * HOUR), end_time: iso(49 * HOUR), duration_seconds: 5400, segment_count: 140, has_summary: false, audio_mode: "in_person", ai_scenario: "lecture", workspace_id: "general", speaker_count: 1 },
  { id: "m4", title: "Untitled meeting", start_time: iso(120 * HOUR), end_time: iso(119 * HOUR), duration_seconds: 900, segment_count: 12, has_summary: false, workspace_id: "general" },
];

const SPEAKERS = [
  { id: "you", display_name: "You", source: "fixed", color: "#4f8cff" },
  { id: "s1", display_name: "Alexandria Montgomery-Fitzgerald", source: "diarization", color: "#e0a030" },
  { id: "s2", display_name: "Speaker 2", source: "diarization", color: "#3fb68b" },
  { id: "s3", display_name: "Bartholomew", source: "fixed", color: "#d25a8f" },
];

const LINES = [
  ["you", "Thanks everyone for joining. Let's start with the roadmap for the next quarter and where we stand on the migration."],
  ["s1", "The migration is about seventy percent done, but the authentication service is blocking the rest of the work until security signs off."],
  ["s2", "I can take the review this week if somebody sends me the architecture document and the threat model that was drafted in September."],
  ["s3", "What about the pricing page experiment? Marketing is asking whether we can ship before the end of the month."],
  ["you", "Let's talk about it after the break. Can you summarise the open risks in two sentences?"],
  ["s1", "Two risks: the vendor contract renewal and the data residency requirement for customers in the European Union."],
];

export function sweepMeeting(id: string): Json {
  const base = SWEEP_MEETINGS.find((m) => m.id === id) ?? SWEEP_MEETINGS[0];
  const t0 = Date.parse(base.start_time);
  return {
    ...base,
    transcript: LINES.map(([speaker, text], i) => ({
      id: `seg${i}`, text, speaker: speaker === "you" ? "User" : "Them", speaker_id: speaker, timestamp_ms: t0 + i * 20_000, is_final: true, confidence: 0.95,
    })),
    ai_interactions: [],
    summary: base.has_summary ? "The team agreed to finish the authentication migration first.\n\n- Security review this week\n- Pricing experiment after the break\n- Contract renewal needs a decision" : null,
    config_snapshot: null,
    speakers: SPEAKERS,
    bookmarks: [{ id: "b1", timestamp: t0 + 40_000, label: "Pricing experiment question", segment_id: "seg3" }],
    topic_sections: [],
    action_items: [{ id: "a1", text: "Send the architecture document and the threat model to the reviewer", assignee: "Alexandria Montgomery-Fitzgerald", done: false, created_at: t0 }],
  };
}

// Settings > Audio: the ids are the device names, as the real backend sends them.
const SWEEP_INPUTS = [
  { id: "Microphone Array (Realtek(R) Audio)", name: "Microphone Array (Realtek(R) Audio)", is_input: true, is_default: true },
  { id: "Microphone (USB Audio Device)", name: "Microphone (USB Audio Device)", is_input: true, is_default: false },
  { id: "Headset Microphone (USB Headset)", name: "Headset Microphone (USB Headset)", is_input: true, is_default: false },
];
const SWEEP_OUTPUTS = [
  { id: "Speakers (Realtek(R) Audio)", name: "Speakers (Realtek(R) Audio)", is_input: false, is_default: true },
  { id: "Headphones (USB Headset)", name: "Headphones (USB Headset)", is_input: false, is_default: false },
  { id: "Digital Output (HDMI Display)", name: "Digital Output (HDMI Display)", is_input: false, is_default: false },
];
const SWEEP_APPS = [
  { exe: "zoom.exe", name: "Zoom", call_app: true, playing: false, icon: null },
  { exe: "chrome.exe", name: "Google Chrome", call_app: false, playing: true, icon: null },
  { exe: "msedge.exe", name: "Microsoft Edge", call_app: false, playing: false, icon: null },
  { exe: "spotify.exe", name: "Spotify", call_app: false, playing: true, icon: null },
];

const WORKSPACES = [
  { id: "general", name: "General", icon: null, color: null, description: "", include_general: false, keep_separate: false, default_scenario: null, is_default: true, pinned: false, archived: false, sort: 0, meeting_count: 3, chat_count: 0, item_count: 0, last_activity: Date.now() - HOUR, created_at: 1, updated_at: 1 },
  { id: "w1", name: "Engineering hiring pipeline and onboarding", icon: null, color: "teal", description: "Interviews, scorecards and the onboarding checklist for new engineers.", include_general: true, keep_separate: false, default_scenario: "interview", is_default: false, pinned: true, archived: false, sort: 1, meeting_count: 12, chat_count: 3, item_count: 5, last_activity: Date.now() - 3 * HOUR, created_at: 1, updated_at: 1 },
];

function mondayOf(weeksAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * weeksAgo);
  return d.toISOString().slice(0, 10);
}

function statsWeeks() {
  return Array.from({ length: 12 }, (_, i) => ({ week_start: mondayOf(11 - i), seconds: 3600 * ((i * 7) % 9 + 1), meetings: (i * 3) % 7 + 1 }));
}

function statsReport(scope: string, period: string) {
  const weeks = statsWeeks();
  return {
    scope, period, period_start: mondayOf(4), today: mondayOf(0), meetings: 42, seconds: 126_000, weeks,
    heatmap_from: mondayOf(11),
    days: weeks.map((w) => ({ date: w.week_start, seconds: w.seconds, meetings: w.meetings })),
    talk: { you_words: 41_200, them_words: 58_900, other_words: 3_100 },
    pace: weeks.map((w, i) => ({ week_start: w.week_start, wpm: 120 + i * 3, words: 2000 + i * 100 })),
    pace_wpm: 142,
    follow: { done: 17, open: 9 },
    recordings: { count: 31, bytes: 1_800_000_000 },
    them_pace: weeks.map((w, i) => ({ week_start: w.week_start, wpm: 130 + i * 2, words: 3000 + i * 100 })),
    them_pace_wpm: 151,
    talk_weeks: weeks.map((w, i) => ({ week_start: w.week_start, you_words: 3000 + i * 200, them_words: 4000 + i * 150 })),
    turns: { you_turns: 812, them_turns: 790, you_avg_seconds: 14, them_avg_seconds: 21, longest_you: { meeting_id: "m1", seconds: 184 } },
    when: [0, 1, 2, 3, 4].flatMap((weekday) => [9, 10, 14, 16].map((hour) => ({ weekday, hour, meetings: weekday + hour / 4, seconds: 3600 }))),
    length: { avg_seconds: 3000, median_seconds: 2700, longest_seconds: 7400, longest_meeting_id: "m3", buckets: { under_15: 5, from_15_to_30: 12, from_30_to_60: 18, over_60: 7 } },
    kinds: { online: 30, in_person: 9, imported: 3 },
  };
}

export const SWEEP_STORE: Record<string, unknown> = {
  theme: "dark",
  firstRunCompleted: true,
  llmProvider: "openai",
  llmModel: "gpt-4o",
  sttProvider: "deepgram",
  sttLanguage: "en-US",
  verifiedCloudProviders: ["openai", "deepgram"],
  autoSummaryNoticeShown: true,
};


// The library of the General workspace for `&ctx=...` (see the header). Without it: no items, one short instruction.
type CtxMode = "empty" | "folders" | "note" | "both" | "chat" | "chatfull";
const CTX_NOTE = { workspace_id: "general", kind: "document", ref_id: "n1", label: null, name: "Pricing notes", pinned: false, status: "ready", detail: "note", tokens: 640, added_at: 1 };
const CTX_FOLDERS = [
  { workspace_id: "general", kind: "folder", ref_id: "f1", label: null, name: "C:\\Work\\Contracts", pinned: false, status: "ready", detail: null, tokens: 1_200_000, added_at: 2 },
  { workspace_id: "general", kind: "folder", ref_id: "f2", label: null, name: "C:\\Work\\Research", pinned: false, status: "ready", detail: null, tokens: 48_000, added_at: 3 },
  { workspace_id: "general", kind: "server", ref_id: "s1", label: null, name: "Issue tracker", pinned: false, status: "ready", detail: null, tokens: null, added_at: 4 },
];
function ctxLibrary(mode: CtxMode | null): { items: unknown[]; instructions: string } {
  if (!mode) return { items: [], instructions: "Be concise." };
  const chat = mode === "chat" || mode === "chatfull";
  const note = mode === "note" || mode === "both" || chat;
  const folders = mode === "folders" || mode === "both" || chat;
  return { items: [...(note ? [CTX_NOTE] : []), ...(folders ? CTX_FOLDERS : [])], instructions: mode === "empty" || mode === "folders" ? "" : "Be concise." };
}
const CTX_CHAT = { id: "c1", workspace_id: "general", title: "Pricing question", provider: null, model: null, effort: null, depth: "balanced", include_meetings: true, condensed_upto: null, message_count: 2, created_at: 1, updated_at: 2 };
/** Fourteen meetings of the General workspace, newest first (the ten newest send a summary with every question). */
const CTX_MEETING_SIZES = [180, 150, 120, 90, 70, 60, 50, 40, 30, 28, 24];
function ctxMeetings() {
  return Array.from({ length: 14 }, (_, i) => ({
    id: `r${i + 1}`, title: `Weekly sync ${14 - i}`, start_time: iso((i + 1) * 24 * HOUR), end_time: iso((i + 1) * 24 * HOUR - HOUR), duration_seconds: 3600,
    segment_count: 50, has_summary: i % 2 === 0, workspace_id: "general",
  }));
}
function ctxReport(full: boolean) {
  const bar = (id: string, layer: string, title: string, tokens: number, relevance = 0.7) => ({ id, layer, title, tokens, relevance, pinned: false, included: true });
  const meetings = ctxMeetings();
  // Ladder: a summary of each of the ten newest meetings (a meeting that matched also carries its passages in the same bar).
  // Full: every transcript whole.
  const meetingBars = full
    ? meetings.slice(0, 4).map((m, i) => bar(`meeting:${m.id}`, "meetings", m.title, 900 - i * 120))
    : [...meetings.slice(0, 10).map((m, i) => bar(`meeting:${m.id}`, "meetings", m.title, CTX_MEETING_SIZES[i], 0.5)), bar("meeting:r13", "meetings", meetings[12].title, 420, 0.8)];
  const bars = [
    bar("instructions:workspace", "instructions", "Instructions", 3, 1),
    bar("document:n1", "documents", "Pricing notes", 640),
    bar("document:n2", "documents", "Hiring plan", 280),
    bar("document:n3", "documents", "Roadmap", 210),
    ...meetingBars,
    bar("folder:f1:contract.md", "folders", "contract.md", 900),
    bar("conversation:chat", "conversation", "Conversation", 360, 1),
  ];
  const used = bars.reduce((n, b) => n + b.tokens, 0) + 124;
  return {
    strategy: full ? "full" : "ladder", depth: "balanced", budget: 24_000, window: 128_000, used, omitted: 0, notices: [], estimate: false,
    bars,
    layers: [
      { layer: "meetings", available: full ? 3_400 : 347_000, sources: 14, searched: !full },
      { layer: "documents", available: 1_130, sources: 3, searched: false },
      ...(full ? [] : [{ layer: "folders", available: 1_248_000, sources: 638, searched: true }]),
    ],
    depth_budgets: { lean: 8_000, balanced: 24_000, deep: 80_000 },
  };
}

function handler(cmd: string, args: Json, state: { store: Record<string, unknown>; star: boolean; ctx: CtxMode | null }): unknown {
  // "Recognize people" (recognizeStub.ts): the fake job, the review and the people it names.
  const recognized = recognizeStub(cmd, args, new URLSearchParams(window.location.search), { emit: (e, p) => (window as unknown as { __nexqEmit?: (e: string, p: unknown) => void }).__nexqEmit?.(e, p) }, sweepMeeting);
  if (recognized !== NOT_HANDLED) return recognized;
  // &docs=1: the clean profile for the user guide's Settings screenshots (docsStub.ts).
  const docs = docsStub(cmd, args, new URLSearchParams(window.location.search));
  if (docs !== NOT_HANDLED) return docs;
  switch (cmd) {
    case "plugin:store|load":
      return 1;
    case "plugin:store|get": {
      const key = args.key as string;
      return [state.store[key], key in state.store];
    }
    case "plugin:store|set":
      state.store[args.key as string] = args.value;
      return null;
    case "plugin:store|has":
      return (args.key as string) in state.store;
    case "plugin:store|keys":
      return Object.keys(state.store);
    case "list_meetings":
      // &star=1: a fifth meeting that ended a moment ago, which is what makes the star card appear.
      return JSON.stringify(state.star ? [{ ...SWEEP_MEETINGS[3], id: "m5", title: "Standup", start_time: iso(10 * MIN), end_time: iso(30_000), duration_seconds: 570 }, ...SWEEP_MEETINGS] : SWEEP_MEETINGS);
    case "search_meetings":
      return JSON.stringify(SWEEP_MEETINGS);
    case "get_meeting":
      return JSON.stringify(sweepMeeting(args.meetingId as string));
    case "list_people":
      return stubListPeople();
    case "list_person_meetings":
      return stubPersonMeetings(args.personId as string);
    case "rename_person":
      return stubRenamePerson(args.personId as string, args.name as string);
    case "merge_people":
      return stubMergePeople(args.from as string, args.into as string);
    case "forget_person":
      return stubForgetPerson(args.personId as string);
    case "forget_everyone":
      return stubForgetEveryone();
    case "list_workspaces":
      return WORKSPACES;
    case "get_workspaces_status":
      return { available: true, error: null, db: null };
    case "get_workspace":
      return { ...(WORKSPACES.find((w) => w.id === args.id) ?? WORKSPACES[1]), ...(args.id === "general" || !args.id ? ctxLibrary(state.ctx) : { items: [], instructions: "Be concise." }), memory: [] };
    case "list_workspace_chats":
      return state.ctx === "chat" || state.ctx === "chatfull" ? [CTX_CHAT] : [];
    case "list_workspace_messages":
      return state.ctx === "chat" || state.ctx === "chatfull"
        ? [
            { id: 1, chat_id: "c1", role: "user", content: "What did we agree on pricing?", model: null, citations: [], context: null, input_tokens: 0, output_tokens: 0, created_at: 1 },
            { id: 2, chat_id: "c1", role: "assistant", content: "The team agreed to keep the current tiers.", model: "gpt-4o", citations: [], context: ctxReport(state.ctx === "chatfull"), input_tokens: 3_050, output_tokens: 20, created_at: 2 },
          ]
        : [];
    case "preview_chat_context":
      return ctxReport(state.ctx === "chatfull");
    case "get_context_budget":
      return { depth: "balanced", budget: 24_000, window: 128_000 };
    case "list_workspace_meetings":
      return state.ctx === "chat" || state.ctx === "chatfull" ? { meetings: ctxMeetings(), total: 14 } : { meetings: SWEEP_MEETINGS.slice(0, 3), total: 3 };
    case "count_unfiled_meetings":
      return 0;
    case "get_next_calendar_event":
      return { id: "ev1", title: "Weekly product and engineering synchronisation", start: iso(-20 * MIN), end: iso(-80 * MIN), in_progress: false, has_join: true, join_app: "zoom", join_app_name: "Zoom" };
    case "get_calendar_status":
      return { feeds: [{ slot: 0, masked: "https://calendar.example.com/ical/…/basic.ics", last_read: Date.now() - 5 * MIN, error: null, count: 14 }] };
    case "get_stats_line":
      return { meetings: 4, seconds: 32_400, open_items: 3, any: true, weeks: statsWeeks() };
    case "get_meeting_stats":
      return statsReport(args.scope as string, args.period as string);
    case "get_pending_update":
      return null;
    case "list_audio_devices":
      return JSON.stringify({ inputs: SWEEP_INPUTS, outputs: SWEEP_OUTPUTS });
    case "get_per_app_support":
      return { supported: true, reason: null };
    case "list_local_stt_engines":
      return "[]";
    case "get_mcp_status":
      return {
        enabled: true, workspace_ids: [], exe_path: "C:\\Program Files\\NexQ\\nexq.exe", config_json: "{}",
        apps: [
          { id: "claude_desktop", name: "Claude Desktop", path: "C:\\Users\\x\\AppData\\Roaming\\Claude\\claude_desktop_config.json", file_exists: true, state: "not_installed", method: "file", problem: null, problem_kind: null },
          { id: "claude_code", name: "Claude Code", path: "C:\\Users\\x\\.claude.json", file_exists: true, state: "installed", method: "cli", problem: null, problem_kind: null },
        ],
      };
    case "list_audio_apps":
      return SWEEP_APPS;
    case "get_audio_sessions":
      return [];
    default:
      if (/^plugin:event\|listen/.test(cmd)) return 0;
      if (/^plugin:event\|/.test(cmd)) return null;
      if (/^plugin:(window|webview|app|path|os|resources)\|/.test(cmd)) return null;
      if (/^(list_|get_.*s$)/.test(cmd)) return [];
      return null;
  }
}

export function installSweepStub(): void {
  const w = window as unknown as Record<string, unknown> & { __TAURI_INTERNALS__?: Internals };
  if (w.__TAURI_INTERNALS__) return;
  const params = new URLSearchParams(window.location.search);
  const label = params.get("label") ?? "launcher";
  const ctx = params.get("ctx");
  const state = { store: { ...SWEEP_STORE } as Record<string, unknown>, star: params.get("star") === "1", ctx: (["empty", "folders", "note", "both", "chat", "chatfull"].includes(ctx ?? "") ? ctx : null) as CtxMode | null };
  Object.assign(state.store, recognizeStoreDefaults(params), docsStoreDefaults(params));
  if (params.get("wizard") === "1") state.store.firstRunCompleted = false;
  const them = params.get("them");
  if (them || params.get("you")) {
    const youMic = params.get("you") === "mic2" ? SWEEP_INPUTS[1].id : "default";
    const themMic = them === "mic" ? SWEEP_INPUTS[2].id : "default";
    state.store.meetingAudioConfig = {
      you: { role: "You", device_id: youMic, is_input_device: true, stt_provider: "deepgram" },
      them: { role: "Them", device_id: themMic, is_input_device: them === "mic", stt_provider: "deepgram" },
      recording_enabled: false,
      preset_name: null,
    };
    if (them === "app") state.store.themAudioSource = { mode: "app", exe: "chrome.exe", name: "Google Chrome" };
    if (them === "auto") state.store.themAudioSource = { mode: "call_app_auto" };
  }
  let cb = 0;
  const callbacks = new Map<number, (e: unknown) => void>();
  const listeners = new Map<string, Array<{ id: number; handler: number }>>();
  let nextEventId = 1;
  w.isTauri = true;
  w.__TAURI_INTERNALS__ = {
    invoke: async (cmd, args = {}) => {
      if (cmd === "plugin:event|listen") {
        const ev = args.event as string;
        const list = listeners.get(ev) ?? [];
        const id = nextEventId++;
        list.push({ id, handler: args.handler as number });
        listeners.set(ev, list);
        return id;
      }
      if (cmd === "plugin:event|unlisten") {
        const ev = args.event as string;
        listeners.set(ev, (listeners.get(ev) ?? []).filter((l) => l.id !== args.eventId));
        return null;
      }
      return handler(cmd, args, state);
    },
    transformCallback: (fn) => {
      const id = ++cb;
      callbacks.set(id, fn);
      return id;
    },
    unregisterCallback: (id) => {
      callbacks.delete(id);
    },
    convertFileSrc: (p) => p,
    metadata: { currentWindow: { label }, currentWebview: { label, windowLabel: label } },
  };
  w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  w.__nexqEmit = (event: string, payload: unknown) => {
    for (const l of listeners.get(event) ?? []) callbacks.get(l.handler)?.({ event, id: l.id, payload });
  };
  w.__nexqStore = state.store;
  // Settings > Audio: live meters, so the screenshots show the bars moving (device_levels, app_levels).
  let tick = 0;
  window.setInterval(() => {
    tick += 1;
    const wave = (phase: number, gain: number) => Math.max(0, Math.sin(tick / 6 + phase)) * gain;
    (w.__nexqEmit as (e: string, p: unknown) => void)(
      "device_levels",
      [...SWEEP_INPUTS, ...SWEEP_OUTPUTS].map((d, i) => ({ device_id: d.id, level: wave(i, d.is_input ? 0.25 : 0.12) })),
    );
    (w.__nexqEmit as (e: string, p: unknown) => void)(
      "app_levels",
      [{ exe: "chrome.exe", level: wave(1, 0.2) }, { exe: "spotify.exe", level: wave(3, 0.3) }, { exe: "zoom.exe", level: 0 }],
    );
  }, 100);
}
