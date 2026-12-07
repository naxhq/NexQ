import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as IPC from "../lib/ipc";
import type { PersonInfo } from "../lib/types";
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

import { PeopleSection, matchLevel, selfLevel } from "./PeopleSection";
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
  ...over,
});

const initial = useConfigStore.getState();
const memory = (recognizePeople: boolean) => useConfigStore.setState({ speakers: { enabled: true, localOnly: false, recognizePeople } });

beforeEach(() => {
  ipc.people = [];
  ipc.meetings = [];
  for (const fn of [ipc.renamePerson, ipc.mergePeople, ipc.forgetPerson, ipc.forgetEveryone]) fn.mockClear();
  memory(true);
});
afterEach(() => {
  cleanup();
  useConfigStore.setState({ speakers: initial.speakers });
});

describe("People: the list of people NexQ remembers", () => {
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
    expect(screen.queryByRole("button", { name: "Forget everyone" })).toBeNull();
  });

  it("stays visible after the switch goes off while people are still remembered", async () => {
    memory(false);
    ipc.people = [person({})];
    render(<PeopleSection />);
    expect(await screen.findByText("Erin")).toBeInTheDocument();
  });

  it("shows a row per person with meetings, last heard and how well the voice is known", async () => {
    ipc.people = [
      person({}),
      person({ id: "p2", name: "Jack", meetings: 0, last_heard: null, positive_prints: 1, seconds: 12 }),
      person({ id: "p3", name: "Jack", suffix: 2, meetings: 1, positive_prints: 2, seconds: 40 }),
    ];
    render(<PeopleSection />);
    const rows = await screen.findAllByTestId("person-row");
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText("Erin")).toBeInTheDocument();
    expect(within(rows[0]).getByText(/Meetings: 3/)).toBeInTheDocument();
    expect(within(rows[0]).getByRole("img", { name: "Voice match: Strong" })).toBeInTheDocument();
    expect(within(rows[1]).getByText(/Not in a saved meeting yet/)).toBeInTheDocument();
    expect(within(rows[1]).getByRole("img", { name: "Voice match: Learning" })).toBeInTheDocument();
    expect(within(rows[2]).getByText("Jack · 2")).toBeInTheDocument();
    expect(within(rows[2]).getByRole("img", { name: "Voice match: Good" })).toBeInTheDocument();
  });

  it("rates a voice by samples and seconds", () => {
    expect(matchLevel({ positive_prints: 1, seconds: 15 })).toBe("low");
    expect(matchLevel({ positive_prints: 2, seconds: 15 })).toBe("mid");
    expect(matchLevel({ positive_prints: 1, seconds: 30 })).toBe("mid");
    expect(matchLevel({ positive_prints: 3, seconds: 60 })).toBe("high");
    expect(matchLevel({ positive_prints: 5, seconds: 20 })).toBe("mid");
  });

  it("renames a person", async () => {
    ipc.people = [person({})];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "Rename Erin" }));
    const field = screen.getByRole("textbox", { name: "Rename Erin" });
    await user.clear(field);
    await user.type(field, "Erin Cole{Enter}");
    expect(ipc.renamePerson).toHaveBeenCalledWith("p1", "Erin Cole");
  });

  it("does not rename to the same or an empty name", async () => {
    ipc.people = [person({})];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "Rename Erin" }));
    await user.type(screen.getByRole("textbox", { name: "Rename Erin" }), "{Enter}");
    expect(ipc.renamePerson).not.toHaveBeenCalled();
  });

  it("merges a person into another", async () => {
    ipc.people = [person({}), person({ id: "p2", name: "Mia" })];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "Merge Erin into another person" }));
    const picker = screen.getByTestId("person-merge");
    expect(within(picker).getByRole("button", { name: "Merge" })).toBeDisabled();
    await user.click(within(picker).getByRole("combobox", { name: "Merge into" }));
    await user.click(await screen.findByRole("option", { name: "Mia" }));
    await user.click(within(picker).getByRole("button", { name: "Merge" }));
    expect(ipc.mergePeople).toHaveBeenCalledWith("p1", "p2");
  });

  it("says there is no one to merge with when the list has one person", async () => {
    ipc.people = [person({})];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "Merge Erin into another person" }));
    expect(within(screen.getByTestId("person-merge")).getByText("There is no one else to merge with.")).toBeInTheDocument();
  });

  it("lists the meetings of a person inline", async () => {
    ipc.people = [person({})];
    ipc.meetings = [{ meeting_id: "m1", title: "Weekly sync", start_time: "2026-03-04T10:00:00Z" }];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "Show meetings with Erin" }));
    expect(await within(await screen.findByTestId("person-meetings")).findByText("Weekly sync")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show meetings with Erin" }));
    expect(screen.queryByTestId("person-meetings")).toBeNull();
  });

  it("shows the numbers behind the bar on hover, from the thresholds that set it", async () => {
    ipc.people = [person({ name: "Erin", positive_prints: 2, seconds: 47.6 }), person({ id: "p2", name: "Mia", positive_prints: 1, seconds: 12 }), person({ id: "p3", name: "Cy", positive_prints: 3, seconds: 90 })];
    const user = userEvent.setup();
    render(<PeopleSection />);
    const bars = await screen.findAllByTestId("person-quality");
    await user.hover(bars[0]);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Good: 2 voice samples, 48 s of speech. Strong needs 3 voice samples and 60 s of speech.");
    await user.unhover(bars[0]);
    await user.hover(bars[1]);
    await waitFor(() => expect(screen.getByRole("tooltip")).toHaveTextContent("Learning: 1 voice sample, 12 s of speech. Good needs 2 voice samples or 30 s of speech."));
    await user.unhover(bars[1]);
    await user.hover(bars[2]);
    await waitFor(() => expect(screen.getByRole("tooltip")).toHaveTextContent("Strong: 3 voice samples, 90 s of speech."));
    expect(screen.getByRole("tooltip")).not.toHaveTextContent("needs");
  });

  it("gives your own voice a bar that counts samples only", async () => {
    ipc.people = [person({ id: "you", name: "You", is_self: true, positive_prints: 1, seconds: 20 })];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.hover(await screen.findByTestId("person-quality"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Good needs 2 voice samples.");
  });

  it("opens a meeting from the list of the person's meetings, with help on the row", async () => {
    ipc.people = [person({})];
    ipc.meetings = [{ meeting_id: "m1", title: "Weekly sync", start_time: "2026-03-04T10:00:00Z" }];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "Show meetings with Erin" }));
    const open = await screen.findByRole("button", { name: /Weekly sync/ });
    await user.hover(open);
    await waitFor(() => expect(screen.getByRole("tooltip")).toHaveTextContent('Open the meeting "Weekly sync"'));
    await user.click(open);
    expect(nav.openMeeting).toHaveBeenCalledWith("m1");
  });

  it("forgets a person only after asking", async () => {
    ipc.people = [person({})];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "Forget Erin" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Forget Erin?")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(ipc.forgetPerson).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Forget Erin" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Forget" }));
    expect(ipc.forgetPerson).toHaveBeenCalledWith("p1");
  });

  it("forgets everyone only after asking", async () => {
    ipc.people = [person({}), person({ id: "p2", name: "Mia" })];
    const user = userEvent.setup();
    render(<PeopleSection />);
    await user.click(await screen.findByRole("button", { name: "Forget everyone" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(ipc.forgetEveryone).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Forget everyone" }));
    expect(ipc.forgetEveryone).toHaveBeenCalledTimes(1);
  });

  it("lists your own voice first, as You, with its own bar and help", async () => {
    ipc.people = [
      person({ id: "you", name: "You", is_self: true, meetings: 0, last_heard: null, positive_prints: 3, seconds: 0 }),
      person({}),
    ];
    render(<PeopleSection />);
    const rows = await screen.findAllByTestId("person-row");
    expect(within(rows[0]).getByText("You")).toBeInTheDocument();
    expect(within(rows[0]).getByText(/Online meetings learned from: 3/)).toBeInTheDocument();
    expect(within(rows[0]).getByText(/Not matched in person yet/)).toBeInTheDocument();
    expect(within(rows[0]).getByRole("img", { name: "Voice match: Good" })).toBeInTheDocument();
    expect(within(rows[0]).getByRole("button", { name: /Your voice/ })).toBeInTheDocument();
    expect(within(rows[1]).getByText("Erin")).toBeInTheDocument();
  });

  it("cannot rename, merge or forget your own voice, nor merge anyone into it", async () => {
    ipc.people = [person({ id: "you", name: "You", is_self: true }), person({}), person({ id: "p2", name: "Mia" })];
    const user = userEvent.setup();
    render(<PeopleSection />);
    const rows = await screen.findAllByTestId("person-row");
    expect(within(rows[0]).queryByRole("button", { name: /^Rename/ })).toBeNull();
    expect(within(rows[0]).queryByRole("button", { name: /^Merge/ })).toBeNull();
    expect(within(rows[0]).queryByRole("button", { name: /^Forget/ })).toBeNull();
    expect(within(rows[0]).getByRole("button", { name: /^Show meetings/ })).toBeInTheDocument();
    // the merge list of another person has no You in it
    await user.click(within(rows[1]).getByRole("button", { name: "Merge Erin into another person" }));
    await user.click(within(rows[1]).getByRole("combobox", { name: "Merge into" }));
    expect(await screen.findByRole("option", { name: "Mia" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "You" })).toBeNull();
  });

  it("rates your own voice by online meetings learned from", () => {
    expect(selfLevel({ positive_prints: 1 })).toBe("low");
    expect(selfLevel({ positive_prints: 2 })).toBe("mid");
    expect(selfLevel({ positive_prints: 4 })).toBe("high");
  });

  it("every control has help and there are no accessibility violations", async () => {
    ipc.people = [person({}), person({ id: "p2", name: "Mia" })];
    const { container } = render(<PeopleSection />);
    await screen.findAllByTestId("person-row");
    expectHelpOnEveryControl(container, {});
    await expectNoAxeViolations(container);
  });
});
