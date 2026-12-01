import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TopicSection } from "../lib/types";

type Handler = (payload: never) => void;
const { handlers, register } = vi.hoisted(() => {
  const handlers: Record<string, Handler> = {};
  const register = (name: string) => (handler: Handler) => {
    handlers[name] = handler;
    return Promise.resolve(() => {
      delete handlers[name];
    });
  };
  return { handlers, register };
});

vi.mock("../lib/events", () => ({
  onTopicDetected: register("detected"),
  onTopicRemoved: register("removed"),
}));

import { useTopicDetection } from "./useTopicDetection";
import { useTopicSectionStore } from "../stores/topicSectionStore";
import { useMeetingStore } from "../stores/meetingStore";

function Probe() {
  useTopicDetection();
  return null;
}

const send = (name: string, payload: unknown) => act(async () => (handlers[name] as unknown as (p: unknown) => void)(payload));

describe("useTopicDetection", () => {
  beforeEach(async () => {
    useTopicSectionStore.getState().clearSections();
    useMeetingStore.setState({ activeMeeting: { id: "m1" } as never });
    render(<Probe />);
    await act(async () => {});
  });

  it("adds a chapter, then a rename of the same id replaces it", async () => {
    const t: TopicSection = { id: "topic-m1-b1", title: "Budget", start_ms: 5000, meeting_id: "m1" };
    await send("detected", t);
    await send("detected", { ...t, title: "Budget and hiring" });
    const list = useTopicSectionStore.getState().sections;
    expect(list).toHaveLength(1);
    expect(list[0].title).toBe("Budget and hiring");
  });

  it("drops an event of another meeting (the final pass of one that already ended)", async () => {
    await send("detected", { id: "topic-m0-b1", title: "Old", start_ms: 0, meeting_id: "m0" });
    expect(useTopicSectionStore.getState().sections).toHaveLength(0);
  });

  it("withdraws a deleted chapter", async () => {
    await send("detected", { id: "topic-m1-b1", title: "Budget", start_ms: 0, meeting_id: "m1" });
    await send("removed", { id: "topic-m1-b1", meeting_id: "m1" });
    expect(useTopicSectionStore.getState().sections).toHaveLength(0);
  });
});
