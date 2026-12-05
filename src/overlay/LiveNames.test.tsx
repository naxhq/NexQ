import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LivePersonRef, TranscriptSegment } from "../lib/types";

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
const ipc = vi.hoisted(() => ({
  liveSpeakerNamed: vi.fn(async (..._a: unknown[]) => {}),
  liveSpeakerConfirm: vi.fn(async (..._a: unknown[]) => {}),
  liveSpeakerReject: vi.fn(async (..._a: unknown[]) => {}),
}));
vi.mock("../lib/ipc", () => ({
  liveSpeakerNamed: (...a: unknown[]) => ipc.liveSpeakerNamed(...a),
  liveSpeakerConfirm: (...a: unknown[]) => ipc.liveSpeakerConfirm(...a),
  liveSpeakerReject: (...a: unknown[]) => ipc.liveSpeakerReject(...a),
}));

import { TranscriptLine } from "./TranscriptLine";
import { SpeakerNamingBanner } from "./SpeakerNamingBanner";
import { SpeakerStatsPanel } from "./SpeakerStatsPanel";
import { useSpeakerStore } from "../stores/speakerStore";

const alice: LivePersonRef = { id: "p-alice", name: "Alice", color: "#112233", is_self: false };
const me: LivePersonRef = { id: "you", name: "You", color: "#778899", is_self: true };

const line = (over: Partial<TranscriptSegment> = {}): TranscriptSegment => ({
  id: "s1",
  text: "Let us start with the budget.",
  speaker: "Them",
  speaker_id: "them",
  speaker_tag: "S2",
  timestamp_ms: 1000,
  is_final: true,
  confidence: 1,
  ...over,
});
const store = () => useSpeakerStore.getState();

beforeEach(() => {
  store().reset();
  store().ensureRemoteSpeaker("S2");
  for (const fn of Object.values(ipc)) fn.mockClear();
});
afterEach(() => {
  cleanup();
  store().reset();
});

describe("overlay: a matched name", () => {
  it("shows the person's name on the line, marked as a match, not as a typed name", () => {
    store().applyMatch({ speaker_id: "them:S2", band: "high", person: alice, score: 0.8 });
    render(<TranscriptLine segment={line()} />);
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByTestId("live-recognized")).toBeInTheDocument();
    expect(screen.queryByTestId("live-suggestion")).toBeNull();
  });

  it("shows no match mark on a name nobody matched", () => {
    render(<TranscriptLine segment={line()} />);
    expect(screen.getByText("Speaker 2")).toBeInTheDocument();
    expect(screen.queryByTestId("live-recognized")).toBeNull();
  });

  it("shows the match with your own voice as You, in the interface language", () => {
    store().applyMatch({ speaker_id: "them:S2", band: "high", person: me, score: 0.9 });
    render(<TranscriptLine segment={line()} />);
    expect(screen.getByText("You")).toBeInTheDocument();
  });
});

describe("overlay: Alice? with a yes and a no", () => {
  beforeEach(() => {
    store().applyMatch({ speaker_id: "them:S2", band: "mid", person: alice, score: 0.6 });
  });

  it("shows the question mark on the line and offers both answers", () => {
    render(<TranscriptLine segment={line()} />);
    expect(screen.getByText("Alice?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Yes, this is Alice" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "No, this is not Alice" })).toBeInTheDocument();
  });

  it("yes names the speaker and tells the backend", async () => {
    render(<TranscriptLine segment={line()} />);
    await userEvent.click(screen.getByRole("button", { name: "Yes, this is Alice" }));
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.queryByText("Alice?")).toBeNull();
    await waitFor(() => expect(ipc.liveSpeakerConfirm).toHaveBeenCalledWith("them:S2", "p-alice"));
  });

  it("no takes the question away and tells the backend", async () => {
    render(<TranscriptLine segment={line()} />);
    await userEvent.click(screen.getByRole("button", { name: "No, this is not Alice" }));
    expect(screen.queryByText("Alice?")).toBeNull();
    expect(screen.getByText("Speaker 2")).toBeInTheDocument();
    await waitFor(() => expect(ipc.liveSpeakerReject).toHaveBeenCalledWith("them:S2", "p-alice"));
  });

  it("asks on a card too, which the cross closes without answering", async () => {
    render(<SpeakerNamingBanner />);
    expect(screen.getByTestId("live-suggestion-card")).toBeInTheDocument();
    expect(screen.getByText("Is Speaker 2 Alice?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("live-suggestion-card")).toBeNull();
    expect(ipc.liveSpeakerReject).not.toHaveBeenCalled();
    expect(store().speakers["them:S2"].live_suggestion).toBeDefined();
  });

  it("the card answers yes for the speaker", async () => {
    render(<SpeakerNamingBanner />);
    await userEvent.click(screen.getByRole("button", { name: "Yes, this is Alice" }));
    expect(store().speakers["them:S2"].display_name).toBe("Alice");
    await waitFor(() => expect(ipc.liveSpeakerConfirm).toHaveBeenCalledWith("them:S2", "p-alice"));
  });

  it("the speaker list shows the question under an in-person speaker", () => {
    store().addSpeaker("speaker_1");
    store().applyMatch({ speaker_id: "speaker_1", band: "mid", person: alice, score: 0.6 });
    render(<SpeakerStatsPanel isOpen />);
    expect(screen.getByTestId("live-suggestion-row")).toBeInTheDocument();
    expect(screen.getByText("Alice?")).toBeInTheDocument();
  });
});
