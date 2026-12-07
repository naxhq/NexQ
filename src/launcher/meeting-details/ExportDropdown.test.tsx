import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const exporters = vi.hoisted(() => ({
  exportMeetingAsMarkdown: vi.fn().mockResolvedValue(true),
  exportMeetingAsSRT: vi.fn().mockResolvedValue(true),
  exportMeetingAsVTT: vi.fn().mockResolvedValue(true),
  exportMeetingAsJSON: vi.fn().mockResolvedValue(true),
  exportMeetingScenario: vi.fn().mockResolvedValue(true),
}));
vi.mock("../../lib/export", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/export")>()), ...exporters }));

import { ExportDropdown } from "./ExportDropdown";
import type { Meeting } from "../../lib/types";

const meeting = { id: "m1", title: "Sync", start_time: "2026-11-30T14:05:00Z", transcript: [], ai_interactions: [], summary: null } as unknown as Meeting;

afterEach(() => {
  cleanup();
  Object.values(exporters).forEach((f) => f.mockClear());
});

describe("Export", () => {
  it("is the shared menu: an icon and the format on each row, the description on hover, under an Export as heading", async () => {
    render(<ExportDropdown meeting={meeting} />);
    await userEvent.click(screen.getByRole("button", { name: "Export meeting" }));
    const menu = screen.getByRole("menu", { name: "Export options" });
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Markdown", "SRT Subtitles", "WebVTT Subtitles", "JSON"]);
    expect(menu.querySelector("[data-menu-section]")).toHaveTextContent("Export as");
    for (const item of within(menu).getAllByRole("menuitem")) expect(item.querySelector("svg")).not.toBeNull();
    await userEvent.hover(within(menu).getByRole("menuitem", { name: "SRT Subtitles" }));
    await waitFor(() => expect(screen.getAllByRole("tooltip").map((x) => x.textContent).join(" ")).toContain("Timed subtitle file"));
  });

  it("exports in the chosen format", async () => {
    render(<ExportDropdown meeting={meeting} />);
    await userEvent.click(screen.getByRole("button", { name: "Export meeting" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "JSON" }));
    expect(exporters.exportMeetingAsJSON).toHaveBeenCalledWith(meeting);
    expect(exporters.exportMeetingAsMarkdown).not.toHaveBeenCalled();
  });

  it("adds the scenario's own format after a rule, for a meeting that has one", async () => {
    render(<ExportDropdown meeting={{ ...meeting, ai_scenario: "team_meeting" } as Meeting} />);
    await userEvent.click(screen.getByRole("button", { name: "Export meeting" }));
    const menu = screen.getByRole("menu");
    const items = within(menu).getAllByRole("menuitem");
    expect(items).toHaveLength(5);
    expect(menu.querySelectorAll("[role=separator]")).toHaveLength(1);
    await userEvent.click(items[4]);
    expect(exporters.exportMeetingScenario).toHaveBeenCalledTimes(1);
  });

  it("has no scenario format for an ordinary meeting", async () => {
    render(<ExportDropdown meeting={meeting} />);
    await userEvent.click(screen.getByRole("button", { name: "Export meeting" }));
    expect(screen.getByRole("menu").querySelectorAll("[role=separator]")).toHaveLength(0);
  });
});
