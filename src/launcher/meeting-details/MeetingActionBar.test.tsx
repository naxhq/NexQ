import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MeetingHeader } from "./MeetingHeader";
import { MeetingTabBar } from "./MeetingTabBar";
import { useConfigStore } from "../../stores/configStore";
import { useMeetingStore } from "../../stores/meetingStore";
import { useJobStore } from "../../stores/jobStore";
import { announceMeetingScope, useWorkspaceStore } from "../../stores/workspaceStore";
import { DEFAULT_SPEAKERS } from "../../lib/speakers";
import * as peopleSettings from "../../settings/peopleSettings";
import { mockBackend } from "../../workspace/testUtils";
import type { Meeting } from "../../lib/types";
import type { MeetingStats } from "../../hooks/useMeetingStats";

const meeting = {
  id: "m1",
  title: "Standup",
  start_time: "2026-11-30T14:05:00Z",
  end_time: "2026-11-30T14:35:00Z",
  duration_seconds: 1800,
  workspace_id: "acme",
  transcript: [{ id: "s0", text: "hello", speaker: "Them", timestamp_ms: 1, is_final: true, confidence: 1 }],
  ai_interactions: [],
  summary: null,
  config_snapshot: null,
} as unknown as Meeting;

const stats = { durationDisplay: "30m", wordCount: 0, wordsPerMinute: 0, speakerBreakdown: [] } as unknown as MeetingStats;

function renderHeader(over: Partial<Meeting> = {}, ai: Parameters<typeof MeetingHeader>[0]["ai"] = {}) {
  return render(<MeetingHeader meeting={{ ...meeting, ...over } as Meeting} stats={stats} onBack={() => {}} onTitleChanged={() => {}} ai={ai} />);
}
const toolbar = () => screen.getByRole("group", { name: "Meeting actions" });
const group = (name: string) => within(toolbar()).getByRole("group", { name });

beforeEach(() => {
  mockBackend({ get_memory_settings: { provider: null, model: null, effort: null } });
  useWorkspaceStore.setState({ workspaces: [] });
  useMeetingStore.setState({ activeMeeting: null, aiPrivateNow: {} });
  useJobStore.setState({ jobs: {} });
  useConfigStore.setState({ speakers: DEFAULT_SPEAKERS });
});
afterEach(cleanup);

describe("the action row of a past meeting", () => {
  it("has three groups: AI, Organize and Share, each with its buttons", () => {
    renderHeader();
    expect(within(group("AI")).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["AI actions"]);
    const organize = group("Organize");
    expect(within(organize).getByRole("button", { name: "Keep" })).toBeInTheDocument();
    expect(within(organize).getByRole("button", { name: "Workspace" })).toBeInTheDocument();
    expect(within(organize).getByRole("switch", { name: "Keep out of AI" })).toBeInTheDocument();
    expect(within(group("Share")).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Export meeting"]);
  });

  it("gives every control an icon and a name, and no native title", () => {
    renderHeader();
    const controls = [...within(toolbar()).getAllByRole("button"), ...within(toolbar()).getAllByRole("switch")];
    expect(controls).toHaveLength(5);
    for (const c of controls) {
      expect(c).not.toHaveAttribute("title");
      expect(c.getAttribute("aria-label")).toBeTruthy();
      expect(c.querySelector("svg")).not.toBeNull();
      // the words are in the page too, so the row can show them or hide them without changing the name
      expect(c.querySelector(".meeting-actions-label")).not.toBeNull();
    }
  });

  it("sits beside the title, with the stats on a line of their own after both", () => {
    renderHeader();
    const line = toolbar().parentElement!;
    const stats = line.lastElementChild!;
    expect(line.firstElementChild).toContainElement(screen.getByRole("heading", { name: "Standup" }));
    expect(stats).toHaveTextContent("30m");
    expect(stats.className).toContain("basis-full");
    expect(line.firstElementChild).not.toContainElement(stats as HTMLElement);
  });

  it("marks only Keep out of AI as the words that leave first", () => {
    renderHeader();
    const long = toolbar().querySelectorAll(".meeting-actions-label-long");
    expect([...long].map((l) => l.textContent)).toEqual(["Keep out of AI"]);
  });

  it("tints the AI trigger violet", () => {
    renderHeader();
    expect(within(group("AI")).getByRole("button", { name: "AI actions" }).className).toContain("--violet-text");
  });

  it("says what each control does on hover, with its name", async () => {
    renderHeader();
    await userEvent.hover(within(group("Organize")).getByRole("button", { name: "Workspace" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/Workspace.*(Move|File)/s);
    await userEvent.unhover(within(group("Organize")).getByRole("button", { name: "Workspace" }));
    await userEvent.hover(within(group("Share")).getByRole("button", { name: "Export meeting" }));
    await waitFor(() => expect(screen.getByRole("tooltip")).toHaveTextContent(/Export.*Save this meeting as a Markdown, subtitle or JSON file/s));
  });

  it("shows Keep as a pressed toggle that reads as on", () => {
    renderHeader({ keep_forever: true });
    const keep = within(group("Organize")).getByRole("button", { name: "Kept" });
    expect(keep).toHaveAttribute("aria-pressed", "true");
    expect(keep.className).toContain("text-primary");
  });

  it("shows Keep out of AI as a switch that reads as on", () => {
    renderHeader({ ai_private: true } as never);
    const sw = within(group("Organize")).getByRole("switch", { name: "Keep out of AI" });
    expect(sw).toHaveAttribute("aria-checked", "true");
    expect(sw.className).toContain("text-primary");
  });

  it("updates the checked workspace when the list moves the open meeting", async () => {
    useWorkspaceStore.setState({
      workspaces: [
        { id: "general", name: "General", is_default: true, archived: false },
        { id: "acme", name: "Acme", is_default: false, archived: false },
      ] as never,
    });
    renderHeader();
    await act(async () => announceMeetingScope({ meetingId: "m1", home: "general", borrowed: [] }));
    await userEvent.click(within(group("Organize")).getByRole("button", { name: "Workspace" }));
    expect(screen.getByRole("menuitemcheckbox", { name: "General" })).toHaveAttribute("aria-checked", "true");
  });

  it("has a Workspace menu that lists the workspaces under a heading", async () => {
    useWorkspaceStore.setState({
      workspaces: [
        { id: "general", name: "General", is_default: true, archived: false },
        { id: "acme", name: "Acme", is_default: false, archived: false },
      ] as never,
    });
    renderHeader();
    await userEvent.click(within(group("Organize")).getByRole("button", { name: "Workspace" }));
    const menu = screen.getByRole("menu", { name: "Move to workspace" });
    expect(menu.querySelector("[data-menu-section]")).toHaveTextContent("Move to workspace");
    const here = within(menu).getByRole("menuitemcheckbox", { name: "Acme" });
    expect(here).toHaveAttribute("aria-checked", "true");
    // every item says what it does; the one it is filed in says so and can't be chosen
    expect(here).toHaveAccessibleDescription("This meeting is already filed in Acme.");
    await userEvent.hover(within(menu).getByRole("menuitemcheckbox", { name: "General" }));
    await waitFor(() => expect(screen.getAllByRole("tooltip").map((x) => x.textContent).join(" ")).toContain("Moves this meeting to General."));
  });
});

describe("the AI menu of a past meeting", () => {
  const open = async () => userEvent.click(within(group("AI")).getByRole("button", { name: "AI actions" }));

  it("holds the summary, action items, bookmarks, memory, people and the memory model, in two sections with violet icons", async () => {
    useConfigStore.setState({ speakers: { ...DEFAULT_SPEAKERS, enabled: true, recognizePeople: true } });
    renderHeader({}, { onGenerateSummary: vi.fn(), onExtractActions: vi.fn(), onSuggestBookmarks: vi.fn(), onRecognizePeople: vi.fn() });
    await open();
    const menu = screen.getByRole("menu", { name: "AI actions" });
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent?.replace(/\s+/g, " ").trim())).toEqual([
      "Generate summary",
      "Extract action items",
      "Suggest bookmarks",
      "Suggest memory",
      "Recognize people",
      expect.stringMatching(/^Memory model…/),
    ]);
    expect(Array.from(menu.querySelectorAll("[data-menu-section]")).map((h) => h.textContent)).toEqual(["From the transcript", "Memory and people"]);
    for (const item of within(menu).getAllByRole("menuitem")) expect(item.querySelector("svg")).not.toBeNull();
    for (const name of ["Generate summary", "Extract action items", "Suggest bookmarks", "Suggest memory", "Recognize people"]) {
      expect(within(menu).getByRole("menuitem", { name }).querySelector("svg")).toHaveClass("text-violet-400");
    }
  });

  it("explains each action on hover and says it sends the transcript to the model", async () => {
    renderHeader({}, { onGenerateSummary: vi.fn(), onExtractActions: vi.fn(), onSuggestBookmarks: vi.fn() });
    await open();
    const seen = async (name: string, text: RegExp) => {
      await userEvent.hover(screen.getByRole("menuitem", { name }));
      await waitFor(() => expect(screen.getAllByRole("tooltip").map((x) => x.textContent).join(" ")).toMatch(text));
    };
    await seen("Generate summary", /Writes the summary of this meeting with your AI model\. It sends the transcript to that model\./);
    await seen("Extract action items", /Finds the action items in this meeting with your AI model/);
    await seen("Suggest bookmarks", /Suggests bookmarks for the key moments of this meeting with your AI model/);
  });

  it("runs the action that was chosen", async () => {
    const onGenerateSummary = vi.fn();
    renderHeader({}, { onGenerateSummary });
    await open();
    await userEvent.click(screen.getByRole("menuitem", { name: "Generate summary" }));
    expect(onGenerateSummary).toHaveBeenCalledTimes(1);
  });

  it("offers Regenerate once there is a summary", async () => {
    renderHeader({ summary: { overview: "x" } as never }, { onGenerateSummary: vi.fn() });
    await open();
    expect(screen.getByRole("menuitem", { name: "Regenerate summary" })).toBeInTheDocument();
  });

  it("is off for a meeting with no transcript, and Suggest memory says why", async () => {
    renderHeader({ transcript: [] }, { onGenerateSummary: vi.fn(), onExtractActions: vi.fn() });
    await open();
    expect(screen.getByRole("menuitem", { name: "Generate summary" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitem", { name: "Extract action items" })).toHaveAttribute("aria-disabled", "true");
    const memory = screen.getByRole("menuitem", { name: "Suggest memory" });
    expect(memory).toHaveAttribute("aria-disabled", "true");
    await userEvent.hover(memory);
    await waitFor(() => expect(screen.getAllByRole("tooltip").map((x) => x.textContent).join(" ")).toContain("This meeting has no transcript to read."));
  });

  it("spins the trigger while any of them runs", async () => {
    const view = renderHeader({}, { isSummaryGenerating: false });
    const trigger = () => within(group("AI")).getByRole("button", { name: "AI actions" });
    expect(trigger()).not.toHaveAttribute("aria-busy");
    expect(trigger().querySelector("svg.animate-spin")).toBeNull();
    view.rerender(<MeetingHeader meeting={meeting} stats={stats} onBack={() => {}} onTitleChanged={() => {}} ai={{ isActionsExtracting: true }} />);
    expect(trigger()).toHaveAttribute("aria-busy", "true");
    expect(trigger().querySelector("svg.animate-spin")).not.toBeNull();
  });

  describe("Recognize people", () => {
    const setOn = (on: boolean) => useConfigStore.setState({ speakers: { ...DEFAULT_SPEAKERS, enabled: on, recognizePeople: on } });

    it("starts the same job as the meetings list, with this meeting's id", async () => {
      setOn(true);
      const onRecognizePeople = vi.fn();
      renderHeader({}, { onRecognizePeople });
      await open();
      await userEvent.click(screen.getByRole("menuitem", { name: "Recognize people" }));
      expect(onRecognizePeople).toHaveBeenCalledWith("m1");
    });

    it("is off when it is off in Settings, says so, and offers the way to Settings", async () => {
      setOn(false);
      const onRecognizePeople = vi.fn();
      const openSettings = vi.spyOn(peopleSettings, "openPeopleSettings").mockImplementation(() => {});
      renderHeader({}, { onRecognizePeople });
      await open();
      const item = screen.getByRole("menuitem", { name: "Recognize people" });
      expect(item).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(item);
      expect(onRecognizePeople).not.toHaveBeenCalled();
      await userEvent.hover(item);
      await waitFor(() => expect(screen.getAllByRole("tooltip").map((x) => x.textContent).join(" ")).toContain("Turn on \"Recognize people I've named\" in Settings"));
      fireEvent.click(screen.getByRole("menuitem", { name: "Open Settings" }));
      expect(openSettings).toHaveBeenCalledTimes(1);
      openSettings.mockRestore();
    });

    it("is off while the meeting is still live", async () => {
      setOn(true);
      useMeetingStore.setState({ activeMeeting: { id: "m1" } as never });
      renderHeader({}, { onRecognizePeople: vi.fn() });
      await open();
      expect(screen.getByRole("menuitem", { name: "Recognize people" })).toHaveAttribute("aria-disabled", "true");
    });

    it("is not in the menu where it can't run", async () => {
      setOn(true);
      renderHeader({}, {});
      await open();
      expect(screen.queryByRole("menuitem", { name: "Recognize people" })).toBeNull();
    });

    it("spins the trigger and reads as running while the job runs", async () => {
      setOn(true);
      renderHeader({}, { onRecognizePeople: vi.fn() });
      act(() =>
        useJobStore.setState({
          jobs: { j1: { id: "j1", kind: "speakers", meeting_id: "m1", recognize: true, created_at: "2026-12-01T10:00:00Z" } as never },
        }),
      );
      const trigger = within(group("AI")).getByRole("button", { name: "AI actions" });
      expect(trigger).toHaveAttribute("aria-busy", "true");
      await userEvent.click(trigger);
      expect(screen.getByRole("menuitem", { name: "Recognizing people" })).toHaveAttribute("aria-disabled", "true");
    });
  });
});

describe("the tab bar", () => {
  it("keeps the tabs only: the AI menu and Export moved to the action row", () => {
    render(<MeetingTabBar activeTab="transcript" setActiveTab={() => {}} meeting={meeting} showAsk />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Transcript1", "Summary", "Notes", "Ask", "AI Log", "Speakers", "Actions", "Bookmarks"]);
    expect(screen.queryByRole("button", { name: "AI actions" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Export meeting" })).toBeNull();
  });
});
