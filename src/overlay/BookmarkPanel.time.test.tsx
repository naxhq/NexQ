import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BookmarkPanel } from "./BookmarkPanel";
import { useMeetingStore } from "../stores/meetingStore";
import { useBookmarkStore } from "../stores/bookmarkStore";

const START = 1_700_000_000_000;
beforeEach(() => {
  useMeetingStore.setState({ meetingStartTime: START });
});
afterEach(cleanup);

describe("BookmarkPanel elapsed time", () => {
  it.each([
    ["relative (hotkey or whisper-1 line)", 12_000],
    ["epoch", START + 12_000],
  ])("%s stamp shows 00:12", (_k, ts) => {
    useBookmarkStore.setState({ bookmarks: [{ id: "b", timestamp_ms: ts as number, segment_id: "s", created_at: "" }] as never });
    render(<BookmarkPanel />);
    expect(screen.getByText("00:12")).toBeTruthy();
  });
});
