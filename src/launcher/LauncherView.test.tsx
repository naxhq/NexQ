import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));
vi.mock("../components/ServiceStatusBar", () => ({ ServiceStatusBar: () => null }));
const ended = vi.hoisted(() => ({ end: vi.fn(async () => true) }));
vi.mock("../hooks/useUpdater", () => ({ endMeetingFromThisWindow: ended.end }));

vi.mock("../workspace/chat/ChatPane", () => ({ ChatPane: () => null }));
// The reader's contents have their own tests: here only where it opens and how it closes.
vi.mock("./meeting-details/MeetingDetailsContainer", () => ({
  MeetingDetails: ({ meetingId, onBack }: { meetingId: string; onBack: () => void }) => (
    <div data-testid="reader">
      <span>Reading {meetingId}</span>
      <button onClick={onBack}>Back to workspace</button>
    </div>
  ),
}));

import { LauncherView } from "./LauncherView";
import { useMeetingStore } from "../stores/meetingStore";
import { useConfigStore } from "../stores/configStore";
import { SttSetupBlockedError } from "../lib/sttSetup";
import { meeting, mockBackend, seedWorkspaces, ws } from "../workspace/testUtils";
import { useWorkspaceStore } from "../stores/workspaceStore";

const start = vi.fn(async () => {});

beforeEach(() => {
  localStorage.clear();
  ended.end.mockClear();
  start.mockClear();
  mockBackend({ list_workspaces: [], list_workspace_meetings: { meetings: [], total: 0 } });
  seedWorkspaces(
    [ws({ id: "general", name: "General" }), ws({ id: "bio", name: "Biology", is_default: false, default_scenario: "interview" })],
    "bio",
  );
  useConfigStore.setState({ startOnLogin: false, rememberedMeetingSetup: null } as never);
  useMeetingStore.setState({ activeMeeting: null, selectedMeetingId: null, startMeetingFlow: start, recentMeetings: [] });
});
afterEach(() => cleanup());

describe("LauncherView starting meetings", () => {
  it("files a meeting in the open workspace with what the setup dialog chose", async () => {
    render(<LauncherView />);
    await userEvent.click(screen.getByRole("button", { name: "Start meeting" }));
    const setup = await screen.findByRole("dialog", { name: "Meeting setup" });
    await userEvent.click(within(setup).getByRole("button", { name: "In-Person Mic only, shared room" }));
    await userEvent.click(within(setup).getByRole("button", { name: "Start Meeting" }));
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    expect(start).toHaveBeenCalledWith(undefined, "in_person", "interview", { workspaceId: "bio", borrowed: [], roomMic: "default" });
  });

  it("End and start new keeps the mode, scenario and workspace that were chosen", async () => {
    useMeetingStore.setState({ activeMeeting: { id: "live", title: "Running call" } as never });
    render(<LauncherView />);
    await userEvent.click(screen.getByRole("button", { name: "Start meeting" }));
    const setup = await screen.findByRole("dialog", { name: "Meeting setup" });
    await userEvent.click(within(setup).getByRole("button", { name: "In-Person Mic only, shared room" }));
    await userEvent.click(within(setup).getByRole("radio", { name: "General" }));
    await userEvent.click(within(setup).getByRole("button", { name: "Start Meeting" }));

    const conflict = await screen.findByRole("dialog", { name: "Meeting in progress" });
    expect(conflict).toHaveTextContent("Running call");
    expect(start).not.toHaveBeenCalled();
    await userEvent.click(within(conflict).getByRole("button", { name: "End current and start new" }));
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    expect(ended.end).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith(undefined, "in_person", "team_meeting", { workspaceId: "general", borrowed: [], roomMic: "default" });
  });

  it("cancelling the conflict forgets the choice and starts nothing", async () => {
    useMeetingStore.setState({ activeMeeting: { id: "live", title: "Running call" } as never });
    render(<LauncherView />);
    await userEvent.click(screen.getByRole("button", { name: "Start meeting" }));
    const setup = await screen.findByRole("dialog", { name: "Meeting setup" });
    await userEvent.click(within(setup).getByRole("button", { name: "Start Meeting" }));
    const conflict = await screen.findByRole("dialog", { name: "Meeting in progress" });
    await userEvent.click(within(conflict).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Meeting in progress" })).toBeNull());
    expect(start).not.toHaveBeenCalled();
    expect(ended.end).not.toHaveBeenCalled();
  });

  it("does not start the new meeting when the running one could not be saved", async () => {
    ended.end.mockResolvedValueOnce(false);
    useMeetingStore.setState({ activeMeeting: { id: "live", title: "Running call" } as never });
    render(<LauncherView />);
    await userEvent.click(screen.getByRole("button", { name: "Start meeting" }));
    await userEvent.click(within(await screen.findByRole("dialog", { name: "Meeting setup" })).getByRole("button", { name: "Start Meeting" }));
    await userEvent.click(within(await screen.findByRole("dialog", { name: "Meeting in progress" })).getByRole("button", { name: "End current and start new" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Couldn't finish saving/);
    expect(start).not.toHaveBeenCalled();
  });

  it("never starts a meeting on its own when the app opens, even with Start on Login on", async () => {
    // A meeting starts from a detected call (its policy) or from the person, not from launching the app.
    useConfigStore.setState({ startOnLogin: true } as never);
    const { unmount } = render(<LauncherView />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(start).not.toHaveBeenCalled();
    unmount();
    render(<LauncherView />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(start).not.toHaveBeenCalled();
  });

  it("returns to the running meeting from the header", async () => {
    useMeetingStore.setState({ activeMeeting: { id: "live", title: "Running call" } as never });
    render(<LauncherView />);
    expect(screen.getAllByText("Running call").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Return to meeting/ })).toBeInTheDocument();
  });

  async function startOnce() {
    await userEvent.click(screen.getByRole("button", { name: "Start meeting" }));
    const setup = await screen.findByRole("dialog", { name: "Meeting setup" });
    await userEvent.click(within(setup).getByRole("button", { name: "Start Meeting" }));
  }

  it("a blocked Start is a toast only: no red inline alert on top of it", async () => {
    start.mockRejectedValueOnce(new SttSetupBlockedError({ them: { reason: "model", short: "No model" } } as never));
    render(<LauncherView />);
    await startOnce();
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Start meeting" })).not.toBeDisabled());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("another start failure shows inline, and it clears when the audio setup changes", async () => {
    start.mockRejectedValueOnce(new Error("Boom"));
    render(<LauncherView />);
    await startOnce();
    expect(await screen.findByRole("alert")).toHaveTextContent("Boom");
    act(() => useConfigStore.setState({ meetingAudioConfig: { you: {}, them: {} } as never }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("an inline start failure clears on the next start", async () => {
    start.mockRejectedValueOnce(new Error("Boom"));
    render(<LauncherView />);
    await startOnce();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await startOnce();
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});

describe("LauncherView list and reader", () => {
  const width = window.innerWidth;
  beforeEach(() => {
    // Wide: the Library is a panel beside the chat.
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
    mockBackend({
      list_workspaces: useWorkspaceStore.getState().workspaces,
      list_workspace_meetings: {
        meetings: [meeting({ id: "m1", title: "Weekly sync", workspace_id: "bio" }), meeting({ id: "m2", title: "Lab review", workspace_id: "bio" })],
        total: 2,
      },
    });
  });
  afterEach(() => Object.defineProperty(window, "innerWidth", { configurable: true, value: width }));

  const row = (title: string) => screen.findByRole("button", { name: new RegExp(`^Meeting: ${title},`) });

  it("opens a meeting beside the list, marks its row and moves the Library aside", async () => {
    render(<LauncherView />);
    expect(document.getElementById("region-library")).not.toBeNull();
    await userEvent.click(await row("Weekly sync"));

    expect(await screen.findByText("Reading m1")).toBeInTheDocument();
    // The list is still there, with the open meeting marked, and the other meetings one click away.
    expect(await row("Weekly sync")).toHaveAttribute("aria-current", "true");
    expect(await row("Lab review")).not.toHaveAttribute("aria-current");
    expect(document.getElementById("region-library")).toBeNull();
    expect(screen.queryByRole("link", { name: "Skip to Library" })).toBeNull();
    expect(screen.getByRole("link", { name: "Skip to meeting" })).toHaveAttribute("href", "#region-main");

    await userEvent.click(await row("Lab review"));
    expect(await screen.findByText("Reading m2")).toBeInTheDocument();
    expect(await row("Lab review")).toHaveAttribute("aria-current", "true");
  });

  it("Back closes the reader and brings the workspace home back, the list untouched", async () => {
    render(<LauncherView />);
    await userEvent.click(await row("Weekly sync"));
    await userEvent.click(await screen.findByRole("button", { name: "Back to workspace" }));

    expect(screen.queryByTestId("reader")).toBeNull();
    expect(useMeetingStore.getState().selectedMeetingId).toBeNull();
    expect(screen.getByRole("button", { name: "Start meeting" })).toBeInTheDocument();
    expect(document.getElementById("region-library")).not.toBeNull();
    expect(await row("Weekly sync")).not.toHaveAttribute("aria-current");
  });

  it("closes the reader only when its own meeting is deleted", async () => {
    render(<LauncherView />);
    await userEvent.click(await row("Weekly sync"));
    for (const title of ["Lab review", "Weekly sync"]) {
      const card = within(await row(title));
      await userEvent.click(card.getByRole("button", { name: "Delete meeting" }));
      await userEvent.click(card.getByRole("button", { name: "Confirm delete" }));
      expect(!!screen.queryByTestId("reader")).toBe(title === "Lab review");
    }
  });

  it.each([true, false])("checks whether a partial bulk delete removed the open meeting (gone=%s)", async (gone) => {
    mockBackend({
      list_workspaces: useWorkspaceStore.getState().workspaces,
      list_workspace_meetings: { meetings: [meeting({ id: "m1", title: "Weekly sync" }), meeting({ id: "m2", title: "Lab review" })], total: 2 },
      delete_workspace_meetings: { deleted: 1, failed: [{ id: gone ? "m2" : "m1", reason: "busy" }] },
      get_meeting_scope: () => {
        if (gone) throw { code: "meeting.gone" };
        return { meeting_id: "m1", home: "bio" };
      },
    });
    render(<LauncherView />);
    await userEvent.click(await row("Weekly sync"));
    await userEvent.click(screen.getByRole("button", { name: "Filter meetings" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete all meetings" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete 2 meetings" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(useMeetingStore.getState().selectedMeetingId).toBe(gone ? null : "m1");
  });

  it("Enter on a focused row opens it", async () => {
    render(<LauncherView />);
    (await row("Lab review")).focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByText("Reading m2")).toBeInTheDocument();
  });

  it("keeps the meeting query while switching rows and going Back", async () => {
    render(<LauncherView />);
    const search = screen.getByRole("searchbox", { name: "Search meetings" });
    await userEvent.type(search, "e");
    await userEvent.click(await row("Weekly sync"));
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(await screen.findByText("Reading m2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Back to workspace" }));
    expect(search).toHaveValue("e");
    expect(search).toBeInTheDocument();
  });

  it("switches meetings from the narrow window's slide-over", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 819 });
    useMeetingStore.setState({ selectedMeetingId: "m1" });
    render(<LauncherView />);
    await userEvent.click(screen.getByRole("button", { name: "Meetings in Biology" }));
    expect(await row("Weekly sync")).toHaveAttribute("aria-current", "true");
    await userEvent.click(await row("Lab review"));
    expect(await screen.findByText("Reading m2")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("returns to the current workspace when chosen again in the rail", async () => {
    render(<LauncherView />);
    await userEvent.click(await row("Weekly sync"));
    await userEvent.click(screen.getByRole("button", { name: "Biology" }));
    expect(screen.queryByTestId("reader")).toBeNull();
  });

  it("does not scroll the list back to the reader when starring another meeting", async () => {
    render(<LauncherView />);
    const selected = await row("Weekly sync");
    selected.scrollIntoView = vi.fn();
    await userEvent.click(selected);
    expect(selected.scrollIntoView).toHaveBeenCalledOnce();
    await userEvent.click(within(await row("Lab review")).getByRole("button", { name: "Add to favorites" }));
    expect(selected.scrollIntoView).toHaveBeenCalledOnce();
  });

  it("going to another workspace closes the reader", async () => {
    render(<LauncherView />);
    await userEvent.click(await row("Weekly sync"));
    expect(await screen.findByText("Reading m1")).toBeInTheDocument();
    act(() => useWorkspaceStore.getState().openWorkspace("general"));
    await waitFor(() => expect(screen.queryByTestId("reader")).toBeNull());
  });

  it("a meeting opened together with its workspace stays open", async () => {
    render(<LauncherView />);
    await row("Weekly sync");
    act(() => {
      useWorkspaceStore.getState().openWorkspace("general");
      useMeetingStore.getState().setSelectedMeetingId("m9");
    });
    expect(await screen.findByText("Reading m9")).toBeInTheDocument();
  });
});
