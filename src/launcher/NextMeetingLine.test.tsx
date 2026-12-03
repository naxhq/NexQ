import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextCalendarEvent } from "../lib/types";

const ipc = vi.hoisted(() => ({
  getNextCalendarEvent: vi.fn(async (): Promise<NextCalendarEvent | null> => null),
  openCalendarJoin: vi.fn(async (_id: string) => {}),
}));
const events = vi.hoisted(() => ({ handler: null as null | (() => void) }));
vi.mock("../lib/ipc", async (orig) => ({ ...(await orig<typeof import("../lib/ipc")>()), ...ipc }));
vi.mock("../lib/events", async (orig) => ({
  ...(await orig<typeof import("../lib/events")>()),
  onCalendarUpdated: vi.fn(async (h: () => void) => {
    events.handler = h;
    return () => {
      events.handler = null;
    };
  }),
}));

import { NextMeetingLine } from "./NextMeetingLine";

const start = new Date();
start.setHours(start.getHours() + 3, 0, 0, 0);
const upcoming = (over: Partial<NextCalendarEvent> = {}): NextCalendarEvent => ({
  id: "e1@1",
  title: "Weekly sync",
  start: start.toISOString(),
  end: new Date(start.getTime() + 30 * 60_000).toISOString(),
  in_progress: false,
  has_join: true,
  join_app: "zoom",
  join_app_name: "Zoom",
  ...over,
});

beforeEach(() => {
  ipc.getNextCalendarEvent.mockReset().mockResolvedValue(null);
  ipc.openCalendarJoin.mockReset().mockResolvedValue(undefined);
});
afterEach(() => cleanup());

describe("NextMeetingLine", () => {
  it("shows nothing without a calendar or an event", async () => {
    const { container } = render(<NextMeetingLine />);
    await waitFor(() => expect(ipc.getNextCalendarEvent).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the next event and opens its link only when Join is clicked", async () => {
    ipc.getNextCalendarEvent.mockResolvedValue(upcoming());
    render(<NextMeetingLine />);
    const line = await screen.findByTestId("next-meeting");
    expect(line).toHaveTextContent(/Next: Weekly sync /);
    expect(ipc.openCalendarJoin).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Join Weekly sync in Zoom" }));
    expect(ipc.openCalendarJoin).toHaveBeenCalledWith("e1@1");
  });

  it("has no Join button for an event without a link", async () => {
    ipc.getNextCalendarEvent.mockResolvedValue(upcoming({ has_join: false, join_app: null, join_app_name: null }));
    render(<NextMeetingLine />);
    await screen.findByTestId("next-meeting");
    expect(screen.queryByRole("button", { name: /Join/ })).toBeNull();
  });

  it("says Now for a running event and reloads when the calendars are read", async () => {
    ipc.getNextCalendarEvent.mockResolvedValue(upcoming({ in_progress: true }));
    render(<NextMeetingLine />);
    expect(await screen.findByTestId("next-meeting")).toHaveTextContent(/Now: Weekly sync until /);
    ipc.getNextCalendarEvent.mockResolvedValue(null);
    await act(async () => events.handler?.());
    await waitFor(() => expect(screen.queryByTestId("next-meeting")).toBeNull());
  });

  it("asks nothing while it is off (a meeting is running)", async () => {
    ipc.getNextCalendarEvent.mockResolvedValue(upcoming());
    const { container } = render(<NextMeetingLine enabled={false} />);
    await Promise.resolve();
    expect(ipc.getNextCalendarEvent).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });
});
