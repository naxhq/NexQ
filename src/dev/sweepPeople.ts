// Review-only (see sweepStub.ts): the people NexQ remembers, for Settings > Speakers & People in the browser.
// About forty people with varied names, meetings and voice confidence, and "You" first. Rename, merge and
// forget change this list, so the dialogs can be clicked through. Deterministic: no random numbers.

const DAY = 86_400_000;
const iso = (msAgo: number): string => new Date(Date.now() - msAgo).toISOString();

interface StubPerson {
  id: string;
  name: string;
  color: string;
  is_self: boolean;
  suffix: number | null;
  meetings: number;
  last_heard: string | null;
  positive_prints: number;
  seconds: number;
  confidence: number;
  confidence_parts: { samples: number; seconds: number; agreement: number | null };
  created_at: string | null;
}

const COLORS = ["#4f8cff", "#e0a030", "#3fb68b", "#d25a8f", "#9b6bff", "#2fb3c8", "#e2603f", "#8fb83a", "#c86bd1", "#5b7bd5", "#d6a62f", "#47a37a"];

// [name, meetings, samples, seconds, agreement, last heard (days ago, null = never), added (days ago, null = unknown)]
const ROWS: Array<[string, number, number, number, number | null, number | null, number | null]> = [
  ["Lucia Dettori", 14, 6, 300, 91, 0.2, 200],
  ["Maximilian Schwarzenberger-Hohenstein", 9, 4, 210, 84, 1, 120],
  ["Erin Cole", 22, 8, 480, 94, 0.5, 260],
  ["Jack", 5, 3, 95, 72, 3, 90],
  ["Jack", 2, 1, 22, null, 9, 40],
  ["Mia Hartmann", 11, 5, 260, 88, 2, 150],
  ["Oluwaseun Adebayo-Williams", 7, 3, 140, 79, 6, 70],
  ["Priya Raghunathan", 18, 7, 410, 90, 1.4, 230],
  ["Bartholomew", 3, 2, 48, 61, 12, 33],
  ["Sofia Marchetti", 6, 3, 120, 76, 4, 80],
  ["Hiroshi Tanaka", 8, 4, 180, 83, 5, 100],
  ["Zoë Lindqvist", 4, 2, 70, 58, 15, 55],
  ["Dr. Annegret Vogelsang-Rothenburg", 12, 5, 270, 87, 2.5, 140],
  ["Ahmed", 1, 1, 14, null, 40, 41],
  ["Chen Wei", 10, 4, 200, 82, 7, 110],
  ["Fatima Al-Rashid", 16, 6, 350, 92, 0.8, 190],
  ["Giovanni", 2, 1, 18, null, 60, 62],
  ["Helena Kowalczyk", 5, 2, 66, 55, 20, 75],
  ["Ivan Petrov", 7, 3, 130, 74, 8, 96],
  ["Julia Fernández", 13, 5, 290, 89, 1.1, 170],
  ["Kwame Mensah", 3, 2, 52, 47, 25, 52],
  ["Lena Müller", 9, 4, 195, 81, 3.5, 105],
  ["Mateo Ruiz", 6, 3, 110, 69, 10, 85],
  ["Nadia", 1, 1, 9, null, 90, 91],
  ["Oscar Lindgren", 4, 2, 80, 63, 14, 60],
  ["Paula Nakamura", 11, 5, 240, 85, 2.2, 135],
  ["Quentin Dubois", 2, 1, 25, null, 33, 35],
  ["Rosa Delgado", 8, 4, 170, 80, 4.5, 99],
  ["Sven Andersson", 5, 3, 100, 71, 11, 78],
  ["Tamara Novak", 3, 2, 58, 52, 30, 48],
  ["Uwe Hochstetter", 7, 3, 150, 77, 6.5, 92],
  ["Valentina Rossi", 10, 4, 205, 86, 2.8, 115],
  ["Wojciech Zielinski", 2, 1, 20, null, 50, 52],
  ["Xin Yue", 6, 3, 115, 68, 9, 82],
  ["Yara Haddad", 15, 6, 330, 93, 0.6, 210],
  ["Zachary Whitmore", 1, 1, 6, null, 120, 121],
  ["Amélie Fontaine", 9, 4, 185, 82, 3.2, 104],
  ["Benedikt Oberhauser", 4, 2, 75, 60, 18, 66],
  ["Carlos", 0, 1, 5, null, null, null],
  ["Daria Volkova", 0, 0, 0, null, null, 3],
];

/** "Effective seconds" cap each print at 60 s; a small stand-in for the backend's formula. */
function confidence(samples: number, seconds: number, agreement: number | null): number {
  if (samples === 0) return 0;
  const s = Math.min(1, samples / 10);
  const t = Math.min(1, seconds / 600);
  const a = agreement === null ? 0.3 : (agreement - 30) / 70;
  return Math.round(100 * (0.35 * s + 0.35 * t + 0.3 * a));
}

function build(): StubPerson[] {
  const you: StubPerson = {
    id: "you", name: "You", color: COLORS[0], is_self: true, suffix: null, meetings: 31, last_heard: iso(0.1 * DAY),
    positive_prints: 7, seconds: 420, confidence: 96, confidence_parts: { samples: 7, seconds: 420, agreement: 95 }, created_at: iso(300 * DAY),
  };
  const seen = new Map<string, number>();
  const rest = ROWS.map(([name, meetings, samples, seconds, agreement, heard, added], i): StubPerson => {
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return {
      id: `p${i + 1}`, name, color: COLORS[(i + 1) % COLORS.length], is_self: false, suffix: n > 1 ? n : null, meetings,
      last_heard: heard === null ? null : iso(heard * DAY), positive_prints: samples, seconds,
      confidence: confidence(samples, seconds, agreement), confidence_parts: { samples, seconds: Math.min(seconds, samples * 60), agreement },
      created_at: added === null ? null : iso(added * DAY),
    };
  });
  return [you, ...rest];
}

const TITLES = [
  "Quarterly planning with the platform and design teams", "Weekly product sync", "Interview: senior backend engineer", "Design review: onboarding flow",
  "Customer call: renewal and pricing", "1:1", "Incident retrospective", "Architecture review: authentication service", "Sprint planning",
  "Lecture: distributed systems consensus protocols", "Vendor contract negotiation", "All hands", "Roadmap workshop with sales and support",
];
const LABELS = ["Speaker 2", "Speaker 3", "Lucia", "Speaker 1", "Speaker 4"];

let people: StubPerson[] | null = null;
const all = (): StubPerson[] => (people ??= build());

export function stubListPeople(): StubPerson[] {
  return all();
}

/** Meetings of one person: as many as the person has, newest first, with varied lengths, labels and "voice learned" marks. */
export function stubPersonMeetings(personId: string): unknown[] {
  const p = all().find((x) => x.id === personId);
  if (!p) return [];
  return Array.from({ length: p.meetings }, (_, i) => {
    const minutes = [15, 30, 45, 60, 90, 25, 50][(i * 3 + p.name.length) % 7];
    return {
      meeting_id: `pm-${p.id}-${i}`,
      title: TITLES[(i + p.name.length) % TITLES.length],
      start_time: iso((i * 2 + 1 + (p.last_heard ? 0 : 5)) * DAY + (i % 5) * 3_600_000),
      duration_ms: i % 9 === 8 ? null : minutes * 60_000,
      speaker_label: p.is_self ? (i % 3 === 0 ? null : "You") : i % 7 === 6 ? null : (i % 4 === 0 ? p.name.split(" ")[0] : LABELS[i % LABELS.length]),
      talk_ms: i % 8 === 7 ? null : (30 + ((i * 47) % 600)) * 1000,
      voice_learned: i < p.positive_prints,
    };
  });
}

export function stubRenamePerson(id: string, name: string): boolean {
  const p = all().find((x) => x.id === id);
  if (p) p.name = name;
  return true;
}

export function stubMergePeople(from: string, into: string): boolean {
  const a = all().find((x) => x.id === from);
  const b = all().find((x) => x.id === into);
  if (a && b) {
    b.meetings += a.meetings;
    b.positive_prints += a.positive_prints;
    people = all().filter((x) => x.id !== from);
  }
  return true;
}

export function stubForgetPerson(id: string): boolean {
  people = all().filter((x) => x.id !== id);
  return true;
}

export function stubForgetEveryone(): void {
  people = [];
}
