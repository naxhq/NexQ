import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { BriefFact, BriefSource, BriefSheet } from "../lib/types";
import { bs } from "../live-notes/testing";

const wire = vi.hoisted(() => ({ sent: [] as Array<Record<string, unknown>>, shown: 0 }));
vi.mock("@tauri-apps/api/event", () => ({
  emit: async (_name: string, payload: Record<string, unknown>) => void wire.sent.push(payload),
  listen: async () => () => {},
}));
vi.mock("../lib/windows", () => ({ showLauncherWindow: async () => void (wire.shown += 1) }));
vi.mock("../lib/ipc", () => ({
  getAutomaticModel: async () => null,
  cliAgentStatus: async () => null,
  getApiKey: async () => null,
  getLLMProviders: async () => [],
  listModels: async () => [],
  cliAgentModels: async () => [],
  searchWorkspace: async () => [],
}));

import { BriefPanel } from "./BriefPanel";
import { FactList } from "./BriefFacts";
import { dedupeCrumbs, isOpenable, splitFigures, wasCut } from "./sources";
import { openBriefSource } from "./openSource";
import { DEFAULT_BRIEF_SETTINGS, useLiveBriefStore } from "../stores/liveBriefStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useConfigStore } from "../stores/configStore";
import { useToastStore } from "../stores/toastStore";

const src = (over: Partial<BriefSource>): BriefSource => ({ kind: "transcript", ref_id: "m-old", sub_ref: null, title: "Launch notes", start_ms: null, ...over });
const fact = (text: string, s?: BriefSource): BriefFact => ({ text, source: s?.title ?? "Doc", passage_id: 1, sources: s ? [s] : [] });

beforeEach(() => {
  wire.sent.length = 0;
  wire.shown = 0;
  useConfigStore.setState({ stealthMode: false });
  useMeetingStore.setState({ activeMeeting: { id: "m1", title: "Sync", workspace_id: "w1" } as never });
});
afterEach(() => useToastStore.setState({ toasts: [] }));

describe("how a fact reads", () => {
  it("sets amounts and dates in strong text and a lead before a colon in bold, all as text", () => {
    const { container } = render(<FactList stealth={false} facts={[fact("Berlin plan: Acme renewed at $1,200.50 per seat, a 15% discount until 3 March.")]} />);
    expect(container.querySelector(".lb-lead")).toHaveTextContent("Berlin plan:");
    const figures = Array.from(container.querySelectorAll("strong.lb-fig")).map((n) => n.textContent);
    expect(figures).toEqual(["$1,200.50", "15%", "3"]);
    expect(container.querySelector(".lb-fact-text")?.textContent).toBe("Berlin plan: Acme renewed at $1,200.50 per seat, a 15% discount until 3 March.");
  });

  it("says a source's name once: the file name and the heading that repeats it are one", () => {
    expect(dedupeCrumbs("223122-AD Zoom — Meeting 2026-11-04 1530 > AD Zoom — Meeting 2026-11-04 15:30 > Transcript")).toBe("AD Zoom — Meeting 2026-11-04 15:30 > Transcript");
    expect(dedupeCrumbs("2026-11-19 CDM Undergraduate Marketing Transcript > CDM Undergraduate Marketing Transcript")).toBe("CDM Undergraduate Marketing Transcript");
    expect(dedupeCrumbs("Budget plan > Budget plan 2026 > Risks")).toBe("Budget plan 2026 > Risks");
    expect(dedupeCrumbs("notes > Q3 > Q3 review > Q3")).toBe("notes > Q3 > Q3 review > Q3");
    expect(dedupeCrumbs("guide > Setup > Install")).toBe("guide > Setup > Install");
    expect(dedupeCrumbs("Weekly sync")).toBe("Weekly sync");
    // and a source saved before the indexer fixed it reads right in the chip
    render(<FactList stealth={false} facts={[fact("A fact", src({ kind: "folder", ref_id: "f1", title: "2026-11-19 CDM Marketing Transcript > CDM Marketing Transcript" }))]} />);
    expect(screen.getByRole("button", { name: "Open source: CDM Marketing Transcript" })).toBeInTheDocument();
  });

  it("splits figures without losing a character of the line", () => {
    for (const line of ["Version 2.4 ships at 10:30, 40k seats.", "No figures here", "€4.500 aprobado", "Total 1,5%"]) {
      expect(splitFigures(line).map((p) => p.text).join("")).toBe(line);
    }
  });

  it("colours a fact by where it comes from and says the kind on hover", async () => {
    const facts = [
      fact("From a meeting", src({})),
      fact("From a document", src({ kind: "document", ref_id: "d1" })),
      fact("From a folder", src({ kind: "folder", ref_id: "f1", sub_ref: "a.md" })),
      fact("From a talking point", src({ kind: "talking_point", ref_id: "t1" })),
    ];
    render(<FactList stealth={false} facts={facts} />);
    const tones = screen.getAllByRole("listitem").map((li) => li.getAttribute("data-tone"));
    expect(tones).toEqual(["meeting", "document", "folder", "point"]);
    await userEvent.hover(screen.getAllByRole("img", { name: "Folder file" })[0]);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Folder file");
  });
});

describe("nothing is hidden", () => {
  const long = "Acme renewed the annual plan for the Berlin launch and agreed to the revised support terms ".repeat(5).trim();
  const longTitle = "Quarterly partner pricing review with the full list of regional discounts and exceptions.pdf";

  it("shows a long fact and a long source title in full, never cut by the screen", () => {
    const { container } = render(<FactList stealth={false} facts={[fact(long, src({ kind: "document", ref_id: "d1", title: longTitle }))]} />);
    expect(container.querySelector(".lb-fact-text")?.textContent).toBe(long);
    expect(screen.getByRole("button", { name: `Open source: ${longTitle}` })).toHaveTextContent(longTitle);
    // No class that cuts a line, and no clamp: text wraps.
    expect(container.querySelector(".truncate, [class*='line-clamp']")).toBeNull();
  });

  it("marks a fact the backend cut short, with the reason on hover", async () => {
    const { container } = render(<FactList stealth={false} facts={[fact("Acme renewed the plan for the Berlin launch and agreed to the…", src({ kind: "document", ref_id: "d1" }))]} />);
    expect(wasCut("a…")).toBe(true);
    const mark = screen.getByRole("note", { name: "Cut short" });
    expect(container.querySelector(".lb-fact-text")).toHaveTextContent("agreed to the…");
    await userEvent.hover(mark);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Open the source to read the rest.");
  });

  it("marks a topic line and a takeaway that were cut short, with the reason on hover", async () => {
    useLiveBriefStore.setState({
      meetingId: "m1",
      sheet: { now: "Pricing for the Berlin launch and the renewal terms for…", takeaway: "Hiring for the Berlin office needs one more signature from…", facts: [], earlier: [], generated_at: Date.now() },
      hidden: false,
      run: bs("waiting"),
      settings: { ...DEFAULT_BRIEF_SETTINGS },
      workspaceEnabled: true,
      error: null,
      watchSettings: async () => () => {},
      attach: async () => () => {},
    });
    render(<BriefPanel />);
    const marks = screen.getAllByRole("note", { name: "Cut short" });
    expect(marks).toHaveLength(2);
    expect(screen.getByRole("heading", { name: /^Pricing for the Berlin launch and the renewal terms for/ })).toBeInTheDocument();
    await userEvent.hover(marks[1]);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Open the source to read the rest.");
  });

  it("every button of the panel has hover help", async () => {
    useLiveBriefStore.setState({
      meetingId: "m1",
      sheet: null,
      hidden: false,
      run: bs("capped", ["keep_going"], { tokens_used: 60000, cap: 60000 }),
      settings: { ...DEFAULT_BRIEF_SETTINGS },
      workspaceEnabled: true,
      error: "Something went wrong",
      watchSettings: async () => () => {},
      attach: async () => () => {},
    });
    render(<BriefPanel />);
    for (const [name, help] of [
      ["Keep going (+60k)", "Adds 60k more tokens and lets the brief carry on."],
      ["Stop", "Pauses the brief. You can resume it later."],
    ] as const) {
      await userEvent.hover(screen.getByRole("button", { name }));
      expect(await screen.findByRole("tooltip")).toHaveTextContent(help);
      await userEvent.unhover(screen.getByRole("button", { name }));
      await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    }
  });

  it("a long takeaway and a long topic line wrap in the panel", () => {
    const sheet: BriefSheet = { now: long, takeaway: long, facts: [], earlier: [], generated_at: Date.now() };
    useLiveBriefStore.setState({
      meetingId: "m1",
      sheet,
      hidden: false,
      run: bs("waiting"),
      settings: { ...DEFAULT_BRIEF_SETTINGS },
      workspaceEnabled: true,
      error: null,
      watchSettings: async () => () => {},
      attach: async () => () => {},
    });
    render(<BriefPanel />);
    expect(screen.getByRole("heading", { name: long })).toBeInTheDocument();
    expect(screen.getByText(long, { selector: "p.lb-take" })).toBeInTheDocument();
  });
});

describe("every source opens its target", () => {
  const cases: Array<[string, BriefSource, Record<string, unknown>]> = [
    ["a past meeting, at the moment", src({ start_ms: 65_000 }), { kind: "transcript", ref_id: "m-old", start_ms: 65_000, sub_ref: null }],
    ["a past meeting, without a moment", src({ ref_id: "m2" }), { kind: "transcript", ref_id: "m2", start_ms: null, sub_ref: null }],
    ["a library document", src({ kind: "document", ref_id: "d1", title: "Pricing.pdf" }), { kind: "document", ref_id: "d1", sub_ref: null, start_ms: null }],
    ["a file in a folder", src({ kind: "folder", ref_id: "f1", sub_ref: "clients/acme.md", title: "acme.md" }), { kind: "folder", ref_id: "f1", sub_ref: "clients/acme.md", start_ms: null }],
    ["a talking point", src({ kind: "talking_point", ref_id: "t1", title: "Pricing answer" }), { kind: "talking_point", ref_id: "t1", sub_ref: null, start_ms: null }],
  ];

  it.each(cases)("%s: a click sends the request and shows the main window", async (_name, source, detail) => {
    render(<FactList stealth={false} facts={[fact("A fact", source)]} />);
    await userEvent.click(screen.getByRole("button", { name: `Open source: ${source.title}` }));
    await waitFor(() => expect(wire.sent).toEqual([detail]));
    expect(wire.shown).toBe(1);
  });

  it("says in the hover help what a click does, with the moment for a meeting", async () => {
    render(<FactList stealth={false} facts={[fact("A fact", src({ start_ms: 65_000 }))]} />);
    await userEvent.hover(screen.getByRole("button", { name: "Open source: Launch notes" }));
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("Launch notes");
    expect(tip).toHaveTextContent("Opens this meeting in the main window, at 1:05.");
  });

  it("shows the moment on a meeting chip", () => {
    render(<FactList stealth={false} facts={[fact("A fact", src({ start_ms: 65_000 }))]} />);
    expect(within(screen.getByRole("button", { name: "Open source: Launch notes" })).getByText("1:05")).toBeInTheDocument();
  });

  it("under Hide from screen share it sends the request but never shows the main window, and says so", async () => {
    render(<FactList stealth facts={[fact("A fact", src({ kind: "document", ref_id: "d1", title: "Pricing.pdf" }))]} />);
    await userEvent.click(screen.getByRole("button", { name: "Open source: Pricing.pdf" }));
    await waitFor(() => expect(wire.sent).toHaveLength(1));
    expect(wire.shown).toBe(0);
    expect(useToastStore.getState().toasts.map((t) => t.message)).toEqual([expect.stringContaining("Ready in the main window")]);
  });
});

describe("a source with no way to open it", () => {
  const dead: Array<[string, BriefFact]> = [
    ["no source listed", fact("A fact")],
    ["an empty id", fact("A fact", src({ ref_id: "" }))],
    ["a blank id", fact("A fact", src({ ref_id: "   " }))],
    ["a kind the app does not know", fact("A fact", src({ kind: "memory" as never, ref_id: "x1" }))],
  ];

  it.each(dead)("%s: a quiet label, not a button, and it opens nothing", async (_name, f) => {
    render(<FactList stealth={false} facts={[f]} />);
    expect(screen.queryByRole("button")).toBeNull();
    const label = screen.getByRole("note", { name: /Source: / });
    await userEvent.click(label);
    expect(wire.sent).toEqual([]);
    expect(wire.shown).toBe(0);
  });

  it("says why on hover", async () => {
    render(<FactList stealth={false} facts={[fact("A fact", src({ ref_id: "" }))]} />);
    await userEvent.hover(screen.getByRole("note", { name: "Source: Launch notes" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("This source cannot be opened. NexQ did not keep where it came from.");
  });

  it("openBriefSource sends nothing for one", async () => {
    expect(isOpenable(src({ ref_id: "" }))).toBe(false);
    expect(await openBriefSource(src({ ref_id: "" }))).toBe("none");
    expect(wire.sent).toEqual([]);
    expect(wire.shown).toBe(0);
  });
});

describe("a sheet that is too old", () => {
  it("shows it in the time and makes the header's Refresh the primary button, with no banner of its own", async () => {
    const refresh = vi.fn(async () => {});
    useLiveBriefStore.setState({
      meetingId: "m1",
      sheet: { now: "Pricing", facts: [fact("A fact", src({}))], earlier: [], generated_at: Date.now() - 6 * 60_000 },
      hidden: false,
      run: bs("waiting"),
      settings: { ...DEFAULT_BRIEF_SETTINGS },
      workspaceEnabled: true,
      error: null,
      watchSettings: async () => () => {},
      attach: async () => () => {},
      refresh: refresh as never,
    });
    render(<BriefPanel />);
    expect(document.querySelector(".lb-stale")).toBeNull();
    expect(screen.queryByText(/Too old for answers/)).toBeNull();
    const age = document.querySelector(".lb-age") as HTMLElement;
    expect(age).toHaveAttribute("data-stale");
    await userEvent.hover(age);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Too old for answers. Refresh to use it again.");
    const buttons = screen.getAllByRole("button", { name: "Refresh" });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAttribute("data-primary");
    await userEvent.click(buttons[0]);
    expect(refresh).toHaveBeenCalled();
  });
});
