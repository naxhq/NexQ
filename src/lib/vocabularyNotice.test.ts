import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useMeetingStore } from "../stores/meetingStore";
import { useToastStore } from "../stores/toastStore";
import { VOCABULARY_DROPPED_NOTICE, noteVocabularyDropped, resetVocabularyNotice } from "./vocabularyNotice";

const toasts = () => useToastStore.getState().toasts.filter((t) => t.message === VOCABULARY_DROPPED_NOTICE);

beforeEach(() => {
  useToastStore.setState({ toasts: [] });
  resetVocabularyNotice();
  useMeetingStore.setState({ activeMeeting: { id: "m1" } as never, isRecording: true });
});
afterEach(() => useMeetingStore.setState({ activeMeeting: null, isRecording: false }));

describe("the vocabulary-not-used notice", () => {
  it("says it quietly, once for a meeting, however many streams tell", () => {
    noteVocabularyDropped();
    noteVocabularyDropped();
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0].type).toBe("info");
    expect(VOCABULARY_DROPPED_NOTICE).toBe("Deepgram didn't accept your vocabulary; this meeting runs without it");
  });

  it("comes again in the next meeting", () => {
    noteVocabularyDropped();
    useMeetingStore.setState({ isRecording: false });
    useToastStore.setState({ toasts: [] }); // the first one has timed out by the next meeting
    useMeetingStore.setState({ activeMeeting: { id: "m2" } as never, isRecording: true });
    noteVocabularyDropped();
    expect(toasts()).toHaveLength(1);
  });
});
