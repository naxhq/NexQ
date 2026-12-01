// A meeting that ended but whose summary, title and export have not all run yet
// is remembered, so a restart (or a crash) carries on instead of dropping them.
// Kept in nexq-settings.json under one key; an old file without it means nothing is pending.

export const PENDING_KEY = "postMeetingPending";
/** A marker older than this is dropped: the user has moved on. */
export const PENDING_MAX_AGE_MS = 24 * 60 * 60_000;

export interface PendingEntry {
  id: string;
  /** Epoch ms when the meeting ended. */
  at: number;
  /** The automatic export has been written: a resumed run must not write it again. */
  exported?: boolean;
}

/** The list with `id` added (kept as is when already there). */
export function withPending(list: readonly PendingEntry[], id: string, now: number): PendingEntry[] {
  return list.some((e) => e.id === id) ? [...list] : [...list, { id, at: now }];
}

/** The list with `id` marked as exported. */
export function withExported(list: readonly PendingEntry[], id: string): PendingEntry[] {
  return list.map((e) => (e.id === id ? { ...e, exported: true } : e));
}

export function withoutPending(list: readonly PendingEntry[], id: string): PendingEntry[] {
  return list.filter((e) => e.id !== id);
}

/** Entries still worth resuming; anything unreadable in a saved file is ignored. */
export function livePending(raw: unknown, now: number): PendingEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is PendingEntry =>
      !!e && typeof e.id === "string" && e.id.length > 0 && typeof e.at === "number" && now - e.at < PENDING_MAX_AGE_MS,
  );
}

// -- the file --

async function settingsStore() {
  const { load } = await import("@tauri-apps/plugin-store");
  return load("nexq-settings.json", { autoSave: true, defaults: {} });
}

// One change at a time: two meetings ending together must not overwrite each other.
let queue: Promise<unknown> = Promise.resolve();
function change(edit: (list: PendingEntry[]) => PendingEntry[]): Promise<void> {
  const run = queue.then(async () => {
    const store = await settingsStore();
    const list = livePending(await store.get(PENDING_KEY), Date.now());
    await store.set(PENDING_KEY, edit(list));
  });
  queue = run.catch(() => {});
  return run.catch((err) => console.warn("[postMeeting] could not save the pending marker:", err));
}

export function markPostMeetingPending(id: string): Promise<void> {
  return change((list) => withPending(list, id, Date.now()));
}

export function clearPostMeetingPending(id: string): Promise<void> {
  return change((list) => withoutPending(list, id));
}

export function markPostMeetingExported(id: string): Promise<void> {
  return change((list) => withExported(list, id));
}

/** Pending meetings whose export is already written. */
export async function exportedPostMeetingIds(): Promise<string[]> {
  try {
    const store = await settingsStore();
    return livePending(await store.get(PENDING_KEY), Date.now()).filter((e) => e.exported).map((e) => e.id);
  } catch (err) {
    console.warn("[postMeeting] could not read the pending marker:", err);
    return [];
  }
}

export async function pendingPostMeetingIds(): Promise<string[]> {
  try {
    const store = await settingsStore();
    return livePending(await store.get(PENDING_KEY), Date.now()).map((e) => e.id);
  } catch (err) {
    console.warn("[postMeeting] could not read the pending marker:", err);
    return [];
  }
}
