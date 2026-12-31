import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeetingAudioConfig, STTProviderType, VocabularyUsage } from "../lib/types";

const ipc = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  usage: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("../lib/ipc", () => ({
  getVocabulary: (workspaceId?: string | null) => ipc.get(workspaceId),
  setVocabulary: (terms: string[], workspaceId?: string | null) => ipc.set(terms, workspaceId),
  getVocabularyUsage: (workspaceId?: string | null) => ipc.usage(workspaceId),
}));

import { VocabularySettings } from "./VocabularySettings";
import { useConfigStore } from "../stores/configStore";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { useMeetingStore } from "../stores/meetingStore";
import type { WorkspaceSummary } from "../lib/types";

const usage = (over: Partial<VocabularyUsage> = {}): VocabularyUsage => ({
  total: 0,
  deepgram: 0,
  deepgram_model_supported: true,
  openai_live: 0,
  whisper: 0,
  ai: 0,
  ...over,
});

/** A list the fake backend keeps, per scope ("" = global), cleaned like the real one is. */
function backend(initial: Record<string, string[]> = {}) {
  const lists: Record<string, string[]> = { ...initial };
  ipc.get.mockImplementation(async (id?: string | null) => [...(lists[id ?? ""] ?? [])]);
  ipc.set.mockImplementation(async (terms: string[], id?: string | null) => {
    lists[id ?? ""] = terms;
    return terms;
  });
  ipc.usage.mockImplementation(async (id?: string | null) => usage({ total: (lists[id ?? ""] ?? []).length }));
  return lists;
}

const addBox = () => screen.getByRole("textbox", { name: "Add a term" });

/** A saved setup with the two engines given (the store starts with none). */
const setup = (youProvider: STTProviderType, themProvider: STTProviderType, mode: "online" | "in_person" = "online"): MeetingAudioConfig => ({
  you: { role: "You", device_id: "default", is_input_device: true, stt_provider: youProvider },
  them: { role: "Them", device_id: "default", is_input_device: false, stt_provider: themProvider },
  recording_enabled: true,
  preset_name: null,
  audio_mode: mode,
});

beforeEach(() => {
  ipc.get.mockReset();
  ipc.set.mockReset();
  ipc.usage.mockReset();
});

afterEach(() => {
  cleanup();
  useMeetingStore.setState({ audioMode: "online" });
  useWorkspaceStore.setState({ workspaces: useWorkspaceStore.getInitialState().workspaces });
});

describe("VocabularySettings", () => {
  it("does not repeat the page heading", async () => {
    backend();
    render(<VocabularySettings />);
    await screen.findByText(/No terms yet/);
    expect(screen.queryByRole("heading", { name: "Vocabulary" })).toBeNull();
  });

  it("opens empty for an install that never had a vocabulary", async () => {
    backend();
    render(<VocabularySettings />);
    expect(await screen.findByText(/No terms yet/)).toBeInTheDocument();
    expect(screen.getByText("0 terms")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  });

  it("opens empty, with a message, when the backend cannot read it", async () => {
    ipc.get.mockRejectedValue(new Error("no such table: vocabulary_terms"));
    ipc.usage.mockRejectedValue(new Error("no"));
    render(<VocabularySettings />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't read your vocabulary");
    expect(screen.getByText(/No terms yet/)).toBeInTheDocument();
  });

  it("adds a term with Enter, clears the box, and saves the whole list", async () => {
    const user = userEvent.setup();
    const lists = backend({ "": ["NexQ"] });
    render(<VocabularySettings />);
    await screen.findByText("NexQ");
    await user.type(addBox(), "  Acme Corp {Enter}");
    await waitFor(() => expect(ipc.set).toHaveBeenCalledWith(["NexQ", "Acme Corp"], null));
    expect(lists[""]).toEqual(["NexQ", "Acme Corp"]);
    expect(addBox()).toHaveValue("");
    expect(within(screen.getByRole("list", { name: "Terms" })).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("status")).toHaveTextContent("Added 1 term");
  });

  it("says a repeat (any case) was skipped and does not save it", async () => {
    const user = userEvent.setup();
    backend({ "": ["NexQ"] });
    render(<VocabularySettings />);
    await screen.findByText("NexQ");
    await user.type(addBox(), "nexq{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent("1 duplicate skipped");
    expect(ipc.set).not.toHaveBeenCalled();
  });

  it("refuses a term over 100 characters with a message", async () => {
    const user = userEvent.setup();
    backend();
    render(<VocabularySettings />);
    await screen.findByText(/No terms yet/);
    await user.click(addBox());
    await user.paste("x".repeat(101));
    await user.keyboard("{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent("at most 100 characters");
    expect(ipc.set).not.toHaveBeenCalled();
  });

  it("adds every line of a multi-line paste", async () => {
    const user = userEvent.setup();
    backend();
    render(<VocabularySettings />);
    await screen.findByText(/No terms yet/);
    await user.click(addBox());
    await user.paste("Alpha\nBeta\r\nalpha\n\nGamma");
    await waitFor(() => expect(ipc.set).toHaveBeenCalledWith(["Alpha", "Beta", "Gamma"], null));
    expect(screen.getByRole("status")).toHaveTextContent("Added 3 terms. 1 duplicate skipped.");
  });

  it("removes a term with its button", async () => {
    const user = userEvent.setup();
    backend({ "": ["NexQ", "Zoom"] });
    render(<VocabularySettings />);
    await screen.findByText("NexQ");
    await user.click(screen.getByRole("button", { name: "Remove NexQ" }));
    await waitFor(() => expect(ipc.set).toHaveBeenCalledWith(["Zoom"], null));
    expect(screen.queryByText("NexQ")).not.toBeInTheDocument();
  });

  it("empties the list only after a confirmation", async () => {
    const user = userEvent.setup();
    backend({ "": ["NexQ", "Zoom"] });
    render(<VocabularySettings />);
    await screen.findByText("NexQ");
    await user.click(screen.getByRole("button", { name: "Remove all" }));
    expect(ipc.set).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Remove all" }));
    await waitFor(() => expect(ipc.set).toHaveBeenCalledWith([], null));
  });

  it("previews a CSV (BOM, quotes, duplicates, invalid) before adding it", async () => {
    const user = userEvent.setup();
    backend({ "": ["Zoom"] });
    render(<VocabularySettings />);
    await screen.findByText("Zoom");
    const csv = "﻿term\r\nNexQ\r\n\"Acme, Inc.\"\r\nzoom\r\n\"\"\r\n";
    await user.upload(screen.getByLabelText("Choose a CSV file to import"), new File([csv], "terms.csv", { type: "text/csv" }));
    const preview = await screen.findByRole("group", { name: "Import preview" });
    expect(within(preview).getByText("terms.csv")).toBeInTheDocument();
    expect(preview).toHaveTextContent("2 to add");
    expect(preview).toHaveTextContent("1 duplicate");
    expect(preview).toHaveTextContent("1 invalid");
    expect(ipc.set).not.toHaveBeenCalled();
    await user.click(within(preview).getByRole("button", { name: "Add 2 terms" }));
    await waitFor(() => expect(ipc.set).toHaveBeenCalledWith(["Zoom", "NexQ", "Acme, Inc."], null));
    expect(screen.queryByRole("group", { name: "Import preview" })).not.toBeInTheDocument();
  });

  it("can cancel an import", async () => {
    const user = userEvent.setup();
    backend();
    render(<VocabularySettings />);
    await screen.findByText(/No terms yet/);
    await user.upload(screen.getByLabelText("Choose a CSV file to import"), new File(["NexQ"], "t.csv", { type: "text/csv" }));
    const preview = await screen.findByRole("group", { name: "Import preview" });
    await user.click(within(preview).getByRole("button", { name: "Cancel" }));
    expect(ipc.set).not.toHaveBeenCalled();
    expect(screen.queryByRole("group", { name: "Import preview" })).not.toBeInTheDocument();
  });

  it("keeps a workspace's list apart from the global one", async () => {
    const user = userEvent.setup();
    useWorkspaceStore.setState({
      workspaces: [
        ...useWorkspaceStore.getState().workspaces,
        { id: "ws1", name: "Acme deal", archived: false } as WorkspaceSummary,
      ],
    });
    const lists = backend({ "": ["Global"], ws1: ["Acme"] });
    render(<VocabularySettings />);
    await screen.findByText("Global");
    await user.click(screen.getByRole("combobox", { name: "Vocabulary list" }));
    await user.click(await screen.findByRole("option", { name: /Acme deal/ }));
    await screen.findByText("Acme");
    expect(screen.queryByText("Global")).not.toBeInTheDocument();
    expect(ipc.get).toHaveBeenLastCalledWith("ws1");
    await user.type(addBox(), "Widget{Enter}");
    await waitFor(() => expect(ipc.set).toHaveBeenCalledWith(["Acme", "Widget"], "ws1"));
    expect(lists[""]).toEqual(["Global"]);
  });

  it("shows which providers use the list, with their limits, and which do not", async () => {
    backend({ "": ["NexQ"] });
    ipc.usage.mockResolvedValue(usage({ total: 150, deepgram: 100, openai_live: 99, whisper: 40, ai: 90 }));
    render(<VocabularySettings />);
    expect(await screen.findByText(/Uses the first 100: 100 of your 150/)).toBeInTheDocument();
    expect(screen.getByText(/Uses the first 100: 99 of your 150/)).toBeInTheDocument(); // OpenAI Live
    expect(screen.getAllByText(/about 224 tokens: 40 of 150/)).toHaveLength(2); // Groq and OpenAI-compatible, and whisper.cpp
    expect(screen.getAllByText(/the first 90 of 150/)).toHaveLength(2); // the "Used now" line and the provider table
    const unsupported = screen.getByText("Not supported").parentElement as HTMLElement;
    for (const name of ["Azure Speech", "Cartesia", "Nemotron", "Web Speech", "Windows Speech"]) {
      expect(within(unsupported).getByText(new RegExp(name))).toBeInTheDocument();
    }
  });

  it("opens with Used now: what You and Them do with the list, and folds the provider table below", async () => {
    backend({ "": ["NexQ"] });
    ipc.usage.mockResolvedValue(usage({ total: 150, deepgram: 37, openai_live: 12, whisper: 40, ai: 90 }));
    useConfigStore.setState({
      deepgramConfig: { ...useConfigStore.getState().deepgramConfig, model: "nova-3" },
      meetingAudioConfig: setup("parakeet_tdt", "deepgram"),
    });
    render(<VocabularySettings />);
    const used = await screen.findByTestId("vocabulary-used-now");
    await waitFor(() => expect(used).toHaveTextContent("Deepgram Nova-3: 37 keyterms (first 100)."));
    expect(used).toHaveTextContent("Parakeet can't use a word list.");
    expect(within(used).getByText("You")).toBeInTheDocument();
    expect(within(used).getByText("Them")).toBeInTheDocument();
    useConfigStore.setState({ meetingAudioConfig: setup("openai_live", "deepgram") });
    await waitFor(() => expect(used).toHaveTextContent("OpenAI Live: 12 keyterms (first 100)."));
    // The full table is below the card, in a fold that starts closed.
    const table = screen.getByTestId("vocabulary-providers");
    expect(table.tagName).toBe("DETAILS");
    expect(table).not.toHaveAttribute("open");
    expect(used.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says Room for an in-person meeting, where You is not transcribed", async () => {
    backend();
    // The mode lives in the meeting store (the Audio page reads it there), not in the saved setup.
    useMeetingStore.setState({ audioMode: "in_person" });
    useConfigStore.setState({ meetingAudioConfig: setup("parakeet_tdt", "groq_whisper") });
    render(<VocabularySettings />);
    const used = await screen.findByTestId("vocabulary-used-now");
    expect(within(used).getByText("Room")).toBeInTheDocument();
    expect(within(used).queryByText("Them")).toBeNull();
    expect(used).toHaveTextContent("Not transcribed in a meeting in person.");
    expect(used).toHaveTextContent("Groq Whisper: sent as the prompt");
  });

  it("says You and Them for an online meeting", async () => {
    backend();
    useMeetingStore.setState({ audioMode: "online" });
    useConfigStore.setState({ meetingAudioConfig: setup("parakeet_tdt", "groq_whisper") });
    render(<VocabularySettings />);
    const used = await screen.findByTestId("vocabulary-used-now");
    expect(within(used).getByText("Them")).toBeInTheDocument();
    expect(within(used).queryByText("Room")).toBeNull();
  });

  it("shows the one-time notice for keyterms that did not fit, names them, and goes away for good when dismissed", async () => {
    const user = userEvent.setup();
    backend();
    useConfigStore.setState({ vocabularyOverflow: ["Alpha", "Beta"] });
    render(<VocabularySettings />);
    const notice = await screen.findByTestId("vocabulary-overflow");
    expect(notice).toHaveTextContent("2 keyterms did not fit and were left out: Alpha, Beta");
    await user.click(within(notice).getByRole("button", { name: "Got it" }));
    expect(screen.queryByTestId("vocabulary-overflow")).toBeNull();
    expect(useConfigStore.getState().vocabularyOverflow).toEqual([]);
  });

  it("tells how many keyterms moved even when all of them fit, and dismisses through the store", async () => {
    const user = userEvent.setup();
    backend();
    useConfigStore.setState({ vocabularyOverflow: [], vocabularyMoved: 37 });
    render(<VocabularySettings />);
    const notice = await screen.findByTestId("vocabulary-overflow");
    expect(notice).toHaveTextContent("37 Deepgram keyterms moved into your Vocabulary");
    expect(notice).toHaveTextContent("now also used by the AI and by engines that take a word list");
    expect(notice).not.toHaveTextContent("did not fit");
    await user.click(within(notice).getByRole("button", { name: "Got it" }));
    expect(useConfigStore.getState().vocabularyMoved).toBe(0);
    expect(screen.queryByTestId("vocabulary-overflow")).toBeNull();
  });

  it("shows no notice when everything fit", async () => {
    backend();
    useConfigStore.setState({ vocabularyOverflow: [] });
    render(<VocabularySettings />);
    await screen.findByText(/No terms yet/);
    expect(screen.queryByTestId("vocabulary-overflow")).toBeNull();
  });

  it("every control has hover help, with an import preview open", async () => {
    const user = userEvent.setup();
    backend({ "": ["NexQ"] });
    useConfigStore.setState({ vocabularyOverflow: ["Alpha"] });
    const { container } = render(<VocabularySettings />);
    await screen.findByText("NexQ");
    await user.upload(screen.getByLabelText("Choose a CSV file to import"), new File(["Zed"], "t.csv", { type: "text/csv" }));
    await screen.findByRole("group", { name: "Import preview" });
    expectHelpOnEveryControl(container);
  });

  it("says a Deepgram model without keyterms cannot use the list", async () => {
    backend({ "": ["NexQ"] });
    ipc.usage.mockResolvedValue(usage({ total: 1, deepgram: 0, deepgram_model_supported: false }));
    render(<VocabularySettings />);
    expect(await screen.findByText(/model has no keyterms/)).toBeInTheDocument();
  });
});
