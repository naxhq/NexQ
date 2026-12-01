import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

import { usePostMeetingNotice } from "./usePostMeetingNotice";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useToastStore } from "../stores/toastStore";

const upgrader = { _loaded: true, postMeetingNoticePending: true, autoSummary: true, aiTitles: true, llmProvider: "openai" as const, llmModel: "gpt-x" };

beforeEach(() => {
  useToastStore.setState({ toasts: [] });
});
afterEach(() => {
  useConfigStore.setState({ postMeetingNoticePending: false });
  useMeetingStore.setState({ settingsTab: null, currentView: "launcher" });
});

const notices = () => useToastStore.getState().toasts.filter((t) => t.key === "post-meeting-notice");

describe("usePostMeetingNotice", () => {
  it("tells an upgrader once, with a Settings button that opens General", () => {
    useConfigStore.setState(upgrader);
    const { rerender } = renderHook(() => usePostMeetingNotice(true));
    expect(notices()).toHaveLength(1);
    expect(notices()[0].message).toBe("Auto-Summary and AI titles now run during and after each meeting with OpenAI.");
    expect(useConfigStore.getState().postMeetingNoticePending).toBe(false);

    rerender();
    expect(notices()).toHaveLength(1);

    notices()[0].action?.onClick();
    expect(useMeetingStore.getState()).toMatchObject({ settingsTab: "general", currentView: "settings" });
  });

  it("says nothing on a fresh install", () => {
    useConfigStore.setState({ ...upgrader, postMeetingNoticePending: false });
    renderHook(() => usePostMeetingNotice(true));
    expect(notices()).toHaveLength(0);
  });

  it("says nothing outside the launcher window", () => {
    useConfigStore.setState(upgrader);
    renderHook(() => usePostMeetingNotice(false));
    expect(notices()).toHaveLength(0);
    expect(useConfigStore.getState().postMeetingNoticePending).toBe(true);
  });
});
