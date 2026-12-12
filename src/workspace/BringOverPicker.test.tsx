import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

import { WorkspaceActionsProvider, useWorkspaceActions } from "./WorkspaceActions";
import { allKeys, buildGroups, selectionFor, tally, triState } from "./BringOverPicker";
import { useWorkspaceStore } from "../stores/workspaceStore";
import i18n from "../i18n";
import type { WorkspaceContents } from "../lib/types";
import { detailOf, mockBackend, seedWorkspaces, ws } from "./testUtils";

const GEN = ws();
const ACME = ws({ id: "acme", name: "Acme", icon: "briefcase", color: "teal", description: "Quarterly review", include_general: true, is_default: false });
const BIO = ws({ id: "bio", name: "Biology", is_default: false });
const OLD = ws({ id: "old", name: "Old class", archived: true, is_default: false });

const CONTENTS: WorkspaceContents = {
  library: [
    { kind: "document", ref_id: "d1", name: "contract.pdf", detail: "pdf", label: null },
    { kind: "document", ref_id: "d2", name: "pricing.xlsx", detail: "xlsx", label: "Price list" },
    { kind: "document", ref_id: "n1", name: "Call notes", detail: "note", label: null },
    { kind: "folder", ref_id: "f1", name: "C:/clients/acme", detail: null, label: null },
    { kind: "server", ref_id: "s1", name: "Jira", detail: null, label: null },
  ],
  talking_points: [
    { id: "p1", text: "Open with the renewal" },
    { id: "p2", text: "Ask about the budget" },
  ],
  memory: [
    { id: "k1", kind: "person", title: "Priya", text: "CFO, signs off" },
    { id: "k2", kind: "fact", title: "Cap", text: "40k per seat" },
  ],
  vocabulary_count: 3,
};

function Openers() {
  const a = useWorkspaceActions();
  return (
    <>
      <button onClick={a.create}>open new</button>
      <button onClick={() => a.clone("acme")}>open clone</button>
    </>
  );
}

const sourceDetail = { ...detailOf(ACME, [], "Be brief."), suggest_memory: true, brief_enabled: true };

function setup(contents: WorkspaceContents | (() => unknown) = CONTENTS, extra: Record<string, unknown> = {}) {
  const backend = mockBackend({
    list_workspaces: [GEN, ACME, BIO, OLD],
    get_workspace: (args: Record<string, unknown>) => (args.id === "acme" ? sourceDetail : detailOf(BIO, [], "Bio rules")),
    get_workspace_contents: typeof contents === "function" ? contents : () => contents,
    clone_workspace: () => detailOf(ws({ id: "new", name: "Acme copy", is_default: false })),
    create_workspace: () => detailOf(ws({ id: "new", name: "Fresh", is_default: false })),
    ...extra,
  });
  render(
    <WorkspaceActionsProvider>
      <Openers />
    </WorkspaceActionsProvider>,
  );
  return backend;
}

beforeEach(() => {
  localStorage.clear();
  seedWorkspaces([GEN, ACME, BIO, OLD], "general");
});
afterEach(() => cleanup());

const dialog = () => screen.findByRole("dialog", { name: "New workspace" });
const nameField = (d: HTMLElement) => within(d).getByLabelText("Name") as HTMLInputElement;

async function pickSource(d: HTMLElement, name: RegExp | string) {
  await userEvent.click(within(d).getByRole("combobox", { name: "Start the new workspace from" }));
  await userEvent.click(await screen.findByRole("option", { name }));
}

describe("the pure parts", () => {
  it("is all, none or mixed", () => {
    expect(triState(0, 4)).toBe(false);
    expect(triState(4, 4)).toBe(true);
    expect(triState(1, 4)).toBe("mixed");
    expect(triState(0, 0)).toBe(false);
  });

  it("groups what a source holds by the kind a person sees, in a fixed order, leaving out the empty ones", () => {
    const t = i18n.t.bind(i18n) as never;
    const groups = buildGroups({ ...CONTENTS, memory: [] }, (k, o) => (t as (k: string, o?: unknown) => string)(`workspace:${k}`, o));
    expect(groups.map((g) => [g.id, g.rows.length])).toEqual([
      ["document", 2],
      ["note", 1],
      ["folder", 1],
      ["tool", 1],
      ["points", 2],
      ["vocabulary", 0],
    ]);
    expect(groups[0].rows[1].name).toBe("Price list");
  });

  it("counts a vocabulary list by its terms and builds the backend's selection from the ticked keys", () => {
    const all = allKeys(CONTENTS);
    expect(all.size).toBe(5 + 2 + 2 + 1);
    const t = (k: string) => k;
    expect(tally(buildGroups(CONTENTS, t), all)).toEqual({ picked: 12, total: 12 });
    const some = new Set(all);
    some.delete("lib:document:d1");
    some.delete("mem:k2");
    some.delete("vocab");
    expect(selectionFor(CONTENTS, some)).toEqual({
      library: [
        { kind: "document", ref_id: "d2" },
        { kind: "document", ref_id: "n1" },
        { kind: "folder", ref_id: "f1" },
        { kind: "server", ref_id: "s1" },
      ],
      talking_point_ids: ["p1", "p2"],
      memory_ids: ["k1"],
      vocabulary: false,
    });
    expect(tally(buildGroups(CONTENTS, t), some)).toEqual({ picked: 7, total: 12 });
  });
});

describe("starting a workspace from another one", () => {
  it("Clone opens the new workspace dialog with that workspace chosen and the form filled in from it", async () => {
    setup();
    await userEvent.click(screen.getByText("open clone"));
    const d = await dialog();
    expect(within(d).getByRole("combobox", { name: "Start the new workspace from" })).toHaveTextContent("Acme");
    expect(nameField(d).value).toBe("Acme copy");
    expect((within(d).getByLabelText("What is it for") as HTMLInputElement).value).toBe("Quarterly review");
    await waitFor(() => expect((within(d).getByLabelText(/Instructions/) as HTMLTextAreaElement).value).toBe("Be brief."));
    expect(within(d).getByRole("switch", { name: /Also use General/ })).toHaveAttribute("aria-checked", "true");
    // Make default never copies.
    expect(within(d).getByRole("switch", { name: "Make default" })).toHaveAttribute("aria-checked", "false");
  });

  it("lists what the source holds as collapsed kinds, everything ticked, with 'n of m'", async () => {
    setup();
    await userEvent.click(screen.getByText("open clone"));
    const d = await dialog();
    const bring = await within(d).findByRole("region", { name: "Bring over" });
    await within(bring).findByRole("checkbox", { name: "Documents" });
    for (const kind of ["Documents", "Notes", "Folders", "Tools", "Talking points", "Memory", /^Vocabulary/]) {
      expect(within(bring).getByRole("checkbox", { name: kind })).toHaveAttribute("aria-checked", "true");
    }
    expect(within(bring).getByRole("button", { name: /Documents.*2 of 2/ })).toHaveAttribute("aria-expanded", "false");
    expect(within(bring).getByRole("button", { name: /Memory.*2 of 2/ })).toBeInTheDocument();
    // Collapsed: no item rows yet.
    expect(within(bring).queryByRole("checkbox", { name: /contract\.pdf/ })).toBeNull();
    expect(within(bring).getByText("12 of 12")).toBeInTheDocument();
  });

  it("shows a mixed kind when only some of its items are ticked, and only those are sent", async () => {
    const backend = setup();
    await userEvent.click(screen.getByText("open clone"));
    const d = await dialog();
    const bring = await within(d).findByRole("region", { name: "Bring over" });
    await userEvent.click(await within(bring).findByRole("checkbox", { name: "Documents" }));
    expect(within(bring).getByRole("checkbox", { name: "Documents" })).toHaveAttribute("aria-checked", "false");
    await userEvent.click(within(bring).getByRole("button", { name: /Documents/ }));
    const row = within(bring).getByRole("checkbox", { name: /Price list/ });
    expect(row).toHaveAttribute("aria-checked", "false");
    await userEvent.click(row);
    expect(within(bring).getByRole("checkbox", { name: "Documents" })).toHaveAttribute("aria-checked", "mixed");
    expect(within(bring).getByRole("button", { name: /Documents.*1 of 2/ })).toBeInTheDocument();
    await userEvent.click(within(bring).getByRole("checkbox", { name: "Memory" }));
    await userEvent.click(within(bring).getByRole("checkbox", { name: /^Vocabulary/ }));

    await userEvent.click(within(d).getByRole("button", { name: "Create workspace" }));
    await waitFor(() => expect(backend.called("clone_workspace")).toHaveLength(1));
    const args = backend.called("clone_workspace")[0].args as { sourceId: string; input: Record<string, unknown>; selection: unknown };
    expect(args.sourceId).toBe("acme");
    expect(args.input).toMatchObject({ name: "Acme copy", color: "teal", description: "Quarterly review", instructions: "Be brief.", icon: "briefcase", include_general: true, suggest_memory: true, brief_enabled: true });
    expect(typeof args.input.id).toBe("string");
    expect(args.selection).toEqual({
      library: [
        { kind: "document", ref_id: "d2" },
        { kind: "document", ref_id: "n1" },
        { kind: "folder", ref_id: "f1" },
        { kind: "server", ref_id: "s1" },
      ],
      talking_point_ids: ["p1", "p2"],
      memory_ids: [],
      vocabulary: false,
    });
    expect(backend.called("create_workspace")).toHaveLength(0);
  });

  it("'Select none' brings only the setup and 'Select all' brings everything back", async () => {
    const backend = setup();
    await userEvent.click(screen.getByText("open clone"));
    const d = await dialog();
    const bring = await within(d).findByRole("region", { name: "Bring over" });
    await userEvent.click(await within(bring).findByRole("button", { name: "Select none" }));
    expect(within(bring).getByText("0 of 12")).toBeInTheDocument();
    await userEvent.click(within(bring).getByRole("button", { name: "Select all" }));
    expect(within(bring).getByText("12 of 12")).toBeInTheDocument();
    await userEvent.click(within(bring).getByRole("button", { name: "Select none" }));
    await userEvent.click(within(d).getByRole("button", { name: "Create workspace" }));
    await waitFor(() => expect(backend.called("clone_workspace")).toHaveLength(1));
    expect((backend.called("clone_workspace")[0].args as { selection: unknown }).selection).toEqual({ library: [], talking_point_ids: [], memory_ids: [], vocabulary: false });
  });

  it("a blank start has no 'Bring over' and creates through create_workspace", async () => {
    const backend = setup();
    await userEvent.click(screen.getByText("open new"));
    const d = await dialog();
    expect(within(d).getByRole("combobox", { name: "Start the new workspace from" })).toHaveTextContent("Blank");
    expect(within(d).queryByRole("region", { name: "Bring over" })).toBeNull();
    await userEvent.type(nameField(d), "Fresh");
    await userEvent.click(within(d).getByRole("button", { name: "Create workspace" }));
    await waitFor(() => expect(backend.called("create_workspace")).toHaveLength(1));
    expect(backend.called("clone_workspace")).toHaveLength(0);
    expect(backend.called("get_workspace_contents")).toHaveLength(0);
  });

  it("lists archived workspaces last and says so", async () => {
    setup();
    await userEvent.click(screen.getByText("open new"));
    const d = await dialog();
    await userEvent.click(within(d).getByRole("combobox", { name: "Start the new workspace from" }));
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([
      expect.stringContaining("Blank"),
      expect.stringContaining("General"),
      expect.stringContaining("Acme"),
      expect.stringContaining("Biology"),
      expect.stringContaining("Old class"),
    ]);
    expect(options[4]).toHaveTextContent("Archived");
  });

  it("switching to Blank empties only what was filled in, never what the person typed", async () => {
    setup();
    await userEvent.click(screen.getByText("open clone"));
    const d = await dialog();
    await waitFor(() => expect((within(d).getByLabelText(/Instructions/) as HTMLTextAreaElement).value).toBe("Be brief."));
    // The person types their own description; the name, colour and instructions are still the source's.
    const purpose = within(d).getByLabelText("What is it for") as HTMLInputElement;
    await userEvent.clear(purpose);
    await userEvent.type(purpose, "Mine");
    await pickSource(d, /^Blank/);
    expect(nameField(d).value).toBe("");
    expect((within(d).getByLabelText(/Instructions/) as HTMLTextAreaElement).value).toBe("");
    expect(within(d).getByRole("switch", { name: /Also use General/ })).toHaveAttribute("aria-checked", "false");
    expect((within(d).getByLabelText("What is it for") as HTMLInputElement).value).toBe("Mine");
    expect(within(d).queryByRole("region", { name: "Bring over" })).toBeNull();
  });

  it("choosing another source replaces the prefill but not a name the person typed", async () => {
    setup();
    await userEvent.click(screen.getByText("open new"));
    const d = await dialog();
    await pickSource(d, /Acme/);
    expect(nameField(d).value).toBe("Acme copy");
    await pickSource(d, /Biology/);
    expect(nameField(d).value).toBe("Biology copy");
    await waitFor(() => expect((within(d).getByLabelText(/Instructions/) as HTMLTextAreaElement).value).toBe("Bio rules"));
    await userEvent.clear(nameField(d));
    await userEvent.type(nameField(d), "My own");
    await pickSource(d, /Acme/);
    expect(nameField(d).value).toBe("My own");
    await waitFor(() => expect((within(d).getByLabelText(/Instructions/) as HTMLTextAreaElement).value).toBe("Be brief."));
  });

  it("a source that vanishes while the dialog is open starts the form blank and says so", async () => {
    setup();
    await userEvent.click(screen.getByText("open clone"));
    const d = await dialog();
    await within(d).findByRole("checkbox", { name: "Documents" });
    act(() => useWorkspaceStore.setState({ workspaces: [GEN, BIO, OLD] }));
    expect(await within(d).findByRole("alert")).toHaveTextContent("Acme no longer exists, so this workspace starts blank.");
    expect(within(d).getByRole("combobox", { name: "Start the new workspace from" })).toHaveTextContent("Blank");
    expect(within(d).queryByRole("region", { name: "Bring over" })).toBeNull();
    await pickSource(d, /Biology/);
    expect(within(d).queryByRole("alert")).toBeNull();
  });

  it("a library item that is gone is listed as missing, not ticked by default and not sent", async () => {
    const withGone: WorkspaceContents = {
      ...CONTENTS,
      library: [...CONTENTS.library, { kind: "folder", ref_id: "0b9f1c52-1111-4222-8333-444455556666", name: "0b9f1c52-1111-4222-8333-444455556666", detail: null, label: null }],
    };
    expect(allKeys(withGone).size).toBe(10);
    expect(allKeys(withGone, true).size).toBe(11);
    const backend = setup(withGone);
    await userEvent.click(screen.getByText("open clone"));
    const d = await dialog();
    expect(await within(d).findByRole("checkbox", { name: "Folders" })).toHaveAttribute("aria-checked", "mixed");
    await userEvent.click(within(d).getByRole("button", { name: /^Folders/ }));
    expect(within(d).getByText("Missing")).toBeInTheDocument();
    expect(within(d).getByRole("checkbox", { name: /^A folder that was removed/ })).toHaveAttribute("aria-checked", "false");
    await userEvent.click(within(d).getByRole("button", { name: "Create workspace" }));
    await waitFor(() => expect(backend.called("clone_workspace")).toHaveLength(1));
    const args = backend.called("clone_workspace")[0].args as { selection: { library: { ref_id: string }[] } };
    expect(args.selection.library.map((i) => i.ref_id)).not.toContain("0b9f1c52-1111-4222-8333-444455556666");
  });

  it("with nothing to bring over it says so and Create still works", async () => {
    const backend = setup({ library: [], talking_points: [], memory: [], vocabulary_count: 0 });
    await userEvent.click(screen.getByText("open clone"));
    const d = await dialog();
    expect(await within(d).findByText(/Acme holds no files, notes, talking points or memory yet/)).toBeInTheDocument();
    await userEvent.click(within(d).getByRole("button", { name: "Create workspace" }));
    await waitFor(() => expect(backend.called("clone_workspace")).toHaveLength(1));
  });

  it("a source that cannot be read shows the error, keeps Create off and lets Blank take over", async () => {
    let attempts = 0;
    const backend = setup(() => {
      attempts += 1;
      if (attempts === 1) throw new Error("This workspace no longer exists.");
      return CONTENTS;
    });
    await userEvent.click(screen.getByText("open clone"));
    const d = await dialog();
    expect(await within(d).findByRole("alert")).toHaveTextContent("This workspace no longer exists.");
    expect(within(d).getByRole("button", { name: "Create workspace" })).toBeDisabled();
    await userEvent.click(within(d).getByRole("button", { name: "Try again" }));
    await within(d).findByRole("checkbox", { name: "Documents" });
    expect(within(d).getByRole("button", { name: "Create workspace" })).toBeEnabled();
    expect(backend.called("get_workspace_contents")).toHaveLength(2);
  });
});

describe("a big source", () => {
  const many = (n: number, make: (i: number) => never) => Array.from({ length: n }, (_, i) => make(i));
  const BIG: WorkspaceContents = {
    library: many(220, (i) => ({ kind: "document", ref_id: `d${i}`, name: `report-${i}.pdf`, detail: "pdf", label: null }) as never),
    talking_points: [],
    memory: many(100, (i) => ({ id: `k${i}`, kind: "fact", title: `Fact ${i}`, text: `Detail ${i}` }) as never),
    vocabulary_count: 0,
  };

  it("keeps every kind collapsed, scrolls an opened list inside a capped height and filters by name", async () => {
    setup(BIG);
    await userEvent.click(screen.getByText("open clone"));
    const d = await dialog();
    const bring = await within(d).findByRole("region", { name: "Bring over" });
    await within(bring).findByRole("checkbox", { name: "Documents" });
    expect(within(bring).queryAllByRole("checkbox", { name: /report-/ })).toHaveLength(0);
    expect(within(bring).getByText("320 of 320")).toBeInTheDocument();

    await userEvent.click(within(bring).getByRole("button", { name: /Documents/ }));
    const list = within(bring).getByRole("group", { name: "Documents" });
    expect(list.className).toMatch(/max-h-/);
    expect(list.className).toMatch(/overflow-y-auto/);
    expect(within(list).getAllByRole("checkbox")).toHaveLength(220);

    const filter = within(bring).getByRole("textbox", { name: "Filter Documents" });
    await userEvent.type(filter, "report-21");
    // report-21 and report-210 ... report-219
    expect(within(list).getAllByRole("checkbox")).toHaveLength(11);
    await userEvent.clear(filter);
    await userEvent.type(filter, "nothing like this");
    expect(within(list).getByText("Nothing matches.")).toBeInTheDocument();
  });

  it("is one tab stop per list and Up and Down move between its rows", async () => {
    setup(BIG);
    await userEvent.click(screen.getByText("open clone"));
    const d = await dialog();
    const bring = await within(d).findByRole("region", { name: "Bring over" });
    await userEvent.click(await within(bring).findByRole("button", { name: /Memory/ }));
    const list = within(bring).getByRole("group", { name: "Memory" });
    const rows = within(list).getAllByRole("checkbox");
    expect(rows.filter((r) => r.tabIndex === 0)).toHaveLength(1);
    rows[0].focus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(document.activeElement).toBe(rows[2]);
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(rows[99]);
    await userEvent.keyboard("{Home}");
    expect(document.activeElement).toBe(rows[0]);
  });

  it("shows no filter for a short list", async () => {
    setup();
    await userEvent.click(screen.getByText("open clone"));
    const d = await dialog();
    const bring = await within(d).findByRole("region", { name: "Bring over" });
    await userEvent.click(await within(bring).findByRole("button", { name: /Documents/ }));
    expect(within(bring).queryByRole("textbox")).toBeNull();
  });
});

describe("the dialog keeps its store details fresh", () => {
  it("reads the source's detail when it is picked", async () => {
    const backend = setup();
    useWorkspaceStore.setState({ details: {} });
    await userEvent.click(screen.getByText("open clone"));
    await dialog();
    await waitFor(() => expect(backend.called("get_workspace").some((c) => c.args.id === "acme")).toBe(true));
  });
});
