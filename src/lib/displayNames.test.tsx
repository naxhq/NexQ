import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ get: async () => undefined, set: async () => {}, onKeyChange: async () => () => {} }),
}));

import i18n, { setLanguage } from "../i18n";
import { remoteSpeakerDisplayName, speakerDisplayName, speakerSideDisplayLabel, workspaceDisplayName } from "./displayNames";
import { getSpeakerLabel } from "./utils";
import { defaultRemoteSpeakerName } from "./speakerLabels";
import { TranscriptLine } from "../overlay/TranscriptLine";
import { SpeakerStatsPanel } from "../overlay/SpeakerStatsPanel";
import { SpeakerNamingBanner } from "../overlay/SpeakerNamingBanner";
import { TranscriptView } from "../launcher/meeting-details/TranscriptView";
import { SpeakersTab } from "../launcher/meeting-details/SpeakersTab";
import { mergeConsecutiveSegments } from "./mergeSegments";
import { WorkspaceRail } from "../workspace/WorkspaceRail";
import { WorkspaceDialog } from "../workspace/WorkspaceDialog";
import { MeetingWorkspaceChip } from "../workspace/MeetingWorkspaceChip";
import { WorkspaceActionsProvider } from "../workspace/WorkspaceActions";
import { useSpeakerStore } from "../stores/speakerStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { detailOf, mockBackend, seedWorkspaces, ws } from "../workspace/testUtils";
import type { Meeting, SpeakerIdentity, TranscriptSegment } from "./types";
import type { TranscriptSearchState } from "../hooks/useTranscriptSearch";

const t = i18n.t.bind(i18n);

afterEach(async () => {
  cleanup();
  await setLanguage("en");
});

const T0 = 1_700_000_000_000;
const seg = (over: Partial<TranscriptSegment>): TranscriptSegment => ({
  id: "s1",
  text: "Hello there",
  speaker: "Them",
  speaker_id: "them",
  timestamp_ms: T0,
  is_final: true,
  confidence: 1,
  ...over,
});
const stats = { segment_count: 1, word_count: 4, talk_time_ms: 1000, last_spoke_ms: 0 };
const person = (id: string, display_name: string, source: SpeakerIdentity["source"] = "diarization"): SpeakerIdentity => ({ id, display_name, source, stats });

describe("the helpers", () => {
  it("translate a saved default only, in each language, and keep the English twin for exports", async () => {
    await setLanguage("de");
    expect(speakerDisplayName("You", t, "you")).toBe("Ich");
    expect(speakerDisplayName("Them", t, "them")).toBe("Andere");
    expect(speakerDisplayName("Room", t, "room")).toBe("Raum");
    expect(speakerDisplayName("Speaker 3", t, "2")).toBe("Sprecher 3");
    expect(remoteSpeakerDisplayName("S2", t)).toBe("Sprecher 2");
    expect(remoteSpeakerDisplayName("Z9", t)).toBe("Z9");
    expect(speakerDisplayName("Erin", t, "1")).toBe("Erin");
    // A person who was named "You" is not the built-in one.
    expect(speakerDisplayName("You", t, "3")).toBe("You");
    expect(speakerSideDisplayLabel("User", t)).toBe("Ich");
    expect(speakerSideDisplayLabel("Them", t)).toBe("Andere");
    expect(speakerSideDisplayLabel("Interviewer", t)).toBe("Andere");
    expect(workspaceDisplayName({ id: "general", name: "General" }, t)).toBe("Allgemein");
    expect(workspaceDisplayName({ id: "general", name: "Home base" }, t)).toBe("Home base");
    expect(workspaceDisplayName({ id: "acme", name: "General" }, t)).toBe("General");
    await setLanguage("ja");
    expect(speakerDisplayName("You", t, "you")).toBe("自分");
    expect(speakerDisplayName("Speaker 2", t, "1")).toBe("話者2");
    expect(workspaceDisplayName({ id: "general", name: "General" }, t)).toBe("全般");
    // What exports and AI context read stays English.
    expect(getSpeakerLabel("User")).toBe("You");
    expect(getSpeakerLabel("Them")).toBe("Them");
    expect(defaultRemoteSpeakerName("S2")).toBe("Speaker 2");
  });

  it("has the speaker term of the termbase in every language", async () => {
    const expected: Record<string, string> = { en: "Speaker 2", de: "Sprecher 2", es: "Hablante 2", fr: "Intervenant 2", "pt-BR": "Falante 2", "zh-CN": "说话人 2", ja: "話者2", ru: "Спикер 2" };
    for (const [lang, text] of Object.entries(expected)) {
      await setLanguage(lang);
      expect(speakerDisplayName("Speaker 2", t, "1")).toBe(text);
    }
  });
});

describe("the live transcript line", () => {
  beforeEach(() => {
    useSpeakerStore.getState().reset();
    useSpeakerStore.getState().initForOnline();
    useSpeakerStore.getState().addSpeaker("0");
  });

  it.each([
    ["de", "Ich", "Andere", "Sprecher 1", "Sprecher 2"],
    ["ja", "自分", "相手", "話者1", "話者2"],
    ["ru", "Вы", "Другие", "Спикер 1", "Спикер 2"],
  ])("shows You, Them and Speaker N in %s, and keeps the saved English", async (lang, you, them, one, two) => {
    await setLanguage(lang);
    render(
      <>
        <TranscriptLine segment={seg({ id: "a", speaker: "User", speaker_id: "you" })} />
        <TranscriptLine segment={seg({ id: "b" })} />
        <TranscriptLine segment={seg({ id: "c", speaker_id: "0" })} />
        <TranscriptLine segment={seg({ id: "d", speaker_tag: "S2" })} />
      </>,
    );
    expect(screen.getByText(you)).toBeInTheDocument();
    expect(screen.getByText(them)).toBeInTheDocument();
    expect(screen.getByText(one)).toBeInTheDocument();
    expect(screen.getByText(two)).toBeInTheDocument();
    expect(useSpeakerStore.getState().speakers["you"].display_name).toBe("You");
    expect(useSpeakerStore.getState().speakers["0"].display_name).toBe("Speaker 1");
  });

  it("shows a name the person typed as typed", async () => {
    await setLanguage("de");
    act(() => useSpeakerStore.getState().renameSpeaker("0", "Erin"));
    render(<TranscriptLine segment={seg({ speaker_id: "0" })} />);
    expect(screen.getByText("Erin")).toBeInTheDocument();
  });

  it("saves nothing when the translated name is submitted unchanged, and a new name when it is typed", async () => {
    await setLanguage("de");
    render(<TranscriptLine segment={seg({ speaker_id: "0" })} />);
    await userEvent.click(screen.getByText("Sprecher 1"));
    const input = screen.getByDisplayValue("Sprecher 1");
    await userEvent.type(input, "{Enter}");
    expect(useSpeakerStore.getState().speakers["0"].display_name).toBe("Speaker 1");
    await userEvent.click(screen.getByText("Sprecher 1"));
    const again = screen.getByDisplayValue("Sprecher 1");
    await userEvent.clear(again);
    await userEvent.type(again, "Erin{Enter}");
    expect(useSpeakerStore.getState().speakers["0"].display_name).toBe("Erin");
  });
});

describe("the speaker stats and the naming banner", () => {
  beforeEach(() => {
    useSpeakerStore.getState().reset();
    useSpeakerStore.getState().initForOnline();
    useSpeakerStore.getState().addSpeaker("0");
  });

  it("show the names in the UI language and rename against what is shown", async () => {
    await setLanguage("ja");
    render(<SpeakerStatsPanel isOpen />);
    expect(screen.getByText("自分")).toBeInTheDocument();
    expect(screen.getByText("相手")).toBeInTheDocument();
    const speaker = screen.getByText("話者1");
    await userEvent.click(speaker);
    await userEvent.type(screen.getByDisplayValue("話者1"), "{Enter}");
    expect(useSpeakerStore.getState().speakers["0"].display_name).toBe("Speaker 1");
    await userEvent.click(screen.getByText("話者1"));
    const input = screen.getByDisplayValue("話者1");
    await userEvent.clear(input);
    await userEvent.type(input, "山田{Enter}");
    expect(useSpeakerStore.getState().speakers["0"].display_name).toBe("山田");
  });

  it("names the detected speaker and the merge targets in the UI language", async () => {
    await setLanguage("de");
    useSpeakerStore.getState().addSpeaker("1");
    useSpeakerStore.setState({ pendingNaming: "0" });
    render(<SpeakerNamingBanner />);
    expect(screen.getByText("Sprecher 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sprecher 2" })).toBeInTheDocument();
    // Only people told apart by voice: the lines of "You" and "Them" have no Undo.
    expect(screen.queryByRole("button", { name: /Ich/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Andere/ })).toBeNull();
  });
});

describe("a past meeting", () => {
  const VIEWPORT = 600;
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => VIEWPORT });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 800 });
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => 48 });
  });
  afterEach(() => {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight;
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetHeight;
  });

  const search: TranscriptSearchState = {
    query: "",
    setQuery: () => {},
    isOpen: false,
    open: () => {},
    close: () => {},
    matches: [],
    currentMatchIndex: 0,
    nextMatch: () => {},
    prevMatch: () => {},
    totalMatches: 0,
  };

  const lines: TranscriptSegment[] = [
    seg({ id: "1", speaker: "User", speaker_id: "you", timestamp_ms: T0 }),
    seg({ id: "2", speaker_tag: "S2", timestamp_ms: T0 + 10_000 }),
    seg({ id: "3", speaker_tag: "S1", timestamp_ms: T0 + 20_000 }),
    seg({ id: "4", speaker: "Them", speaker_id: "them", timestamp_ms: T0 + 30_000 }),
  ];

  function transcript(speakers: SpeakerIdentity[], onRenameSpeaker = vi.fn()) {
    render(
      <div style={{ height: VIEWPORT }}>
        <TranscriptView
          segments={lines}
          mergedSegments={mergeConsecutiveSegments(lines)}
          search={search}
          meetingStartTime={T0}
          speakers={speakers}
          onRenameSpeaker={onRenameSpeaker}
        />
      </div>,
    );
    return onRenameSpeaker;
  }

  it.each([
    ["de", "Ich", "Andere", "Sprecher 2"],
    ["ja", "自分", "相手", "話者2"],
    ["ru", "Вы", "Другие", "Спикер 2"],
  ])("labels the lines in %s, a name typed earlier as typed", async (lang, you, them, two) => {
    await setLanguage(lang);
    transcript([
      person("you", "You", "fixed"),
      person("them", "Them", "fixed"),
      person("them:S1", "Erin", "remote_tag"),
    ]);
    expect(screen.getByText(you)).toBeInTheDocument();
    expect(screen.getByText(them)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: two })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Erin" })).toBeInTheDocument();
  });

  it("renames a remote voice only when the shown name changed", async () => {
    await setLanguage("de");
    const onRename = transcript([]);
    await userEvent.click(screen.getByRole("button", { name: "Sprecher 2" }));
    await userEvent.type(screen.getByDisplayValue("Sprecher 2"), "{Enter}");
    expect(onRename).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Sprecher 2" }));
    const input = screen.getByDisplayValue("Sprecher 2");
    await userEvent.clear(input);
    await userEvent.type(input, "Mia{Enter}");
    expect(onRename).toHaveBeenCalledWith("them:S2", "Mia");
  });

  const meeting = (speakers: SpeakerIdentity[]): Meeting =>
    ({
      id: "m1",
      title: "Sync",
      start_time: new Date(T0).toISOString(),
      end_time: new Date(T0 + 60_000).toISOString(),
      duration_seconds: 60,
      transcript: [
        seg({ id: "1", speaker: "User", speaker_id: "you", text: "one two three" }),
        seg({ id: "2", speaker: "Them", speaker_id: "them", text: "four five six", timestamp_ms: T0 + 5_000 }),
        seg({ id: "3", speaker: "Them", speaker_id: "0", text: "seven eight", timestamp_ms: T0 + 10_000 }),
      ],
      speakers,
    }) as unknown as Meeting;

  it.each([
    ["de", "Ich", "Andere", "Sprecher 1"],
    ["ja", "自分", "相手", "話者1"],
    ["ru", "Вы", "Другие", "Спикер 1"],
  ])("shows the speakers tab in %s from the saved English names", async (lang, you, them, one) => {
    await setLanguage(lang);
    render(<SpeakersTab meeting={meeting([person("you", "You", "fixed"), person("them", "Them", "fixed"), person("0", "Speaker 1")])} />);
    expect(screen.getAllByText(you).length).toBeGreaterThan(0);
    expect(screen.getAllByText(them).length).toBeGreaterThan(0);
    expect(screen.getAllByText(one).length).toBeGreaterThan(0);
    expect(screen.queryByText("You")).toBeNull();
    expect(screen.queryByText("Speaker 1")).toBeNull();
  });

  it("shows a renamed speaker as typed, and keeps the field on what is shown", async () => {
    await setLanguage("de");
    render(<SpeakersTab meeting={meeting([person("you", "You", "fixed"), person("them", "Them", "fixed"), person("0", "Erin")])} />);
    expect(screen.getAllByText("Erin").length).toBeGreaterThan(0);
    expect(screen.queryByText("Sprecher 1")).toBeNull();
  });

  it("starts the rename field of Speaker N on the translated name and shows it again when left unchanged", async () => {
    await setLanguage("de");
    render(<SpeakersTab meeting={meeting([person("you", "You", "fixed"), person("them", "Them", "fixed"), person("0", "Speaker 1")])} />);
    await userEvent.click(screen.getAllByRole("button", { name: /Sprecher 1/ })[0]);
    const input = screen.getByDisplayValue("Sprecher 1");
    await userEvent.type(input, "{Enter}");
    // Unchanged: the row still shows the translated default, not an edited name.
    expect(screen.getAllByText("Sprecher 1").length).toBeGreaterThan(0);
  });
});

describe("workspaces", () => {
  const GENERAL = ws({ id: "general", name: "General", is_default: true });
  const RENAMED = ws({ id: "general", name: "Home base", is_default: true });
  const ACME = ws({ id: "acme", name: "Acme", is_default: false, sort: 1 });

  afterEach(() => {
    useMeetingStore.setState({ activeMeeting: null, activeBorrowed: [] });
  });

  function rail() {
    render(
      <WorkspaceActionsProvider>
        <WorkspaceRail narrow onOpenMeeting={() => {}} onShowMeetings={() => {}} meetingQuery="" onMeetingQuery={() => {}} />
      </WorkspaceActionsProvider>,
    );
  }

  it.each([
    ["de", "Allgemein"],
    ["ja", "全般"],
    ["ru", "Общие"],
  ])("shows the default workspace in %s on the rail while it is still named General", async (lang, general) => {
    mockBackend({ list_workspaces: [GENERAL, ACME] });
    seedWorkspaces([GENERAL, ACME], "general");
    await setLanguage(lang);
    rail();
    expect(screen.getByRole("button", { name: general })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Acme" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "General" })).toBeNull();
    expect(useWorkspaceStore.getState().workspaces[0].name).toBe("General");
  });

  it("shows a renamed default workspace as typed", async () => {
    mockBackend({ list_workspaces: [RENAMED, ACME] });
    seedWorkspaces([RENAMED, ACME], "general");
    await setLanguage("de");
    rail();
    expect(screen.getByRole("button", { name: "Home base" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Allgemein" })).toBeNull();
  });

  it.each([
    ["de", "Allgemein"],
    ["ja", "全般"],
    ["ru", "Общие"],
  ])("names the home of a running meeting in %s on the chip", async (lang, general) => {
    mockBackend({ get_meeting_scope: { meeting_id: "m1", home: "general", borrowed: [], effective: ["general"] } });
    seedWorkspaces([GENERAL, ACME], "general");
    useMeetingStore.setState({ activeMeeting: { id: "m1", title: "Live", workspace_id: "general" } as never, activeBorrowed: [] });
    await setLanguage(lang);
    render(<MeetingWorkspaceChip meetingId="m1" />);
    expect(await screen.findByText(general)).toBeInTheDocument();
  });

  it("names a renamed home as typed on the chip", async () => {
    mockBackend({ get_meeting_scope: { meeting_id: "m1", home: "general", borrowed: [], effective: ["general"] } });
    seedWorkspaces([RENAMED, ACME], "general");
    useMeetingStore.setState({ activeMeeting: { id: "m1", title: "Live", workspace_id: "general" } as never, activeBorrowed: [] });
    await setLanguage("de");
    render(<MeetingWorkspaceChip meetingId="m1" />);
    expect(await screen.findByText("Home base")).toBeInTheDocument();
  });

  it("starts the settings field on the shown name and saves the unchanged shown name as General", async () => {
    const backend = mockBackend({ list_workspaces: [GENERAL, ACME], update_workspace: detailOf(GENERAL) });
    seedWorkspaces([GENERAL, ACME], "general");
    await setLanguage("de");
    render(<WorkspaceDialog open workspace={GENERAL} detail={detailOf(GENERAL)} onClose={() => {}} />);
    const field = screen.getByLabelText(i18n.t("workspace:dialog.name")) as HTMLInputElement;
    expect(field.value).toBe("Allgemein");
    fireEvent.click(screen.getByRole("button", { name: i18n.t("workspace:common.save") }));
    await waitFor(() => expect(backend.called("update_workspace").length).toBe(1));
    const patch = backend.called("update_workspace")[0].args.patch as { name: string };
    expect(patch.name).toBe("General");
  });
});
