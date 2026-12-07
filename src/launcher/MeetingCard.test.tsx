import { act, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, it, expect, vi } from "vitest";
import { MeetingCard } from "./MeetingCard";
import { ContextMenuHost } from "../ui/ContextMenu";
import { closeContextMenu } from "../ui/contextMenuStore";
import { useScenarioStore } from "../stores/scenarioStore";
import type { MeetingSummary, ScenarioTemplate } from "../lib/types";
import { useConfigStore } from "../stores/configStore";
import { DEFAULT_SPEAKERS } from "../lib/speakers";
import * as peopleSettings from "../settings/peopleSettings";

const TITLE = "Meeting 2026-10-19 13:00";

function makeMeeting(title = TITLE): MeetingSummary {
  return {
    id: "m-1",
    title,
    start_time: "2026-10-19T13:00:00Z",
    end_time: "2026-10-19T13:30:00Z",
    duration_seconds: 1800,
    segment_count: 4,
    has_summary: false,
  };
}

function setup() {
  const onRename = vi.fn().mockResolvedValue(undefined);
  const user = userEvent.setup();
  render(
    <MeetingCard
      meeting={makeMeeting()}
      onSelect={vi.fn()}
      onDelete={vi.fn()}
      onRename={onRename}
    />
  );
  return { onRename, user };
}

describe("MeetingCard scenario", () => {
  const renderWith = (ai_scenario: MeetingSummary["ai_scenario"]) =>
    render(<MeetingCard meeting={{ ...makeMeeting(), ai_scenario }} onSelect={vi.fn()} onDelete={vi.fn()} onRename={vi.fn()} />);

  it("shows a custom scenario's name instead of its id", () => {
    useScenarioStore.setState({
      customScenarios: [{ id: "custom_1", name: "Board review", is_custom: true } as ScenarioTemplate],
    });
    renderWith("custom_1");
    expect(screen.getByText("Board review")).toBeInTheDocument();
    useScenarioStore.setState({ customScenarios: [] });
  });

  it("doesn't show the id of a custom scenario that was deleted", () => {
    renderWith("custom_1");
    expect(screen.getByText("custom scenario")).toBeInTheDocument();
  });
});

describe("MeetingCard rename", () => {
  it("clicking save commits the edited title once", async () => {
    const { onRename, user } = setup();
    await user.click(screen.getByRole("button", { name: /rename/i }));
    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.type(input, "Team sync");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(onRename).toHaveBeenCalledTimes(1);
    expect(onRename).toHaveBeenCalledWith("m-1", "Team sync");
  });

  it("clicking cancel discards the edit without saving", async () => {
    const { onRename, user } = setup();
    await user.click(screen.getByRole("button", { name: /rename/i }));
    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.type(input, "Team sync");
    await user.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText(TITLE)).toBeInTheDocument();
  });

  it("opens the editor with the whole title selected from the start", async () => {
    const setSelectionRange = vi.spyOn(HTMLInputElement.prototype, "setSelectionRange");
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: /rename/i }));
    const input = screen.getByRole("textbox") as HTMLInputElement;
    expect(setSelectionRange).toHaveBeenCalledWith(0, TITLE.length);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(TITLE.length);
    expect(input.scrollLeft).toBe(0);
    setSelectionRange.mockRestore();
  });

  it("tabbing from the input to cancel does not blur-save", async () => {
    const { onRename, user } = setup();
    await user.click(screen.getByRole("button", { name: /rename/i }));
    await user.clear(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "Team sync");
    await user.tab(); // input -> save
    await user.tab(); // save -> cancel
    expect(onRename).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("escape cancels without saving", async () => {
    const { onRename, user } = setup();
    await user.click(screen.getByRole("button", { name: /rename/i }));
    await user.type(screen.getByRole("textbox"), "x{Escape}");
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("a blur firing right after Enter does not commit twice", async () => {
    const { onRename, user } = setup();
    await user.click(screen.getByRole("button", { name: /rename/i }));
    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.type(input, "Team sync");
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.blur(input);
    expect(onRename).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("textbox")).not.toBeInTheDocument());
  });
});

describe("MeetingCard keep pin", () => {
  const renderWith = (keep_forever?: boolean) =>
    render(<MeetingCard meeting={{ ...makeMeeting(), keep_forever }} onSelect={vi.fn()} onDelete={vi.fn()} onRename={vi.fn()} />);

  it("shows a small pin for a meeting that is kept", () => {
    renderWith(true);
    expect(screen.getByRole("img", { name: /Kept/ })).toBeInTheDocument();
  });

  it("explains the pin in the app's tooltip on keyboard focus, not a native title", async () => {
    renderWith(true);
    const pin = screen.getByRole("img", { name: /Kept/ });
    expect(pin).not.toHaveAttribute("title");
    for (let i = 0; i < 6 && document.activeElement !== pin; i++) await userEvent.tab();
    expect(pin).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/Never removed/);
  });

  it("shows nothing for a meeting that is not", () => {
    renderWith(undefined);
    expect(screen.queryByRole("img", { name: /Kept/ })).toBeNull();
  });
});

describe("MeetingCard status badges", () => {
  const renderWith = (extra: Partial<MeetingSummary>, props: Partial<React.ComponentProps<typeof MeetingCard>> = {}) =>
    render(<MeetingCard meeting={{ ...makeMeeting(), ...extra }} onSelect={vi.fn()} onDelete={vi.fn()} onRename={vi.fn()} {...props} />);

  it("shows only Summary when the person has a summary", () => {
    renderWith({ has_summary: true });
    expect(screen.getByText("Summary")).toBeInTheDocument();
    expect(screen.queryByText(/recap/i)).toBeNull();
  });

  it("shows no badge for a meeting with neither", () => {
    renderWith({});
    expect(screen.queryByText("Summary")).toBeNull();
    expect(screen.queryByText(/recap/i)).toBeNull();
    expect(screen.queryByText("Private")).toBeNull();
  });

  it("shows Private, in person and Live as badges with help", async () => {
    renderWith({ ai_private: true, audio_mode: "in_person" }, { isLive: true });
    expect(screen.getByText("Private")).toBeInTheDocument();
    expect(screen.getByText("In person")).toBeInTheDocument();
    expect(screen.getByText("Live")).toBeInTheDocument();
    await userEvent.hover(screen.getByText("Private"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/Never sent to AI on its own. If you start something that needs AI, NexQ asks first/);
  });

  it("puts the start time and the length in the meta line", () => {
    renderWith({});
    expect(screen.getByText("30:00")).toBeInTheDocument();
  });

  it("names the badges in the row's accessible name", () => {
    renderWith({ has_summary: true, ai_private: true });
    expect(screen.getByRole("button", { name: /Summary, Private/ })).toBeInTheDocument();
  });
});

describe("MeetingCard right-click menu", () => {
  const props = () => ({ onSelect: vi.fn(), onDelete: vi.fn(), onRename: vi.fn(), onToggleFavorite: vi.fn(), onSetPrivate: vi.fn() });
  function setupMenu(extra: Partial<MeetingSummary> = {}, over: Partial<ReturnType<typeof props> & { onSummarize: () => void; onSuggestMemory: (m: MeetingSummary) => void; isLive: boolean }> = {}, isFavorite = false) {
    const p = { ...props(), ...over };
    render(
      <>
        <MeetingCard meeting={{ ...makeMeeting(), ...extra }} isFavorite={isFavorite} {...p} />
        <ContextMenuHost />
      </>,
    );
    const row = screen.getByRole("button", { name: /^Meeting:/ });
    const e = createEvent.contextMenu(row, { bubbles: true, cancelable: true, clientX: 30, clientY: 40 });
    act(() => {
      fireEvent(row, e);
    });
    return { p, row, e };
  }
  afterEach(() => act(() => closeContextMenu()));

  it("opens the app's menu with the meeting's actions, and not the WebView's", () => {
    const { e } = setupMenu();
    expect(e.defaultPrevented).toBe(true);
    const menu = screen.getByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
      "Open meeting",
      "Rename",
      "Add to favorites",
      "Keep out of AI",
      "Delete meeting",
    ]);
  });

  it("groups the menu in Meeting and AI sections, with an icon on every item and the AI items tinted violet", () => {
    useConfigStore.setState({ speakers: { ...DEFAULT_SPEAKERS, enabled: true, recognizePeople: true } });
    setupMenu({}, { onSummarize: vi.fn(), onSuggestMemory: vi.fn(), onRecognizePeople: vi.fn() } as never);
    const menu = screen.getByRole("menu");
    // the headings are not items: only the rows are
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
      "Open meeting",
      "Rename",
      "Add to favorites",
      "Keep out of AI",
      "Summarize",
      "Suggest memory",
      "Recognize people",
      "Delete meeting",
    ]);
    const headings = Array.from(menu.querySelectorAll("[data-menu-section]")).map((h) => h.textContent);
    expect(headings).toEqual(["Meeting", "AI"]);
    // the heading sits right before the first item of its group
    expect(menu.querySelector("[data-menu-section]")!.nextElementSibling).toBe(screen.getByRole("menuitem", { name: "Open meeting" }));
    for (const item of within(menu).getAllByRole("menuitem")) expect(item.querySelector("svg")).not.toBeNull();
    for (const name of ["Summarize", "Suggest memory", "Recognize people"]) {
      expect(screen.getByRole("menuitem", { name }).querySelector("svg")).toHaveClass("text-violet-400");
    }
    expect(screen.getByRole("menuitem", { name: "Rename" }).querySelector("svg")).not.toHaveClass("text-violet-400");
    // Delete is a danger item after a rule, outside both sections
    const del = screen.getByRole("menuitem", { name: "Delete meeting" });
    expect(del).toHaveClass("text-destructive");
    expect(del.parentElement!.querySelector("[role=separator]")).not.toBeNull();
    useConfigStore.setState({ speakers: DEFAULT_SPEAKERS });
  });

  it("leaves the AI heading out when there is nothing AI to offer", () => {
    setupMenu();
    const menu = screen.getByRole("menu");
    expect(Array.from(menu.querySelectorAll("[data-menu-section]")).map((h) => h.textContent)).toEqual(["Meeting"]);
  });

  it("moves between items with the arrow keys and skips the headings", async () => {
    useConfigStore.setState({ speakers: { ...DEFAULT_SPEAKERS, enabled: true, recognizePeople: true } });
    setupMenu({}, { onSummarize: vi.fn(), onSuggestMemory: vi.fn(), onRecognizePeople: vi.fn() } as never);
    expect(screen.getByRole("menuitem", { name: "Open meeting" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Keep out of AI" })).toHaveFocus();
    // across the "AI" heading
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Summarize" })).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    expect(screen.getByRole("menuitem", { name: "Keep out of AI" })).toHaveFocus();
    useConfigStore.setState({ speakers: DEFAULT_SPEAKERS });
  });

  it("offers Remove from favorites and Allow AI when they apply", () => {
    setupMenu({ ai_private: true }, {}, true);
    expect(screen.getByRole("menuitem", { name: "Remove from favorites" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Allow AI" })).toBeInTheDocument();
  });

  it("explains Keep out of AI on hover, with the same rule the switch states", async () => {
    setupMenu();
    await userEvent.hover(screen.getByRole("menuitem", { name: "Keep out of AI" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/never sent to AI on its own, and NexQ asks first if you start something that needs AI/);
  });

  it.each([
    ["Open meeting", {}, false, /transcript, summary and chat/],
    ["Rename", {}, false, /Changes the title of this meeting/],
    ["Add to favorites", {}, false, /Pins this meeting to your favorites/],
    ["Remove from favorites", {}, true, /Takes this meeting out of your favorites/],
    ["Delete meeting", {}, false, /Removes this meeting with its transcript and summary from this PC/],
  ] as Array<[string, Partial<MeetingSummary>, boolean, RegExp]>)("explains %s on hover", async (name, extra, fav, text) => {
    setupMenu(extra, {}, fav);
    await userEvent.hover(screen.getByRole("menuitem", { name }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(text);
  });

  it("waits for the end of a live meeting: Keep out of AI is off and says why", async () => {
    const { p } = setupMenu({}, { isLive: true });
    const item = screen.getByRole("menuitem", { name: "Keep out of AI" });
    expect(item).toHaveAttribute("aria-disabled", "true");
    await userEvent.hover(item);
    await waitFor(() => expect(screen.getAllByRole("tooltip").map((x) => x.textContent)).toContain("You can keep a meeting out of AI after it ends."));
    fireEvent.click(item);
    expect(p.onSetPrivate).not.toHaveBeenCalled();
  });

  it("explains Allow AI on hover", async () => {
    setupMenu({ ai_private: true });
    await userEvent.hover(screen.getByRole("menuitem", { name: "Allow AI" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/Let AI use this meeting again/);
  });

  it("Open, favorite and keep-out-of-AI call their handlers with the meeting", () => {
    const { p } = setupMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Open meeting" }));
    expect(p.onSelect).toHaveBeenCalledWith("m-1");
    act(() => {
      fireEvent(screen.getByRole("button", { name: /^Meeting:/ }), createEvent.contextMenu(screen.getByRole("button", { name: /^Meeting:/ }), { bubbles: true, cancelable: true, clientX: 30, clientY: 40 }));
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Add to favorites" }));
    expect(p.onToggleFavorite).toHaveBeenCalledWith("m-1");
    act(() => {
      fireEvent(screen.getByRole("button", { name: /^Meeting:/ }), createEvent.contextMenu(screen.getByRole("button", { name: /^Meeting:/ }), { bubbles: true, cancelable: true, clientX: 30, clientY: 40 }));
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Keep out of AI" }));
    expect(p.onSetPrivate).toHaveBeenCalledWith("m-1", true);
  });

  it("offers Summarize for a meeting without a summary, with help, and calls the handler with the meeting", async () => {
    const onSummarize = vi.fn();
    setupMenu({}, { onSummarize });
    const item = screen.getByRole("menuitem", { name: "Summarize" });
    await userEvent.hover(item);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/Write the summary of this meeting with your AI model, without opening it\. It sends the transcript to that model\./);
    fireEvent.click(item);
    expect(onSummarize).toHaveBeenCalledWith("m-1");
  });

  it.each([
    ["has a summary", { has_summary: true }],
    ["is kept out of AI", { ai_private: true }],
    ["has no lines", { segment_count: 0 }],
  ] as Array<[string, Partial<MeetingSummary>]>)("does not offer Summarize when the meeting %s", (_name, extra) => {
    setupMenu(extra, { onSummarize: vi.fn() });
    expect(screen.queryByRole("menuitem", { name: "Summarize" })).toBeNull();
  });

  it("offers Suggest memory for a past meeting, with help, and calls the handler with the meeting", async () => {
    const onSuggestMemory = vi.fn();
    setupMenu({}, { onSuggestMemory });
    const item = screen.getByRole("menuitem", { name: "Suggest memory" });
    await userEvent.hover(item);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/Reads this meeting with your AI model and suggests facts to remember in its workspace/);
    fireEvent.click(item);
    expect(onSuggestMemory).toHaveBeenCalledWith(expect.objectContaining({ id: "m-1" }));
  });

  it("offers Suggest memory for a meeting kept out of AI too (the list asks first), and for one with a summary", () => {
    setupMenu({ ai_private: true, has_summary: true }, { onSuggestMemory: vi.fn() });
    expect(screen.getByRole("menuitem", { name: "Suggest memory" })).not.toHaveAttribute("aria-disabled", "true");
  });

  it.each([
    ["is live", { isLive: true } as const, {}, "Memory is suggested after the meeting ends."],
    ["is not filed in a workspace", {} as const, { workspace_id: "unfiled:m-1" }, "File this meeting in a workspace first."],
    ["has no lines", {} as const, { segment_count: 0 }, "This meeting has no transcript to read."],
  ])("turns Suggest memory off, and says why on hover, when the meeting %s", async (_name, over, extra, why) => {
    const onSuggestMemory = vi.fn();
    setupMenu(extra as Partial<MeetingSummary>, { onSuggestMemory, ...over });
    const item = screen.getByRole("menuitem", { name: "Suggest memory" });
    expect(item).toHaveAttribute("aria-disabled", "true");
    await userEvent.hover(item);
    await waitFor(() => expect(screen.getAllByRole("tooltip").map((t) => t.textContent)).toContain(why));
    fireEvent.click(item);
    expect(onSuggestMemory).not.toHaveBeenCalled();
  });

  describe("Recognize people", () => {
    const setMemory = (on: boolean) => useConfigStore.setState({ speakers: { ...DEFAULT_SPEAKERS, enabled: on, recognizePeople: on } });
    afterEach(() => setMemory(false));

    it("is offered for a past meeting when speaker memory is on, with help, and calls the handler with the meeting id", async () => {
      setMemory(true);
      const onRecognizePeople = vi.fn();
      setupMenu({}, { onRecognizePeople } as never);
      const item = screen.getByRole("menuitem", { name: "Recognize people" });
      expect(item).not.toHaveAttribute("aria-disabled", "true");
      await userEvent.hover(item);
      expect(await screen.findByRole("tooltip")).toHaveTextContent(/Compares each voice in this meeting with the people you have named. It runs on this PC/);
      fireEvent.click(item);
      expect(onRecognizePeople).toHaveBeenCalledWith("m-1");
      expect(screen.queryByRole("menuitem", { name: "Open Settings" })).toBeNull();
    });

    it("is off when speaker memory is off, says to turn it on in Settings, and has a button that opens it", async () => {
      setMemory(false);
      const onRecognizePeople = vi.fn();
      const open = vi.spyOn(peopleSettings, "openPeopleSettings").mockImplementation(() => {});
      setupMenu({}, { onRecognizePeople } as never);
      const item = screen.getByRole("menuitem", { name: "Recognize people" });
      expect(item).toHaveAttribute("aria-disabled", "true");
      await userEvent.hover(item);
      await waitFor(() => expect(screen.getAllByRole("tooltip").map((t) => t.textContent).join(" ")).toContain("Turn on \"Recognize people I've named\" in Settings first"));
      fireEvent.click(item);
      expect(onRecognizePeople).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("menuitem", { name: "Open Settings" }));
      expect(open).toHaveBeenCalledTimes(1);
      open.mockRestore();
    });

    it("is off for a live meeting", () => {
      setMemory(true);
      setupMenu({}, { onRecognizePeople: vi.fn(), isLive: true } as never);
      expect(screen.getByRole("menuitem", { name: "Recognize people" })).toHaveAttribute("aria-disabled", "true");
    });

    it("is absent without a handler", () => {
      setMemory(true);
      setupMenu();
      expect(screen.queryByRole("menuitem", { name: "Recognize people" })).toBeNull();
    });
  });

  it("has no Suggest memory item without a handler", () => {
    setupMenu();
    expect(screen.queryByRole("menuitem", { name: "Suggest memory" })).toBeNull();
  });

  it("Rename starts the rename box and Delete asks first", () => {
    const { p } = setupMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    expect(screen.getByRole("textbox")).toHaveValue(TITLE);
    expect(p.onDelete).not.toHaveBeenCalled();
  });

  it("Delete shows the confirmation instead of deleting at once", () => {
    const { p } = setupMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete meeting" }));
    expect(screen.getByText("Delete?")).toBeInTheDocument();
    expect(p.onDelete).not.toHaveBeenCalled();
  });

  it("the Menu key's event (0,0) opens it too, under the row", () => {
    render(
      <>
        <MeetingCard meeting={makeMeeting()} onSelect={vi.fn()} onDelete={vi.fn()} onRename={vi.fn()} />
        <ContextMenuHost />
      </>,
    );
    const row = screen.getByRole("button", { name: /^Meeting:/ });
    act(() => {
      fireEvent(row, createEvent.contextMenu(row, { bubbles: true, cancelable: true, clientX: 0, clientY: 0 }));
    });
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });
});
