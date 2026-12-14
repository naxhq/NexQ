// Sample call shown in the overlay recreation. Everything on screen is written once and used by
// the live overlay (Overlay.astro) and the static beat frames (BeatFrame.astro).
// It is a made-up conversation (labelled "Sample conversation" on the page). The UI around it mirrors
// the app: src/overlay/OverlayView.tsx, TranscriptLine.tsx, QuestionDetector.tsx, ModeButtons.tsx.
//
// The words are in the dictionary (i18n/en-parts/overlay.ts and the other languages' files). This file keeps
// the structure that is the same in every language: who speaks, when (the stamps), how long an answer takes,
// and the service names. `buildContent(t.overlay, lang)` puts the two together.
import type { Dict } from '../../i18n/types';

export type Speaker = 'you' | 'them';

export interface Line {
  who: Speaker;
  /** Meeting time, shown the way TranscriptLine does (m:ss). */
  ts: string;
  text: string;
  /** Language of `text` when it is not the page's language (sets `lang` on the text element). */
  lang?: string;
  /** Amber translation under the line (TranscriptLine.tsx L48, #fbbf24). */
  tr?: string;
  /** Hero only: playhead range (0..1) in which the words arrive. */
  from?: number;
  to?: number;
}

type OverlayDict = Dict['overlay'];

// Hero opening (00:00 to 00:38). Only the words live in the dictionary: when each line starts and ends is read
// from the release wave's phrases at build time (planHero), so the colours fall on real phrases.
export const HERO_SECONDS = 38;
const HERO_WHO: Speaker[] = ['them', 'you', 'them'];

// Meeting stamps of the lines, in the order of the dictionary's `convo` keys.
const STAMPS = {
  a: ['1:49', '1:57', '2:04'],
  b: ['4:19', '4:26', '4:34'],
  cReply: '5:01',
  d: ['7:46', '7:53', '8:00'],
  eReply: '8:13',
} as const;

/** "0.7 s", "1:05": the app's formatDuration (src/overlay/responseFormat.ts L4-9). `sec` is the dictionary's `seconds` ("{n} s"). */
export function formatDuration(ms: number, sec = '{n} s', lang = 'en'): string {
  const safe = Math.max(0, ms);
  if (safe < 60_000) {
    const n = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.round(safe / 100) / 10);
    return sec.replace('{n}', n);
  }
  const secs = Math.floor(safe / 1000);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

/**
 * The one timing of an answer, in milliseconds. Every place that shows it (the live counter, the answer's header, the
 * no-JS markup, After the call) reads these numbers, and callDemo.ts paces the run from them:
 *   sending until `sendMs`, waiting until `firstMs` (or until the thinking starts), thinking for `thinkMs` and ending at
 *   `firstMs` (Deep tier only), then writing from `firstMs` until `totalMs`, where the stream ends.
 */
export interface Timing {
  totalMs: number;
  firstMs: number;
  /** Deep tier only (Recap): how long "Thinking…" lasts before the first words. */
  thinkMs?: number;
}
/** Sending ends here for every answer (ms). */
export const SEND_MS = 200;

// Answers: the numbers every place prints for that answer. Fast tier (Haiku, thinking off) answers are quick; Recap runs
// on the Deep tier (Sonnet, thinking on), so it thinks first and takes longer (docs/user-guide/claude-subscription.md L22-26).
const TIMINGS = {
  Assist: { totalMs: 1400, firstMs: 700 },
  WhatToSay: { totalMs: 1000, firstMs: 500 },
  Shorten: { totalMs: 900, firstMs: 500 },
  FollowUp: { totalMs: 1000, firstMs: 500 },
  Recap: { totalMs: 3200, firstMs: 2100, thinkMs: 1400 },
  D: { totalMs: 4100, firstMs: 2300 },
} as const satisfies Record<string, Timing>;

// Actions, in the order of the app's buttons (src/stores/aiActionsStore.ts L96-141, src/overlay/ModeButtons.tsx L29-48).
// `name` is the full action name for prose and screen readers; `label` is what the button shows.
const MODE_DEFS = [
  { mode: 'Assist', icon: 'sparkles', key: 'Space' },
  { mode: 'WhatToSay', icon: 'message', key: '1' },
  { mode: 'Shorten', icon: 'scissors', key: '2' },
  { mode: 'FollowUp', icon: 'corner', key: '3' },
  { mode: 'Recap', icon: 'list', key: '4' },
  { mode: 'AskQuestion', icon: 'help', key: '5' },
] as const;
type ModeName = (typeof MODE_DEFS)[number]['mode'];
/** The mode ids, in button order (the same in every language). Structure only: callDemo.ts reads it. */
export const MODES_ORDER: ModeName[] = MODE_DEFS.map((m) => m.mode);

/** Service names are product names, the same in every language. */
const SERVICES = { ai: 'Claude', model: 'Haiku', stt: 'Deepgram' } as const;

export interface Answer extends Timing {
  label: string;
  text: string;
  timing: string;
}

/** Everything the overlay shows, in the language of `o` (the dictionary's `overlay`). */
export function buildContent(o: OverlayDict, lang = 'en') {
  const cv = o.convo;
  const sec = o.seconds;
  const fd = (ms: number) => formatDuration(ms, sec, lang);
  const timingLabel = (t: Timing) => o.timing.replace('{total}', fd(t.totalMs)).replace('{first}', fd(t.firstMs));
  function timed<T extends object>(t: Timing, rest: T): T & Timing & { timing: string } {
    if (!(t.firstMs > SEND_MS && t.totalMs > t.firstMs && (t.thinkMs === undefined || (t.thinkMs > 0 && t.firstMs - t.thinkMs >= SEND_MS)))) {
      throw new Error(`content.ts: bad timing ${JSON.stringify(t)}`);
    }
    return { ...rest, ...t, timing: timingLabel(t) };
  }

  const MODES = MODE_DEFS.map((m) => ({ ...m, name: o.modes[m.mode].name, label: o.modes[m.mode].label }));
  const labelOf = (m: ModeName) => o.modes[m].label;

  const HERO_TEXT: { who: Speaker; text: string }[] = [
    { who: HERO_WHO[0], text: cv.hero1 },
    { who: HERO_WHO[1], text: cv.hero2 },
    { who: HERO_WHO[2], text: cv.heroQuestion },
  ];
  const HERO_QUESTION = cv.heroQuestion;

  // Beat a, 02:10. The other side speaks Spanish, you speak your language. On the Spanish page they speak English (see I18N.md).
  const themLang = /^es/i.test(lang) ? 'en' : 'es';
  const A_LINES: Line[] = [
    { who: 'them', ts: STAMPS.a[0], lang: themLang, text: cv.a1, tr: cv.a1Tr },
    { who: 'you', ts: STAMPS.a[1], text: cv.a2 },
    { who: 'them', ts: STAMPS.a[2], lang: themLang, text: cv.a3, tr: cv.a3Tr },
  ];
  // Beat b and c, 04:40 and 05:35.
  const B_LINES: Line[] = [
    { who: 'them', ts: STAMPS.b[0], text: cv.b1 },
    { who: 'you', ts: STAMPS.b[1], text: cv.b2 },
    { who: 'them', ts: STAMPS.b[2], text: cv.bQuestion },
  ];
  const B_QUESTION = cv.bQuestion;
  /** Your reply at 5:01, after the beat b answer: on screen in beat c and in After the call. */
  const C_REPLY: Line = { who: 'you', ts: STAMPS.cReply, text: cv.cReply };
  // Beat d and e, 08:10 and 09:05.
  const D_LINES: Line[] = [
    { who: 'them', ts: STAMPS.d[0], text: cv.d1 },
    { who: 'you', ts: STAMPS.d[1], text: cv.d2 },
    { who: 'them', ts: STAMPS.d[2], text: cv.dQuestion },
  ];
  const D_QUESTION = cv.dQuestion;
  /** Your reply at 8:13, after the beat d answer: on screen in beat e and in After the call. */
  const E_REPLY: Line = { who: 'you', ts: STAMPS.eReply, text: cv.eReply };

  /**
   * Answers, one per action. `**bold**` becomes a bold word. Hero answers stream word by word.
   * `timing` is the label built from the numbers.
   */
  const ANSWERS: Record<string, Answer> = {
    Assist: timed(TIMINGS.Assist, { label: labelOf('Assist'), text: o.answers.Assist }),
    WhatToSay: timed(TIMINGS.WhatToSay, { label: labelOf('WhatToSay'), text: o.answers.WhatToSay }),
    Shorten: timed(TIMINGS.Shorten, { label: labelOf('Shorten'), text: o.answers.Shorten }),
    FollowUp: timed(TIMINGS.FollowUp, { label: labelOf('FollowUp'), text: o.answers.FollowUp }),
    Recap: timed(TIMINGS.Recap, { label: labelOf('Recap'), text: o.answers.Recap }),
  };

  // Beat c: a finished answer, mode Short.
  const C_ANSWER = timed({ totalMs: TIMINGS.Shorten.totalMs, firstMs: TIMINGS.Shorten.firstMs }, { label: labelOf('Shorten'), text: o.answers.shortDone });

  // Beat d: an answer that used notes and a tool (src-tauri/src/sources/activity.rs L85-111 for the lines).
  const D_ANSWER = timed(TIMINGS.D, {
    label: labelOf('Assist'),
    text: o.answers.notesDone,
    activity: [o.activity.searching, o.activity.reading, o.activity.calendar],
    chips: [
      { kind: 'notes' as const, label: o.chips.notes },
      { kind: 'tool' as const, label: o.chips.tool },
    ],
  });

  /**
   * Every other word on the overlay, so Overlay.astro and BeatFrame.astro draw the same text.
   * src: src/overlay/OverlayView.tsx L212-224 (title, mode badge, scenario chip), QuestionDetector.tsx (idle text),
   * AskImages.tsx L24 (placeholder with Claude), ContextScopePicker.tsx (scope picker), SideLanguagePicker.tsx L146-147 (chip).
   */
  const ui = o.ui;
  const so = ui.scopeOptions;
  const OV = {
    title: o.title,
    badge: ui.badge,
    scenario: ui.scenario,
    idleQuestion: ui.idleQuestion,
    askPlaceholder: ui.askPlaceholder,
    askLabel: ui.askLabel,
    emptyPre: ui.emptyPre,
    emptyKey: ui.emptyKey,
    emptyPost: ui.emptyPost,
    emptyTap: ui.emptyTap,
    scopeDefault: ui.scopeDefault,
    scopeChosen: ui.scopeChosen,
    restarting: ui.restarting,
    langs: { en: o.langs.you, es: o.langs.them },
    services: { ...SERVICES, you: o.services.you, them: o.services.them },
    /** The "what was sent" line under the progress row: model and provider, then the transcript lines sent. */
    sent: o.sent,
    scopeHeading: ui.scopeHeading,
    scopeOptions: [
      { label: so.actionDefault.label, note: so.actionDefault.note, on: false },
      { label: so.sinceAnswer.label, note: so.sinceAnswer.note, on: false },
      { label: so.last5.label, note: '', on: true },
      { label: so.whole.label, note: so.whole.note, on: false },
    ],
  };

  return {
    HERO_TEXT, HERO_QUESTION, A_LINES, B_LINES, B_QUESTION, C_REPLY, D_LINES, D_QUESTION, E_REPLY,
    ANSWERS, C_ANSWER, D_ANSWER, OV, MODES, timingLabel, fd, lang,
  };
}
export type Content = ReturnType<typeof buildContent>;

/** Meeting time of the overlay header in each moment (seconds). Beat eyebrows read the same times. */
export const TIMES = { h: HERO_SECONDS, a: 130, b: 280, c: 335, d: 490, e: 545 } as const;
export const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Transcript stamp, the way TranscriptLine.tsx shows it: m:ss. */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** "4:34" to 274 seconds. */
const stampSeconds = (ts: string) => {
  const [m, sec] = ts.split(':').map(Number);
  return m * 60 + sec;
};
/**
 * The earliest the header timer may read in each beat: one second after the last line on screen, so the
 * clock never runs behind the transcript. callDemo.ts takes the larger of this and the scrolled time.
 */
export const T0 = {
  a: stampSeconds(STAMPS.a[2]) + 1,
  b: stampSeconds(STAMPS.b[2]) + 1,
  c: stampSeconds(STAMPS.cReply) + 1,
  d: stampSeconds(STAMPS.d[2]) + 1,
  e: stampSeconds(STAMPS.eReply) + 1,
} as const;
// Your replies come after the lines they answer.
if (stampSeconds(STAMPS.cReply) <= stampSeconds(STAMPS.b[2])) throw new Error('The beat c reply must come after the last line of beat b');
if (stampSeconds(STAMPS.eReply) <= stampSeconds(STAMPS.d[2])) throw new Error('The beat e reply must come after the last line of beat d');
for (const k of Object.keys(T0) as (keyof typeof T0)[]) {
  if (T0[k] > TIMES[k]) throw new Error(`Beat ${k}: its lines run past the beat's time (${T0[k]} s > ${TIMES[k]} s)`);
}

/** Japanese and Chinese are written without spaces between words. */
export const isCjkLang = (lang: string) => /^(ja|zh)/i.test(lang);
/** What goes between words when they are put back together: a space, or nothing for Japanese and Chinese. */
export const wordSep = (lang: string) => (isCjkLang(lang) ? '' : ' ');
/**
 * The words of a text, for the word-by-word reveal and the pacing: split at spaces, or, for Japanese and
 * Chinese, at the word breaks Intl.Segmenter finds (punctuation stays its own piece). Joined with `wordSep`.
 */
export function splitWords(text: string, lang = 'en'): string[] {
  const t = text.trim();
  if (!t) return [];
  if (isCjkLang(lang) && typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(lang, { granularity: 'word' });
    return [...seg.segment(t)].map((x) => x.segment).filter((w) => w.trim() !== '');
  }
  return t.split(/\s+/);
}

/** Parse "**bold**" markers into word tokens (put them back together with `wordSep(lang)`). */
export function tokens(text: string, lang = 'en'): { w: string; b: boolean }[] {
  const out: { w: string; b: boolean }[] = [];
  let bold = false;
  for (const part of text.split('**')) {
    for (const w of splitWords(part, lang)) out.push({ w, b: bold });
    bold = !bold;
  }
  return out;
}

/** Wave bars at or below this height are the breaths between phrases (src/lib/releaseWave.mjs). */
const BREATH = 0.06;

/** [start, end) bar ranges of the phrases in a release wave: runs of bars between breaths. */
export function phrasesOf(bars: number[]): [number, number][] {
  const out: [number, number][] = [];
  let from = -1;
  bars.forEach((v, i) => {
    if (v <= BREATH + 1e-9) {
      if (from >= 0) out.push([from, i]);
      from = -1;
    } else if (from < 0) from = i;
  });
  if (from >= 0) out.push([from, bars.length]);
  return out;
}

export interface HeroPlan {
  lines: Line[];
  /** Speaker of each wave bar (null in the gaps). */
  speakers: (Speaker | null)[];
}

/**
 * Lay the hero lines onto the phrases of the release wave: each line takes whole, successive phrases,
 * sized by its word count, so colours fall on phrases and the same code works for the next version.
 * Each line's stamp is its start position times HERO_SECONDS, which is what the header timer shows.
 */
export function planHero(bars: number[], heroText: { who: Speaker; text: string }[], lang = 'en'): HeroPlan {
  const n = bars.length;
  const lines = heroText;
  let phrases = phrasesOf(bars);
  if (phrases.length < lines.length) {
    // Too few phrases to give each line its own: split the wave evenly instead.
    phrases = lines.map((_, i): [number, number] => [Math.round((i * n) / lines.length), Math.round(((i + 1) * n) / lines.length)]);
  }
  const words = lines.map((l) => splitWords(l.text, lang).length);
  const pace = words.reduce((a, b) => a + b, 0) / n; // words per bar, over the whole wave
  // Last phrase of each line. Try every split into successive runs of whole phrases and keep the one
  // where each line's words-per-bar is closest to the overall pace (nobody races, nobody drags).
  let ends: number[] = [];
  let best = Infinity;
  const search = (i: number, from: number, acc: number[], cost: number) => {
    if (cost >= best) return;
    if (i === lines.length - 1) {
      const bars = phrases[phrases.length - 1][1] - phrases[from][0];
      const c = cost + (words[i] / bars - pace) ** 2;
      if (c < best) {
        best = c;
        ends = [...acc, phrases.length - 1];
      }
      return;
    }
    for (let j = from; j <= phrases.length - (lines.length - i); j++) {
      const bars = phrases[j][1] - phrases[from][0];
      search(i + 1, j + 1, [...acc, j], cost + (words[i] / bars - pace) ** 2);
    }
  };
  search(0, 0, [], 0);
  // Build-time check: every line needs phrases of its own, in order, inside the wave. A wave that
  // cannot carry the conversation fails the build instead of shipping a transcript with no words in it.
  if (ends.length !== lines.length || ends.some((e, i) => e === undefined || (i > 0 && e <= ends[i - 1]))) {
    throw new Error(`planHero: no split of ${phrases.length} phrases gives each of the ${lines.length} lines a phrase`);
  }

  const speakers: (Speaker | null)[] = Array(n).fill(null);
  const out: Line[] = lines.map((l, i) => {
    const first = phrases[(ends[i - 1] ?? -1) + 1];
    const last = phrases[ends[i]];
    if (!first || !last) throw new Error(`planHero: line ${i + 1} ("${l.text}") has no phrase`);
    const a = first[0];
    const b = last[1];
    for (let k = a; k < b; k++) speakers[k] = l.who;
    return { who: l.who, text: l.text, from: a / n, to: b / n, ts: clock((a / n) * HERO_SECONDS) };
  });
  out.forEach((l, i) => {
    const { from, to } = l;
    if (from === undefined || to === undefined || !(from >= 0 && to <= 1 && from < to) || (i > 0 && from < (out[i - 1].to as number))) {
      throw new Error(`planHero: line ${i + 1} has a bad playhead range (${from} to ${to}); ranges must be ordered, inside [0, 1]`);
    }
  });
  return { lines: out, speakers };
}
