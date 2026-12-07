import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as IPC from "../lib/ipc";
import type { PersonInfo, PersonMeeting } from "../lib/types";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import { expectNoAxeViolations } from "../test/axe";

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));

const ipc = vi.hoisted(() => ({
  people: [] as unknown[],
  meetings: [] as unknown[],
  renamePerson: vi.fn(async (..._a: unknown[]) => true),
  mergePeople: vi.fn(async (..._a: unknown[]) => true),
  forgetPerson: vi.fn(async (..._a: unknown[]) => true),
  forgetEveryone: vi.fn(async () => {}),
}));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof IPC>()),
  listPeople: async () => ipc.people,
  listPersonMeetings: async () => ipc.meetings,
  renamePerson: (...a: unknown[]) => ipc.renamePerson(...a),
  mergePeople: (...a: unknown[]) => ipc.mergePeople(...a),
  forgetPerson: (...a: unknown[]) => ipc.forgetPerson(...a),
  forgetEveryone: () => ipc.forgetEveryone(),
}));

const nav = vi.hoisted(() => ({ openMeeting: vi.fn() }));
vi.mock("./peopleSettings", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  openMeetingFromSettings: (id: string) => nav.openMeeting(id),
}));

import { PeopleSection } from "./PeopleSection";
import { useConfigStore } from "../stores/configStore";

const person = (over: Partial<PersonInfo>): PersonInfo => ({
  id: "p1",
  name: "Erin",
  color: "#4a6cf7",
  suffix: null,
  meetings: 3,
  last_heard: "2026-03-04T10:00:00Z",
  positive_prints: 3,
  seconds: 120,
  is_self: false,
  confidence: 72,
  confidence_parts: { samples: 3, seconds: 120, agreement: 88 },
  created_at: "2026-01-01T10:00:00Z",
  ...over,
});

const meeting = (over: Partial<PersonMeeting>): PersonMeeting => ({
  meeting_id: "m1",
  title: "Weekly sync",
  start_time: "2026-03-04T10:00:00Z",
  duration_ms: 45 * 60_000,
  speaker_label: "Speaker 2",
  talk_ms: 125_000,
  voice_learned: true,
  ...over,
});

const initial = useConfigStore.getState();
const memory = (recognizePeople: boolean) => useConfigStore.setState({ speakers: { enabled: true, localOnly: false, recognizePeople } });

/** The names on the cards, in the order shown. */
const names = () => screen.getAllByTestId("person-row").map((li) => within(li).getAllByRole("button")[0].getAttribute("aria-label")?.replace(/^Open /, ""));

beforeEach(() => {
  ipc.people = [];
  ipc.meetings = [];
  nav.openMeeting.mockClear();
  for (const fn of [ipc.renamePerson, ipc.mergePeople, ipc.forgetPerson, ipc.forgetEveryone]) fn.mockClear();
  memory(true);
});
afterEach(() => {
  cleanup();
  useConfigStore.setState({ speakers: initial.speakers });
});

describe("People: the page", () => {
  it("is not shown while the switch is off and nobody is remembered", async () => {
    memory(false);
    const { container } = render(<PeopleSection />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("explains how people get added when there are none", async () => {
    render(<PeopleSection />);
    expect(await screen.findByText("No one remembered yet")).toBeInTheDocument();
    expect(screen.getByText(/Rename a speaker in a meeting/)).toBeInTheDocument();
    // the switch is on here: never tell the person to turn it on
    expect(screen.queryByText(/Turn on/)).toBeNull();
    expect(screen.queryByRole("button", { name: "More people actions" })).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("stays visible after the switch goes off while people are still remembered", async () => {
    memory(false);
    ipc.people = [person({})];
    render(<PeopleSection />);
    expect(await screen.findByText("Erin")).toBeInTheDocument();
  });

  it("shows a card per person with meetings, last heard and the voice confidence as a number", async () => {
    ipc.people = [person({}), person({ id: "p2", name: "Jack", meetings: 0, last_heard: null, confidence: 9 }), person({ id: "p3", name: "Jack", suffix: 2, meetings: 1, confidence: 45 })];
    render(<PeopleSection />);
    const cards = await screen.findAllByTestId("person-row");
    expect(cards).toHaveLength(3);
    expect(screen.getByTestId("people-count")).toHaveTextContent("3");
    const erin = cards.find((c) => within(c).queryByText("Erin"))!;
    expect(within(erin).getByText(/Meetings: 3/)).toBeInTheDocument();
    expect(within(erin).getByRole("meter", { name: "Voice confidence" })).toHaveAttribute("aria-valuenow", "72");
    expect(within(erin).getByText("72%")).toBeInTheDocument();
    // the fill is as wide as the number, in the person's color
    expect(within(erin).getByTestId("person-confidence-fill")).toHaveStyle({ width: "72%", backgroundColor: "#4a6cf7" });
    const never = cards.find((c) => within(c).queryByText(/Not in a saved meeting yet/))!;
    expect(within(never).getByText("9%")).toBeInTheDocument();
    expect(within(cards.find((c) => within(c).queryByText("Jack · 2"))!).getByText("45%")).toBeInTheDocument();
  });

  it("explains the number on hover: samples, seconds, agreement and how to raise it", async () => {
    ipc.people = [person({ confidence_parts: { samples: 4, seconds: 95, agreement: 81 } }), person({ id: "p2", name: "Mia", confidence_parts: { samples: 1, seconds: 12, agreement: null } })];
    const user = userEvent.setup();
    render(<PeopleSection />);
    const meters = await screen.findAllByTestId("person-confidence");
    await user.hover(meters[0]);
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("Voice confidence: 72%");
    expect(tip).toHaveTextContent("Voice samples: 4");
    expect(tip).toHaveTextContent("Agreement between samples: 81%");
    expect(tip).toHaveTextContent("To raise it, name this person in more meetings");
    await user.unhover(meters[0]);
    await user.hover(meters[1]);
    await waitFor(() => expect(screen.getByRole("tooltip")).toHaveTextContent("Agreement: needs 2 or more samples"));
  });

  it("lists your own voice first, as You, without rename, merge or forget", async () => {
    ipc.people = [person({}), person({ id: "you", name: "You", is_self: true, meetings: 31, confidence: 96 })];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await screen.findAllByTestId("person-row");
    expect(names()).toEqual(["You", "Erin"]);
    const you = screen.getAllByTestId("person-row")[0];
    expect(within(you).getByRole("button", { name: /Your voice/ })).toBeInTheDocument();
    expect(within(you).queryByRole("button", { name: /More actions/ })).toBeNull();
    // the dialog of You has no rename, merge or forget either
    await user.click(within(you).getByRole("button", { name: "Open You" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("button", { name: /^Rename/ })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /Merge/ })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /^Forget/ })).toBeNull();
  });
});

describe("People: search and sort", () => {
  const roster = () => [
    person({ id: "you", name: "You", is_self: true, meetings: 1, last_heard: "2026-01-01T00:00:00Z", confidence: 10, created_at: "2025-01-01T00:00:00Z" }),
    person({ id: "a", name: "Zoë", meetings: 5, last_heard: "2026-03-01T00:00:00Z", confidence: 40, created_at: "2026-02-01T00:00:00Z" }),
    person({ id: "b", name: "Anna", meetings: 9, last_heard: "2026-02-01T00:00:00Z", confidence: 90, created_at: "2026-03-01T00:00:00Z" }),
    person({ id: "c", name: "Müller", meetings: 2, last_heard: null, confidence: 65, created_at: null }),
  ];

  it("searches by name without caring for capitals or accents, and shows the count", async () => {
    ipc.people = roster();
    const user = userEvent.setup();
    render(<PeopleSection />);
    await screen.findAllByTestId("person-row");
    const box = screen.getByRole("searchbox", { name: "Search people" });
    await user.type(box, "MULLER");
    expect(names()).toEqual(["Müller"]);
    expect(screen.getByTestId("people-count")).toHaveTextContent("1 of 4");
    await user.clear(box);
    await user.type(box, "zoe");
    expect(names()).toEqual(["Zoë"]);
  });

  it("keeps You first in a search only when it matches", async () => {
    ipc.people = roster();
    const user = userEvent.setup();
    render(<PeopleSection />);
    await screen.findAllByTestId("person-row");
    await user.type(screen.getByRole("searchbox", { name: "Search people" }), "an");
    expect(names()).toEqual(["Anna"]);
    await user.clear(screen.getByRole("searchbox", { name: "Search people" }));
    await user.type(screen.getByRole("searchbox", { name: "Search people" }), "yo");
    expect(names()).toEqual(["You"]);
  });

  it("says so when nobody matches, and clears the search", async () => {
    ipc.people = roster();
    const user = userEvent.setup();
    render(<PeopleSection />);
    await screen.findAllByTestId("person-row");
    await user.type(screen.getByRole("searchbox", { name: "Search people" }), "qqq");
    expect(await screen.findByText("No one matches “qqq”")).toBeInTheDocument();
    expect(screen.queryAllByTestId("person-row")).toHaveLength(0);
    await user.click(screen.getAllByRole("button", { name: "Clear search" })[1]);
    expect(screen.getAllByTestId("person-row")).toHaveLength(4);
  });

  it.each([
    ["Name A to Z", ["You", "Anna", "Müller", "Zoë"]],
    ["Most meetings", ["You", "Anna", "Zoë", "Müller"]],
    ["Newest", ["You", "Anna", "Zoë", "Müller"]],
    ["Voice confidence", ["You", "Anna", "Müller", "Zoë"]],
    ["Last heard", ["You", "Zoë", "Anna", "Müller"]],
  ])("sorts by %s, You always first", async (option, expected) => {
    ipc.people = roster();
    const user = userEvent.setup();
    render(<PeopleSection />);
    await screen.findAllByTestId("person-row");
    // start from another order so "Last heard" is a real change too
    await user.click(screen.getByRole("combobox", { name: "Sort by" }));
    await user.click(await screen.findByRole("option", { name: option === "Name A to Z" ? "Most meetings" : "Name A to Z" }));
    await user.click(screen.getByRole("combobox", { name: "Sort by" }));
    await user.click(await screen.findByRole("option", { name: option }));
    expect(names()).toEqual(expected);
  });
});

describe("People: one person", () => {
  it("opens a dialog with the meetings as rich rows, and a row opens that meeting", async () => {
    ipc.people = [person({})];
    ipc.meetings = [meeting({}), meeting({ meeting_id: "m2", title: "Planning", start_time: "2026-03-05T10:00:00Z", voice_learned: false, speaker_label: null, talk_ms: null, duration_ms: null })];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "Open Erin" }));
    const dialog = await screen.findByRole("dialog", { name: "Erin" });
    const rows = await within(dialog).findAllByTestId("person-meeting");
    // newest first
    expect(rows[0]).toHaveTextContent("Planning");
    expect(rows[1]).toHaveTextContent("Weekly sync");
    expect(rows[1]).toHaveTextContent("45:00");
    expect(rows[1]).toHaveTextContent("As Speaker 2");
    expect(rows[1]).toHaveTextContent("Spoke 02:05");
    expect(within(rows[1]).getByText("Voice learned")).toBeInTheDocument();
    expect(within(rows[0]).queryByText("Voice learned")).toBeNull();
    // the confidence and its numbers
    expect(within(dialog).getByRole("meter", { name: "Voice confidence" })).toHaveAttribute("aria-valuenow", "72");
    expect(within(dialog).getByText("Voice samples: 3")).toBeInTheDocument();
    await user.click(rows[1]);
    expect(nav.openMeeting).toHaveBeenCalledWith("m1");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says so when the person has no meetings, and closes with Escape", async () => {
    ipc.people = [person({})];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "Open Erin" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("No saved meetings.")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renames in the dialog", async () => {
    ipc.people = [person({})];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "Open Erin" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Rename Erin" }));
    const field = within(dialog).getByRole("textbox", { name: "Rename Erin" });
    await user.clear(field);
    await user.type(field, "Erin Cole{Enter}");
    expect(ipc.renamePerson).toHaveBeenCalledWith("p1", "Erin Cole");
  });

  it("does not rename to the same name", async () => {
    ipc.people = [person({})];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "Open Erin" }));
    await user.click(await screen.findByRole("button", { name: "Rename Erin" }));
    await user.type(screen.getByRole("textbox", { name: "Rename Erin" }), "{Enter}");
    expect(ipc.renamePerson).not.toHaveBeenCalled();
  });

  it("the menu's Rename opens the dialog with the name ready to edit", async () => {
    ipc.people = [person({})];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "More actions for Erin" }));
    await user.click(await screen.findByRole("menuitem", { name: "Rename" }));
    expect(await screen.findByRole("textbox", { name: "Rename Erin" })).toBeInTheDocument();
  });

  it("forgets a person only after asking", async () => {
    ipc.people = [person({})];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "More actions for Erin" }));
    await user.click(await screen.findByRole("menuitem", { name: "Forget" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Forget Erin?")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(ipc.forgetPerson).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "More actions for Erin" }));
    await user.click(await screen.findByRole("menuitem", { name: "Forget" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Forget" }));
    expect(ipc.forgetPerson).toHaveBeenCalledWith("p1");
  });
});

describe("People: merge and forget everyone", () => {
  it("merges into a person picked from a searchable list sorted A to Z, after a preview", async () => {
    ipc.people = [
      person({ id: "you", name: "You", is_self: true }),
      person({ id: "p1", name: "Erin", meetings: 3, confidence_parts: { samples: 3, seconds: 100, agreement: 80 }, positive_prints: 3 }),
      person({ id: "p2", name: "Mia", meetings: 7 }),
      person({ id: "p3", name: "Anna" }),
      person({ id: "p4", name: "Zoë" }),
    ];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "More actions for Erin" }));
    await user.click(await screen.findByRole("menuitem", { name: /Merge into another person/ }));
    const dialog = await screen.findByRole("dialog", { name: "Merge Erin into another person" });
    const confirm = within(dialog).getByRole("button", { name: "Merge" });
    expect(confirm).toBeDisabled();
    await user.click(within(dialog).getByRole("combobox", { name: "Merge into" }));
    // A to Z, without you or the person being merged
    const listed = (await screen.findAllByRole("option")).map((o) => o.textContent);
    expect(listed.map((t) => t?.replace(/Meetings: \d+$/, ""))).toEqual(["Anna", "Mia", "Zoë"]);
    expect(listed[1]).toContain("Meetings: 7");
    // search
    await user.type(screen.getAllByRole("searchbox")[1], "mi");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    await user.click(screen.getByRole("option", { name: /Mia/ }));
    expect(within(dialog).getByTestId("merge-preview")).toHaveTextContent("Erin is removed. Their meetings (3) and voice samples (3) move to Mia.");
    await user.click(within(dialog).getByRole("button", { name: "Merge" }));
    expect(ipc.mergePeople).toHaveBeenCalledWith("p1", "p2");
  });

  it("cancelling Merge or Forget opened from the person dialog returns to that dialog, focus on the button used", async () => {
    ipc.people = [person({}), person({ id: "p2", name: "Mia" })];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "Open Erin" }));
    await user.click(await screen.findByRole("button", { name: /Merge into another person/ }));
    await user.click(within(await screen.findByRole("dialog", { name: "Merge Erin into another person" })).getByRole("button", { name: "Cancel" }));
    const back = await screen.findByRole("dialog", { name: "Erin" });
    await waitFor(() => expect(within(back).getByRole("button", { name: /Merge into another person/ })).toHaveFocus());
    await user.click(within(back).getByRole("button", { name: "Forget Erin" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    const again = await screen.findByRole("dialog", { name: "Erin" });
    await waitFor(() => expect(within(again).getByRole("button", { name: "Forget Erin" })).toHaveFocus());
    expect(ipc.forgetPerson).not.toHaveBeenCalled();
  });

  it("cannot merge when nobody else is there", async () => {
    ipc.people = [person({})];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "More actions for Erin" }));
    expect(await screen.findByRole("menuitem", { name: /Merge into another person/ })).toHaveAttribute("aria-disabled", "true");
  });

  it("forgets everyone from the overflow menu, only after asking", async () => {
    ipc.people = [person({}), person({ id: "p2", name: "Mia" })];
    const user = userEvent.setup();
    render(<PeopleSection />);
    expect(screen.queryByRole("button", { name: "Forget everyone" })).toBeNull();
    await user.click(await screen.findByRole("button", { name: "More people actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Forget everyone" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(ipc.forgetEveryone).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Forget everyone" }));
    expect(ipc.forgetEveryone).toHaveBeenCalledTimes(1);
  });
});

describe("People: help and accessibility", () => {
  it("every control has help and there are no accessibility violations", async () => {
    ipc.people = [person({ id: "you", name: "You", is_self: true }), person({}), person({ id: "p2", name: "Mia" })];
    const { container } = render(<PeopleSection />);
    await screen.findAllByTestId("person-row");
    expectHelpOnEveryControl(container, {});
    await expectNoAxeViolations(container);
  });

  it("the person dialog has no accessibility violations", async () => {
    ipc.people = [person({})];
    ipc.meetings = [meeting({})];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "Open Erin" }));
    await screen.findByTestId("person-meetings");
    await expectNoAxeViolations(document.body);
  });
});
