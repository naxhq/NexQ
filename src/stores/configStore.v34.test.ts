// The 3.4.0 settings contracts: Speakers, the one vocabulary, the local first run, the interface language and
// the Stats memory. Each one is loaded from a config saved by v3.1.0 and by v3.3.0 (which have none of them),
// and from a fresh install, and must come out the way the migration rules say.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sttSetupIssues } from "../lib/sttSetup";
import type { LocalSTTEngineInfo } from "../lib/types";

const saved = vi.hoisted(() => new Map<string, unknown>());
const invoke = vi.hoisted(() => vi.fn(async (_cmd: string, _args?: unknown): Promise<unknown> => null));
const setLanguage = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async (key: string) => saved.get(key),
    set: async (key: string, value: unknown) => void saved.set(key, value),
    onKeyChange: async () => () => {},
  }),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string, args?: unknown) => invoke(cmd, args) }));
vi.mock("../i18n/setLanguage", () => ({ setLanguage: (l: string) => setLanguage(l), currentLanguage: () => "en" }));

async function freshStore() {
  vi.resetModules();
  return (await import("./configStore")).useConfigStore;
}

const side = (role: "You" | "Them", provider: string, input: boolean, model?: string) => ({
  role,
  device_id: "default",
  is_input_device: input,
  stt_provider: provider,
  ...(model ? { local_model_id: model } : {}),
});
const audio = (you: ReturnType<typeof side>, them: ReturnType<typeof side>) => ({ you, them, recording_enabled: false, preset_name: null });

const deepgram = (over: Record<string, unknown> = {}) => ({
  model: "nova-3",
  smart_format: false,
  interim_results: true,
  endpointing: 300,
  punctuate: true,
  diarize: true,
  profanity_filter: false,
  numerals: false,
  dictation: false,
  vad_events: true,
  keyterms: [] as string[],
  ...over,
});

/** What v3.1.0 saved (no Them-source, proxy, detection policies, import provider...). */
const V310 = () =>
  new Map<string, unknown>([
    ["theme", "dark"],
    ["sttProvider", "deepgram"],
    ["llmProvider", "openai"],
    ["llmModel", "gpt-4o"],
    ["firstRunCompleted", true],
    ["meetingAudioConfig", audio(side("You", "web_speech", true), side("Them", "deepgram", false))],
    ["deepgramConfig", deepgram({ keyterms: ["NexQ", "Acme Corp", "Parakeet"] })],
    ["diarizationEnabled", true],
    ["echoCancellation", true],
  ]);

/** What v3.3.0 saved: the same plus Them source, proxy, detection policies and the import provider. */
const V330 = () => {
  const m = V310();
  m.set("themAudioSource", { kind: "all" });
  m.set("proxy", { mode: "system" });
  m.set("importProvider", { id: "deepgram", model: "nova-3" });
  m.set("autoSummary", true);
  m.set("aiTitles", true);
  m.set("autoSummaryNoticeShown", true);
  m.set("meetingDetection", { enabled: true, auto_dismiss_secs: 120, default_scenario: "interview", check_interval_secs: 5, end_when_call_ends: true, app_policies: { zoom: "ask", teams: "off" } });
  return m;
};

const load = (m: Map<string, unknown>) => {
  saved.clear();
  for (const [k, v] of m) saved.set(k, structuredClone(v));
};

const engines = (parakeetDownloaded: boolean): LocalSTTEngineInfo[] => [
  {
    engine: "parakeet_tdt",
    name: "Parakeet",
    description: "",
    models: [{ id: "parakeet-tdt-0.6b-v3-int8", engine: "parakeet_tdt", name: "Parakeet v3", size_bytes: 1, accuracy_rating: 5, speed_rating: 4, is_streaming: true, is_downloaded: parakeetDownloaded }],
  },
];

/** The in-memory global vocabulary behind get_vocabulary / set_vocabulary. */
function vocabularyBackend(initial: string[], opts: { failRead?: boolean; badAnswer?: boolean } = {}) {
  const state = { terms: [...initial], writes: [] as string[][], deepgramConfigs: [] as Array<{ keyterms: string[]; diarize: boolean }> };
  invoke.mockImplementation(async (cmd: string, args?: unknown) => {
    if (cmd === "get_vocabulary") {
      if (opts.failRead) throw new Error("The meetings file isn't open yet.");
      return opts.badAnswer ? null : [...state.terms];
    }
    if (cmd === "set_vocabulary") {
      const terms = (args as { terms: string[] }).terms;
      state.writes.push(terms);
      state.terms = [...terms];
      return terms;
    }
    if (cmd === "update_deepgram_config") state.deepgramConfigs.push(JSON.parse((args as { configJson: string }).configJson));
    return null;
  });
  return state;
}

beforeEach(() => {
  saved.clear();
  invoke.mockReset();
  invoke.mockImplementation(async () => null);
  setLanguage.mockClear();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("speakers: migrated from the saved Deepgram diarize, and the source of deepgramConfig.diarize", () => {
  const cases: Array<[string, () => Map<string, unknown>, boolean]> = [
    ["v3.1.0: Them on Deepgram Nova-3 with diarize on", V310, true],
    ["v3.3.0: Them on Deepgram Nova-3 with diarize on", V330, true],
    [
      "Nova-2 counts as Nova",
      () => V330().set("deepgramConfig", deepgram({ model: "nova-2" })),
      true,
    ],
    [
      "Them on Deepgram Nova with diarize off",
      () => V330().set("deepgramConfig", deepgram({ diarize: false })),
      false,
    ],
    [
      "Them on Deepgram Flux, which cannot tell voices apart",
      () => V330().set("deepgramConfig", deepgram({ model: "flux-general-en" })),
      false,
    ],
    [
      "only You on Deepgram: nothing was ever diarized",
      () => V330().set("meetingAudioConfig", audio(side("You", "deepgram", true), side("Them", "parakeet_tdt", false, "parakeet-tdt-0.6b-v3-int8"))),
      false,
    ],
    [
      "both sides local, a leftover diarize on",
      () => V330().set("meetingAudioConfig", audio(side("You", "parakeet_tdt", true, "parakeet-tdt-0.6b-v3-int8"), side("Them", "whisper_cpp", false, "base"))),
      false,
    ],
    [
      "saved Deepgram config absent: the backend ran the defaults (Nova-3, diarize on)",
      () => {
        const m = V330();
        m.delete("deepgramConfig");
        return m;
      },
      true,
    ],
  ];

  for (const [name, make, enabled] of cases) {
    it(`${name} -> speakers ${enabled ? "on" : "off"}`, async () => {
      const config = make();
      load(config);
      const store = await freshStore();
      await store.getState().loadConfig();
      expect(store.getState().speakers).toEqual({ enabled, localOnly: false });
      // saved once, so the next load reads it as saved
      expect(saved.get("speakers")).toEqual({ enabled, localOnly: false });
      // Deepgram's diarize is derived from it, in the store and in what the backend gets
      expect(store.getState().deepgramConfig.diarize).toBe(enabled);
      await vi.waitFor(() => {
        const sent = invoke.mock.calls.filter(([c]) => c === "update_deepgram_config").map(([, a]) => JSON.parse((a as { configJson: string }).configJson) as { diarize: boolean });
        expect(sent[sent.length - 1]?.diarize).toBe(enabled);
      });
      // the old frontend-only flag is gone
      expect(store.getState()).not.toHaveProperty("diarizationEnabled");
    });
  }

  it("never changes who is on which engine: the saved audio config loads as saved", async () => {
    for (const make of [V310, V330]) {
      const config = make();
      load(config);
      const store = await freshStore();
      await store.getState().loadConfig();
      expect(store.getState().meetingAudioConfig).toEqual(config.get("meetingAudioConfig"));
      expect(saved.get("meetingAudioConfig")).toEqual(config.get("meetingAudioConfig"));
      expect(store.getState().sttProvider).toBe("deepgram");
    }
  });

  it("a saved Speakers setting is read as saved, whatever Deepgram's old diarize says", async () => {
    const m = V330();
    m.set("speakers", { enabled: false, localOnly: true });
    load(m);
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().speakers).toEqual({ enabled: false, localOnly: true });
    expect(store.getState().deepgramConfig.diarize).toBe(false);
    expect(saved.get("deepgramConfig")).toMatchObject({ diarize: false });
  });

  it("the derived diarize is on only when speakers are on and not 'only on this PC'", async () => {
    load(V330());
    const store = await freshStore();
    await store.getState().loadConfig();
    const sent = () => invoke.mock.calls.filter(([c]) => c === "update_deepgram_config").map(([, a]) => (JSON.parse((a as { configJson: string }).configJson) as { diarize: boolean }).diarize);
    const lastSent = () => sent()[sent().length - 1];

    store.getState().setSpeakers({ localOnly: true });
    expect(store.getState().speakers).toEqual({ enabled: true, localOnly: true });
    expect(store.getState().deepgramConfig.diarize).toBe(false);
    await vi.waitFor(() => expect(lastSent()).toBe(false));
    expect(saved.get("speakers")).toEqual({ enabled: true, localOnly: true });
    expect(saved.get("deepgramConfig")).toMatchObject({ diarize: false });

    store.getState().setSpeakers({ localOnly: false });
    expect(store.getState().deepgramConfig.diarize).toBe(true);
    await vi.waitFor(() => expect(lastSent()).toBe(true));

    store.getState().setSpeakers({ enabled: false });
    expect(store.getState().deepgramConfig.diarize).toBe(false);
    await vi.waitFor(() => expect(lastSent()).toBe(false));
  });

  it("nothing else can switch Deepgram's diarize: the Deepgram settings follow the Speakers setting", async () => {
    const m = V330();
    m.set("speakers", { enabled: false, localOnly: false });
    load(m);
    const store = await freshStore();
    await store.getState().loadConfig();
    store.getState().setDeepgramConfig({ ...store.getState().deepgramConfig, diarize: true });
    expect(store.getState().deepgramConfig.diarize).toBe(false);
    await vi.waitFor(() => expect(saved.get("deepgramConfig")).toMatchObject({ diarize: false }));
  });
});

describe("one vocabulary: the Deepgram keyterms move into the top of the global list, once", () => {
  it("v3.1.0 and v3.3.0 configs: keyterms first, then the person's own terms, repeats dropped whatever their case", async () => {
    for (const make of [V310, V330]) {
      const backend = vocabularyBackend(["Kubernetes", "nexq", "Zed"]);
      load(make());
      const store = await freshStore();
      await store.getState().loadConfig();
      await vi.waitFor(() => expect(store.getState().vocabularyMerged).toBe(true));
      expect(backend.writes).toEqual([["NexQ", "Acme Corp", "Parakeet", "Kubernetes", "Zed"]]);
      expect(store.getState().deepgramConfig.keyterms).toEqual([]);
      expect(saved.get("deepgramConfig")).toMatchObject({ keyterms: [], model: "nova-3" });
      expect(saved.get("vocabularyMerged")).toBe(true);
      expect(store.getState().vocabularyOverflow).toEqual([]);
      // the backend is sent the config without keyterms: the vocabulary carries them now
      expect(backend.deepgramConfigs[backend.deepgramConfigs.length - 1]?.keyterms).toEqual([]);
    }
  });

  it("is idempotent: a second load changes nothing and writes nothing", async () => {
    const backend = vocabularyBackend(["Zed"]);
    load(V330());
    const first = await freshStore();
    await first.getState().loadConfig();
    await vi.waitFor(() => expect(first.getState().vocabularyMerged).toBe(true));
    const after = [...backend.terms];
    const deepgramSaved = structuredClone(saved.get("deepgramConfig"));
    backend.writes.length = 0;

    const second = await freshStore();
    await second.getState().loadConfig();
    await new Promise((r) => setTimeout(r, 20));
    expect(backend.writes).toEqual([]);
    expect(backend.terms).toEqual(after);
    expect(saved.get("deepgramConfig")).toEqual(deepgramSaved);
    expect(second.getState().vocabularyMerged).toBe(true);
  });

  it("the cap applies: keyterms that do not fit are stored for a one-time notice, the person's terms are kept", async () => {
    const own = Array.from({ length: 998 }, (_, i) => `own${i}`);
    const backend = vocabularyBackend(own);
    const m = V330();
    m.set("deepgramConfig", deepgram({ keyterms: ["k1", "k2", "k3", "k4"] }));
    load(m);
    const store = await freshStore();
    await store.getState().loadConfig();
    await vi.waitFor(() => expect(store.getState().vocabularyMerged).toBe(true));
    expect(backend.writes[0]).toHaveLength(1000);
    expect(backend.writes[0].slice(0, 2)).toEqual(["k1", "k2"]);
    expect(backend.writes[0].slice(2)).toEqual(own);
    expect(store.getState().vocabularyOverflow).toEqual(["k3", "k4"]);
    expect(saved.get("vocabularyOverflow")).toEqual(["k3", "k4"]);

    // it survives a restart until the notice is dismissed, and then it is gone
    const again = await freshStore();
    await again.getState().loadConfig();
    expect(again.getState().vocabularyOverflow).toEqual(["k3", "k4"]);
    again.getState().dismissVocabularyOverflow();
    await vi.waitFor(() => expect(saved.get("vocabularyOverflow")).toEqual([]));
    expect(again.getState().vocabularyOverflow).toEqual([]);
  });

  it("with no keyterms there is nothing to move: it is marked done and the vocabulary is not touched", async () => {
    const backend = vocabularyBackend(["Zed"]);
    const m = V330();
    m.set("deepgramConfig", deepgram());
    load(m);
    const store = await freshStore();
    await store.getState().loadConfig();
    await vi.waitFor(() => expect(store.getState().vocabularyMerged).toBe(true));
    expect(backend.writes).toEqual([]);
    expect(invoke.mock.calls.some(([c]) => c === "get_vocabulary")).toBe(false);
    expect(saved.get("vocabularyMerged")).toBe(true);
  });

  it("when the meetings file cannot be read the keyterms stay where they were and the next load moves them", async () => {
    vocabularyBackend([], { failRead: true });
    load(V330());
    const store = await freshStore();
    await store.getState().loadConfig();
    await new Promise((r) => setTimeout(r, 20));
    expect(store.getState().vocabularyMerged).toBe(false);
    expect(store.getState().deepgramConfig.keyterms).toEqual(["NexQ", "Acme Corp", "Parakeet"]);
    expect(saved.has("vocabularyMerged")).toBe(false);
    expect((saved.get("deepgramConfig") as { keyterms: string[] }).keyterms).toEqual(["NexQ", "Acme Corp", "Parakeet"]);

    const backend = vocabularyBackend(["Zed"]);
    const next = await freshStore();
    await next.getState().loadConfig();
    await vi.waitFor(() => expect(next.getState().vocabularyMerged).toBe(true));
    expect(backend.writes).toEqual([["NexQ", "Acme Corp", "Parakeet", "Zed"]]);
  });

  it("never writes a list built on an answer that is not a list (that would replace the person's own terms)", async () => {
    const backend = vocabularyBackend(["Zed"], { badAnswer: true });
    load(V330());
    const store = await freshStore();
    await store.getState().loadConfig();
    await new Promise((r) => setTimeout(r, 20));
    expect(backend.writes).toEqual([]);
    expect(store.getState().vocabularyMerged).toBe(false);
    expect(store.getState().deepgramConfig.keyterms).toHaveLength(3);
  });
});

describe("a fresh install starts on this PC", () => {
  it("both sides use Parakeet TDT 0.6B v3 int8 and show needs setup until it is downloaded", async () => {
    const store = await freshStore();
    await store.getState().loadConfig();
    const config = store.getState().meetingAudioConfig!;
    for (const who of ["you", "them"] as const) {
      expect(config[who].stt_provider).toBe("parakeet_tdt");
      expect(config[who].local_model_id).toBe("parakeet-tdt-0.6b-v3-int8");
    }
    expect(config.you.is_input_device).toBe(true);
    expect(config.them.is_input_device).toBe(false);
    expect(saved.get("meetingAudioConfig")).toEqual(config);
    expect(store.getState().sttProvider).toBe("parakeet_tdt");
    expect(saved.get("sttProvider")).toBe("parakeet_tdt");
    // nothing online was chosen, and nothing was sent anywhere
    expect(JSON.stringify(config)).not.toMatch(/deepgram|web_speech|groq|azure|whisper_api|cartesia/);
    expect(invoke.mock.calls.some(([c]) => /download/i.test(c))).toBe(false);

    const missing = sttSetupIssues(config, engines(false));
    expect(missing.you).toMatchObject({ reason: "model" });
    expect(missing.them).toMatchObject({ reason: "model" });
    expect(sttSetupIssues(config, engines(true))).toEqual({});
  });

  it("a fresh install has speakers off, no keyterms to move, English and the month view of all workspaces", async () => {
    const store = await freshStore();
    await store.getState().loadConfig();
    const s = store.getState();
    expect(s.speakers).toEqual({ enabled: false, localOnly: false });
    expect(s.deepgramConfig.diarize).toBe(false);
    await vi.waitFor(() => expect(store.getState().vocabularyMerged).toBe(true));
    expect(store.getState().vocabularyOverflow).toEqual([]);
    expect(s.uiLanguage).toBe("en");
    expect(s.statsScope).toBe("all");
    expect(s.statsPeriod).toBe("month");
  });

  it("a saved config never changes: v3.1.0 and v3.3.0 keep Web Speech + Deepgram, and so do older ones that lack an audio config", async () => {
    for (const make of [V310, V330]) {
      const config = make();
      load(config);
      const store = await freshStore();
      await store.getState().loadConfig();
      expect(store.getState().meetingAudioConfig).toEqual(config.get("meetingAudioConfig"));
    }
    // an old config with an AI provider but no audio config still gets the default it always got
    saved.clear();
    saved.set("llmProvider", "openai");
    const old = await freshStore();
    await old.getState().loadConfig();
    expect(old.getState().meetingAudioConfig).toMatchObject({ you: { stt_provider: "web_speech" }, them: { stt_provider: "deepgram" } });
    expect(old.getState().sttProvider).toBe("windows_native");
    // so does one that only has a finished first run
    saved.clear();
    saved.set("firstRunCompleted", true);
    const finished = await freshStore();
    await finished.getState().loadConfig();
    expect(finished.getState().meetingAudioConfig?.you.stt_provider).toBe("web_speech");
  });

  it("the second launch of a fresh install keeps what the first one created", async () => {
    const first = await freshStore();
    await first.getState().loadConfig();
    const created = structuredClone(first.getState().meetingAudioConfig);
    const second = await freshStore();
    await second.getState().loadConfig();
    expect(second.getState().meetingAudioConfig).toEqual(created);
    expect(second.getState().sttProvider).toBe("parakeet_tdt");
  });
});

describe("interface language", () => {
  it("is English for a config saved by v3.1.0 or v3.3.0, and tells the i18n module", async () => {
    for (const make of [V310, V330]) {
      load(make());
      setLanguage.mockClear();
      const store = await freshStore();
      await store.getState().loadConfig();
      expect(store.getState().uiLanguage).toBe("en");
      expect(setLanguage).toHaveBeenCalledWith("en");
    }
  });

  it("restores a saved language, falls back to English for one it does not know, and persists a change", async () => {
    saved.set("uiLanguage", "pt-BR");
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().uiLanguage).toBe("pt-BR");
    expect(setLanguage).toHaveBeenLastCalledWith("pt-BR");

    store.getState().setUiLanguage("ja");
    expect(store.getState().uiLanguage).toBe("ja");
    expect(setLanguage).toHaveBeenLastCalledWith("ja");
    await vi.waitFor(() => expect(saved.get("uiLanguage")).toBe("ja"));

    saved.set("uiLanguage", "klingon");
    const other = await freshStore();
    await other.getState().loadConfig();
    expect(other.getState().uiLanguage).toBe("en");
  });
});

describe("stats scope and period are remembered", () => {
  it("a config saved before them shows all workspaces for the month", async () => {
    for (const make of [V310, V330]) {
      load(make());
      const store = await freshStore();
      await store.getState().loadConfig();
      expect(store.getState().statsScope).toBe("all");
      expect(store.getState().statsPeriod).toBe("month");
    }
  });

  it("restores a saved choice and persists a change; junk is read as the default", async () => {
    saved.set("statsScope", "ws-42");
    saved.set("statsPeriod", "year");
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().statsScope).toBe("ws-42");
    expect(store.getState().statsPeriod).toBe("year");

    store.getState().setStatsScope("all");
    store.getState().setStatsPeriod("quarter");
    await vi.waitFor(() => {
      expect(saved.get("statsScope")).toBe("all");
      expect(saved.get("statsPeriod")).toBe("quarter");
    });

    saved.set("statsScope", "");
    saved.set("statsPeriod", "decade");
    const other = await freshStore();
    await other.getState().loadConfig();
    expect(other.getState().statsScope).toBe("all");
    expect(other.getState().statsPeriod).toBe("month");
  });
});
