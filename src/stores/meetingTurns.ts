import type { AIResponse, SourceActivity } from "../lib/types";

export const RESPONSE_HISTORY_CAP = 100;
const EARLY_ACTIVITY_KEPT = 16;
export type ResponseTab = "current" | `resp-${string}` | `pinned-${string}`;

/**
 * One entry per answer. Tabs and pins hold only ids, so an answer can leave
 * the recent list while remaining available through a pin. A meeting change
 * replaces the entire collection, including pre-stream activity.
 */
export class MeetingTurns {
  private readonly answers = new Map<string, AIResponse>();
  private readonly recent: string[] = [];
  private readonly pins = new Set<string>();
  private readonly early = new Map<string, SourceActivity[]>();
  private readonly discarded = new Set<string>();

  constructor(readonly meetingId?: string) {}

  holdActivity(id: string, activity: SourceActivity) {
    if (this.discarded.has(id) || this.answers.has(id)) return;
    const rows = this.early.get(id) ?? [];
    this.early.delete(id);
    this.early.set(id, [...rows, activity]);
    if (this.early.size > EARLY_ACTIVITY_KEPT) {
      const oldest = this.early.keys().next().value;
      if (oldest !== undefined) this.early.delete(oldest);
    }
  }

  takeActivity(id: string) {
    const rows = this.early.get(id) ?? [];
    this.early.delete(id);
    return rows;
  }

  discard(id: string) {
    this.early.delete(id);
    this.discarded.add(id);
  }

  complete(answer: AIResponse) {
    if (answer.origin?.meetingId !== this.meetingId || this.discarded.has(answer.id) ||
        this.answers.has(answer.id) || !answer.content.trim()) return false;
    this.answers.set(answer.id, answer);
    this.recent.unshift(answer.id);
    if (this.recent.length > RESPONSE_HISTORY_CAP) {
      const evicted = this.recent.pop()!;
      if (!this.pins.has(evicted)) this.answers.delete(evicted);
    }
    return true;
  }

  pin(id: string, pinned: boolean) {
    const answer = this.answers.get(id);
    if (!answer || answer.pinned === pinned) return;
    if (pinned) this.pins.add(id);
    else this.pins.delete(id);
    if (!pinned && !this.recent.includes(id)) this.answers.delete(id);
    else this.answers.set(id, { ...answer, pinned });
  }

  view(tab: ResponseTab) {
    let responseTab = tab;
    if (tab !== "current") {
      const id = tab.replace(/^(resp|pinned)-/, "");
      if (!this.answers.has(id)) responseTab = "current";
      else if (!this.recent.includes(id)) responseTab = `pinned-${id}`;
      else if (!this.pins.has(id)) responseTab = `resp-${id}`;
    }
    return {
      responseTab,
      responseHistory: this.recent.map((id) => this.answers.get(id)!),
      pinnedResponses: Array.from(this.pins, (id) => this.answers.get(id)!),
    };
  }
}
