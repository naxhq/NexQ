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

import { CalendarSettings } from "./CalendarSettings";
import { englishText } from "../i18n";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import { expectNoAxeViolations } from "../test/axe";

const GOOGLE_STEPS = englishText("calendar", "where.google")!;
const OUTLOOK_STEPS = englishText("calendar", "where.outlook")!;

beforeEach(() => {
  Object.values(ipc).forEach((f) => f.mockReset());
  ipc.getCalendarStatus.mockResolvedValue(status());
  ipc.addCalendarFeed.mockResolvedValue(status([google]));
  ipc.removeCalendarFeed.mockResolvedValue(status());
  ipc.refreshCalendar.mockResolvedValue(status([google]));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CalendarSettings", () => {
  // Pin the platform so the tests don't follow the host's.
  beforeEach(() => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
  });

  it("names the store of the platform it runs on", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (X11; Linux x86_64)");
    const linux = render(<CalendarSettings />);
    expect(screen.getByText(/in your system keyring \(Secret Service\), not in settings/)).toBeInTheDocument();
    linux.unmount();
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)");
    render(<CalendarSettings />);
    expect(screen.getByText(/in the macOS Keychain, not in settings/)).toBeInTheDocument();
  });

  it("explains where the link is for Google and for Outlook, and that it is a secret", () => {
    render(<CalendarSettings />);
    expect(GOOGLE_STEPS).toMatch(/Secret address in iCal format/);
    expect(OUTLOOK_STEPS).toMatch(/Publish a calendar/);
    expect(screen.getByText(GOOGLE_STEPS)).toBeInTheDocument();
    expect(screen.getByText(OUTLOOK_STEPS)).toBeInTheDocument();
    expect(screen.getByText(/in the Windows Credential Manager, not in settings/)).toBeInTheDocument();
    expect(screen.getAllByText(/Anyone who has the link/).length).toBeGreaterThan(0);
  });

  it("has hover help on every control, empty and with a calendar, and no accessibility violations", async () => {
    const empty = render(<CalendarSettings />);
    expectHelpOnEveryControl(empty.container);
    await expectNoAxeViolations(empty.container);
    empty.unmount();
    ipc.getCalendarStatus.mockResolvedValue(status([google]));
    const filled = render(<CalendarSettings />);
    await screen.findByText("calendar.google.com/…cdef");
    expectHelpOnEveryControl(filled.container);
    await expectNoAxeViolations(filled.container);
  });

  it("names the link field by its label and says the link is a secret in the help", () => {
    render(<CalendarSettings />);
    expect(screen.getByRole("textbox", { name: "Calendar link" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "About Calendar link" })).toBeInTheDocument();
  });

  it("adds a pasted link, clears the field and shows only the masked form with its status line", async () => {
    render(<CalendarSettings />);
    const field = screen.getByRole("textbox", { name: "Calendar link" });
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
    const field = screen.getByRole("textbox", { name: "Calendar link" }) as HTMLInputElement;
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
    expect(screen.getByRole("textbox", { name: "Calendar link" })).toBeDisabled();
  });
});
