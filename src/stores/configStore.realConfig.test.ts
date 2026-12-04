// Evidence tool, not a regular test: loads a COPY of a real saved config through the real `loadConfig` and writes what
// the 3.4.0 migrations did to a JSON file. Skipped unless NEXQ_REAL_CONFIG is set:
//   NEXQ_REAL_CONFIG=<copy of config.json> [NEXQ_REAL_VOCAB=<json list of the global vocabulary>]
//   [NEXQ_REAL_EXTRA_KEYTERMS=a,b] NEXQ_REAL_OUT=<result.json> npx vitest run src/stores/configStore.realConfig.test.ts
// Never point it at the live app data folder: the config is read into memory and never written back. The result holds
// key names, counts and booleans only, no values from the config.
import { describe, expect, it, vi } from "vitest";
import { planKeytermMove } from "../lib/vocabularyMove";

const saved = vi.hoisted(() => new Map<string, unknown>());
const invoke = vi.hoisted(() => vi.fn(async (_cmd: string, _args?: unknown): Promise<unknown> => null));

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async (key: string) => saved.get(key),
    set: async (key: string, value: unknown) => void saved.set(key, value),
    onKeyChange: async () => () => {},
  }),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string, args?: unknown) => invoke(cmd, args) }));
vi.mock("../i18n/setLanguage", () => ({ setLanguage: () => {}, currentLanguage: () => "en" }));

// The node types are not part of the app's build: the environment and the files are reached without them.
const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const CONFIG = env.NEXQ_REAL_CONFIG;

describe.skipIf(!CONFIG)("a copy of a real saved config through loadConfig", () => {
  it("records what the 3.4.0 migrations did", async () => {
    // @ts-expect-error the node types are not part of the app's build
    const { readFileSync, writeFileSync } = (await import("node:fs")) as { readFileSync: (p: string, enc: string) => string; writeFileSync: (p: string, data: string) => void };
    const original = JSON.parse(readFileSync(CONFIG!, "utf-8")) as Record<string, unknown>;
    for (const [k, v] of Object.entries(original)) saved.set(k, structuredClone(v));
    const extra = (env.NEXQ_REAL_EXTRA_KEYTERMS ?? "").split(",").map((t: string) => t.trim()).filter(Boolean);
    if (extra.length > 0) {
      const dg = { ...(saved.get("deepgramConfig") as Record<string, unknown>) };
      dg.keyterms = [...((dg.keyterms as string[] | undefined) ?? []), ...extra];
      saved.set("deepgramConfig", dg);
    }
    const keytermsBefore = ((saved.get("deepgramConfig") as { keyterms?: string[] } | undefined)?.keyterms ?? []).length;
    let vocabulary: string[] = env.NEXQ_REAL_VOCAB ? (JSON.parse(readFileSync(env.NEXQ_REAL_VOCAB, "utf-8")) as string[]) : [];
    const vocabularyBefore = vocabulary.length;
    const sent: Array<Record<string, unknown>> = [];
    invoke.mockImplementation(async (cmd: string, args?: unknown) => {
      if (cmd === "move_keyterms_to_vocabulary") {
        const plan = planKeytermMove((args as { keyterms: string[] }).keyterms, vocabulary);
        vocabulary = plan.terms;
        return plan;
      }
      if (cmd === "update_deepgram_config") sent.push(JSON.parse((args as { configJson: string }).configJson));
      return null;
    });

    vi.resetModules();
    const { useConfigStore } = await import("./configStore");
    await useConfigStore.getState().loadConfig();
    await vi.waitFor(() => expect(useConfigStore.getState().vocabularyMerged).toBe(true));
    const s = useConfigStore.getState();
    const keysBefore = Object.keys(original).sort();
    const keysAfter = [...saved.keys()].sort();
    const result = {
      saved_keys_before: keysBefore.length,
      saved_keys_added: keysAfter.filter((k) => !keysBefore.includes(k)),
      saved_keys_removed: keysBefore.filter((k) => !keysAfter.includes(k)),
      speakers: s.speakers,
      deepgram_diarize_after: s.deepgramConfig.diarize,
      deepgram_diarize_before: (original.deepgramConfig as { diarize?: boolean } | undefined)?.diarize ?? null,
      deepgram_config_complete: Object.keys(s.deepgramConfig).length,
      deepgram_keyterms_before: keytermsBefore,
      deepgram_keyterms_after: s.deepgramConfig.keyterms.length,
      keyterms_moved: s.vocabularyMoved,
      overflow: s.vocabularyOverflow.length,
      vocabulary_before: vocabularyBefore,
      vocabulary_after: vocabulary.length,
      vocabulary_merged: s.vocabularyMerged,
      stt_provider: s.sttProvider,
      you_stt: s.meetingAudioConfig?.you.stt_provider,
      them_stt: s.meetingAudioConfig?.them.stt_provider,
      meeting_audio_config_unchanged: JSON.stringify(s.meetingAudioConfig) === JSON.stringify(original.meetingAudioConfig),
      ui_language: s.uiLanguage,
      pushed_deepgram_configs: sent.length,
      pushed_first_keyterms: (sent[0]?.keyterms as string[] | undefined)?.length ?? null,
      pushed_last_keyterms: (sent[sent.length - 1]?.keyterms as string[] | undefined)?.length ?? null,
    };
    writeFileSync(env.NEXQ_REAL_OUT ?? "real-config-result.json", JSON.stringify(result, null, 2));
    expect(s.vocabularyMerged).toBe(true);
  });
});
