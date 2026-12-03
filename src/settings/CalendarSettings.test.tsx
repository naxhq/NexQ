import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarStatus } from "../lib/types";

const status = (feeds: CalendarStatus["feeds"] = []): CalendarStatus => ({ feeds, max_feeds: 5 });
const google = { slot: 0, masked: "calendar.google.com/…cdef", last_updated: new Date(2026, 11, 1, 10, 42).toISOString(), error: null as string | null, events: 12 };

const ipc = vi.hoisted(() => ({
  getCalendarStatus: vi.fn(async (): Promise<CalendarStatus> => ({ feeds: [], max_feeds: 5 })),
  addCalendarFeed: vi.fn(async (_url: string): Promise<CalendarStatus> => ({ feeds: [], max_feeds: 5 })),
  removeCalendarFeed: vi.fn(async (_slot: number): Promise<CalendarStatus> => ({ feeds: [], max_feeds: 5 })),
  refreshCalendar: vi.fn(async (): Promise<CalendarStatus> => ({ feeds: [], max_feeds: 5 })),
}));
vi.mock("../lib/ipc", async (orig) => ({ ...(await orig<typeof import("../lib/ipc")>()), ...ipc }));
vi.mock("../lib/events", async (orig) => ({ ...(await orig<typeof import("../lib/events")>()), onCalendarUpdated: vi.fn(async () => () => {}) }));

import { CalendarSettings, GOOGLE_STEPS, OUTLOOK_STEPS } from "./CalendarSettings";

beforeEach(() => {
  Object.values(ipc).forEach((f) => f.mockReset());
  ipc.getCalendarStatus.mockResolvedValue(status());
  ipc.addCalendarFeed.mockResolvedValue(status([google]));
  ipc.removeCalendarFeed.mockResolvedValue(status());
  ipc.refreshCalendar.mockResolvedValue(status([google]));
});
afterEach(() => cleanup());

describe("CalendarSettings", () => {
  it("explains where the link is for Google and for Outlook, and that it is a secret", () => {
    render(<CalendarSettings />);
    expect(GOOGLE_STEPS).toMatch(/Secret address in iCal format/);
    expect(OUTLOOK_STEPS).toMatch(/Publish a calendar/);
    expect(screen.getByText(GOOGLE_STEPS)).toBeInTheDocument();
    expect(screen.getByText(OUTLOOK_STEPS)).toBeInTheDocument();
    expect(screen.getByText(/credential store, not in settings/)).toBeInTheDocument();
    expect(screen.getByText(/Anyone who has the link/)).toBeInTheDocument();
  });

  it("adds a pasted link, clears the field and shows only the masked form with its status line", async () => {
    render(<CalendarSettings />);
    const field = screen.getByLabelText("Calendar link");
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    const secret = "https://calendar.google.com/calendar/ical/a/private-0123456789abcdef0123456789abcdef/basic.ics";
    fireEvent.change(field, { target: { value: `  ${secret}  ` } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(ipc.addCalendarFeed).toHaveBeenCalledWith(secret));
    expect(await screen.findByText("calendar.google.com/…cdef")).toBeInTheDocument();
    expect(screen.getByText(/Last updated /)).toBeInTheDocument();
    expect((field as HTMLInputElement).value).toBe("");
    expect(document.body.textContent).not.toContain("private-0123");
  });

  it("shows the reason a link was refused and keeps what was typed", async () => {
    ipc.addCalendarFeed.mockRejectedValue("That link doesn't lead to a calendar");
    render(<CalendarSettings />);
    const field = screen.getByLabelText("Calendar link") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "https://example.com/x" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(await screen.findByRole("alert")).toHaveTextContent("That link doesn't lead to a calendar");
    expect(field.value).toBe("https://example.com/x");
  });

  it("shows a failed read quietly with the last good time", async () => {
    ipc.getCalendarStatus.mockResolvedValue(status([{ ...google, error: "Couldn't reach the calendar" }]));
    render(<CalendarSettings />);
    expect(await screen.findByText(/Couldn't reach the calendar\. Last updated /)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("removes a calendar and updates on demand", async () => {
    ipc.getCalendarStatus.mockResolvedValue(status([google]));
    render(<CalendarSettings />);
    await screen.findByText("calendar.google.com/…cdef");
    fireEvent.click(screen.getByRole("button", { name: "Update now" }));
    await waitFor(() => expect(ipc.refreshCalendar).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Remove calendar calendar.google.com/…cdef" }));
    await waitFor(() => expect(ipc.removeCalendarFeed).toHaveBeenCalledWith(0));
    await waitFor(() => expect(screen.queryByText("calendar.google.com/…cdef")).toBeNull());
  });

  it("stops at the limit", async () => {
    const feeds = [0, 1, 2, 3, 4].map((slot) => ({ ...google, slot, masked: `host${slot}.example.com` }));
    ipc.getCalendarStatus.mockResolvedValue(status(feeds));
    render(<CalendarSettings />);
    expect(await screen.findByText(/up to 5 calendars/)).toBeInTheDocument();
    expect(screen.getByLabelText("Calendar link")).toBeDisabled();
  });
});
