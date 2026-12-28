import { afterEach, beforeEach, expect, it } from "vitest";
import type { Meeting } from "../lib/types";
import { useMeetingStore } from "./meetingStore";
import { displayedAnswer, RESPONSE_HISTORY_CAP, useStreamStore } from "./streamStore";

const stream = () => useStreamStore.getState();
const open = (id: string) => useMeetingStore.getState().setActiveMeeting({ id } as Meeting);

function answer(id: string, text = id) {
  stream().startStream("Assist", "model", "provider", { requestId: id });
  stream().appendToken(text);
  stream().endStream(7);
}

beforeEach(() => open("a"));
afterEach(() => useMeetingStore.getState().setActiveMeeting(null));

it("keeps a snapshot of the question, the selection and the sources on their own answer", () => {
  const sources = { tools: false, library: true };
  const about = { segmentIds: ["line"], count: 1 };
  stream().setPending("Assist", "first", sources, about, { question: "Why?" });
  sources.tools = true;
  about.segmentIds.push("late");
  answer("first", "Because");
  expect(displayedAnswer(stream())).toMatchObject({
    content: "Because", requestId: "first", about: { segmentIds: ["line"] },
    origin: { question: "Why?", meetingId: "a", sources: { library: true, tools: false } },
  });
  stream().setPending("Assist", "pending", undefined, about, { question: "Unrelated" });
  answer("another");
  expect(displayedAnswer(stream())?.origin).toEqual({ meetingId: "a" });
  expect(displayedAnswer(stream())?.about).toBeUndefined();
});

it("uses the selected answer as parent and keeps a single object across pins and history", () => {
  answer("earlier");
  answer("latest");
  stream().pinResponse("earlier");
  stream().setResponseTab("pinned-earlier");
  expect(displayedAnswer(stream())).toBe(stream().pinnedResponses[0]);
  expect(displayedAnswer(stream())).toBe(stream().responseHistory[1]);
  stream().setPending("Assist", "follow");
  answer("follow");
  expect(stream().responseHistory[0].origin?.parentId).toBe("earlier");
  expect(displayedAnswer(stream())?.content).toBe("earlier");
  stream().unpinResponse("earlier");
  expect(stream().responseTab).toBe("resp-earlier");
  expect(displayedAnswer(stream())?.content).toBe("earlier");
});

it("holds a pin past the history cap, then falls back to Current when its last reference is removed", () => {
  answer("first");
  stream().pinResponse("first");
  stream().setResponseTab("resp-first");
  for (let i = 0; i < RESPONSE_HISTORY_CAP; i++) answer(String(i));
  expect(stream().responseHistory).toHaveLength(RESPONSE_HISTORY_CAP);
  expect(stream().responseTab).toBe("pinned-first");
  expect(displayedAnswer(stream())?.content).toBe("first");
  stream().unpinResponse("first");
  expect(stream().responseTab).toBe("current");
  expect(displayedAnswer(stream())?.content).toBe(String(RESPONSE_HISTORY_CAP - 1));
});

it("resets on identity change even without remounting, never on a title change", () => {
  answer("same");
  stream().pinResponse("same");
  stream().setResponseTab("pinned-same");
  useMeetingStore.getState().setActiveMeeting({ id: "a", title: "renamed" } as Meeting);
  expect(displayedAnswer(stream())?.content).toBe("same");
  stream().addActivity("reuse", { kind: "notice", label: "old", chip: null });
  stream().discardRequest("drop");
  stream().setPending("Assist", "late");
  stream().startStream("Assist", "m", "p", { requestId: "late" });
  open("b");
  stream().appendToken("stale");
  stream().endStream(9);
  expect(stream()).toMatchObject({
    responseHistory: [], pinnedResponses: [], responseTab: "current", currentContent: "", requestOrigin: null,
  });
  answer("reuse", "fresh");
  expect(displayedAnswer(stream())?.content).toBe("fresh");
  expect(displayedAnswer(stream())?.source_notices).toBeUndefined();
  expect(displayedAnswer(stream())?.origin?.meetingId).toBe("b");
  answer("drop", "new request");
  expect(displayedAnswer(stream())?.content).toBe("new request");
});

it("never duplicates completed turns or retains discarded ones", () => {
  answer("one");
  stream().discardRequest("drop");
  answer("drop");
  answer("one", "duplicate");
  expect(stream().responseHistory.map((r) => r.content)).toEqual(["one"]);
});
