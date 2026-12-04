import { describe, expect, it } from "vitest";
import {
  DEFAULT_MODEL_IDLE_MINUTES,
  DEFAULT_PICKER_PREFS,
  arrangeModels,
  describeSpeed,
  filterModels,
  headlineWer,
  isDefaultPrefs,
  keepsUpLive,
  languageCodes,
  liveDisabledReason,
  normalizeIdleMinutes,
  normalizePickerPrefs,
  MODEL_IDLE_MINUTES,
  SORT_KEYS,
  idleLabel,
  sortLabel,
  sortModels,
} from "./modelPicker";
import type { LocalSTTModelInfo, ModelPickerPrefs } from "./types";

function model(over: Partial<LocalSTTModelInfo> & { id: string }, info?: Partial<NonNullable<LocalSTTModelInfo["info"]>>): LocalSTTModelInfo {
  return {
    engine: "ort_streaming",
    name: over.id,
    size_bytes: 100_000_000,
    accuracy_rating: 3,
    speed_rating: 3,
    is_streaming: true,
    is_downloaded: false,
    info: {
      license: "MIT",
      license_url: "https://example.com",
      ram_mb: 500,
      live: true,
      languages: [],
      ...info,
    },
    ...over,
  };
}

const tiny = model({ id: "Whisper Tiny", size_bytes: 75, accuracy_rating: 2, speed_rating: 5, is_downloaded: true }, { languages: ["en", "es", "ja"], ram_mb: 273, benchmarks: [{ metric: "WER", dataset: "LibriSpeech test-clean", percent: 7.6, note: "", source: "paper", source_url: "https://x" }] });
const large = model({ id: "Whisper Large", size_bytes: 1600, accuracy_rating: 5, speed_rating: 2 }, { languages: ["en", "es", "ja"], ram_mb: 2100, benchmarks: [{ metric: "WER", dataset: "LibriSpeech test-clean", percent: 2.1, note: "", source: "board", source_url: "https://x" }] });
const english = model({ id: "Zipformer English", size_bytes: 300, accuracy_rating: 3, speed_rating: 5, is_downloaded: true }, { ram_mb: 350 });
const filesOnly = model({ id: "Parakeet Files", size_bytes: 500, accuracy_rating: 5, speed_rating: 3, is_streaming: false }, { live: false, languages: ["en", "de"], ram_mb: 750 });
const mine = model({ id: "My Model", size_bytes: 40, accuracy_rating: 0, speed_rating: 0, custom: true, is_downloaded: true }, { languages: [], languages_known: false, ram_mb: 60, benchmarks: [] });
const all = [tiny, large, english, filesOnly, mine];
const ids = (list: LocalSTTModelInfo[]) => list.map((m) => m.id);

describe("sorting", () => {
  it("Recommended puts live models first and the accurate, fast ones ahead; models without ratings come last", () => {
    expect(ids(sortModels(all, "recommended"))).toEqual(["Whisper Large", "Zipformer English", "Whisper Tiny", "My Model", "Parakeet Files"]);
  });

  it("Accuracy goes by rating, then the published error rate, with unpublished numbers after published ones", () => {
    const sorted = ids(sortModels(all, "accuracy"));
    expect(sorted.slice(0, 2)).toEqual(["Whisper Large", "Parakeet Files"]);
    expect(sorted.indexOf("Whisper Tiny")).toBeLessThan(sorted.indexOf("My Model"));
    const sameRating = [model({ id: "b" }, { benchmarks: [{ metric: "WER", dataset: "x clean", percent: 4, note: "", source: "s", source_url: "https://x" }] }), model({ id: "a" }, { benchmarks: [{ metric: "WER", dataset: "x clean", percent: 2, note: "", source: "s", source_url: "https://x" }] }), model({ id: "c" })];
    expect(ids(sortModels(sameRating, "accuracy"))).toEqual(["a", "b", "c"]);
  });

  it("Speed goes by rating, then the lighter model; Size smallest first; Name alphabetical", () => {
    expect(ids(sortModels(all, "speed"))).toEqual(["Whisper Tiny", "Zipformer English", "Parakeet Files", "Whisper Large", "My Model"]);
    expect(ids(sortModels(all, "size"))).toEqual(["My Model", "Whisper Tiny", "Zipformer English", "Parakeet Files", "Whisper Large"]);
    expect(ids(sortModels(all, "name"))).toEqual(["My Model", "Parakeet Files", "Whisper Large", "Whisper Tiny", "Zipformer English"]);
  });

  it("does not change the list it was given and keeps the incoming order for ties", () => {
    const input = [model({ id: "b" }), model({ id: "a" }), model({ id: "c" })];
    const copy = [...input];
    expect(ids(sortModels(input, "recommended"))).toEqual(["b", "a", "c"]);
    expect(ids(sortModels(input, "size"))).toEqual(["b", "a", "c"]);
    expect(input).toEqual(copy);
  });

  it("the headline error rate prefers a clean test set", () => {
    const m = model({ id: "x" }, { benchmarks: [{ metric: "WER", dataset: "LibriSpeech test-other", percent: 9, note: "", source: "s", source_url: "https://x" }, { metric: "WER", dataset: "LibriSpeech test-clean", percent: 3, note: "", source: "s", source_url: "https://x" }] });
    expect(headlineWer(m)).toBe(3);
    expect(headlineWer(mine)).toBeNull();
  });
});

describe("filtering", () => {
  const prefs = (over: Partial<ModelPickerPrefs>): ModelPickerPrefs => ({ ...DEFAULT_PICKER_PREFS, ...over });

  it("the defaults show everything", () => {
    expect(filterModels(all, DEFAULT_PICKER_PREFS)).toHaveLength(5);
    expect(isDefaultPrefs(DEFAULT_PICKER_PREFS)).toBe(true);
  });

  it("Live and Files only", () => {
    expect(ids(filterModels(all, prefs({ availability: "live" })))).toEqual(["Whisper Tiny", "Whisper Large", "Zipformer English", "My Model"]);
    expect(ids(filterModels(all, prefs({ availability: "files" })))).toEqual(["Parakeet Files"]);
  });

  it("Downloaded only", () => {
    expect(ids(filterModels(all, prefs({ downloadedOnly: true })))).toEqual(["Whisper Tiny", "Zipformer English", "My Model"]);
  });

  it("language: Multilingual, a code, and unknown languages never match a specific language", () => {
    expect(ids(filterModels(all, prefs({ language: "multilingual" })))).toEqual(["Whisper Tiny", "Whisper Large", "Parakeet Files"]);
    expect(ids(filterModels(all, prefs({ language: "ja" })))).toEqual(["Whisper Tiny", "Whisper Large"]);
    expect(ids(filterModels(all, prefs({ language: "en" })))).toEqual(["Whisper Tiny", "Whisper Large", "Zipformer English", "Parakeet Files"]);
    expect(filterModels(all, prefs({ language: "en" })).some((m) => m.id === "My Model")).toBe(false);
    expect(ids(filterModels(all, prefs({ language: "any" })))).toContain("My Model");
  });

  it("filters combine, then sort applies to what is left", () => {
    const shown = arrangeModels(all, prefs({ availability: "live", downloadedOnly: true, sort: "name" }));
    expect(ids(shown)).toEqual(["My Model", "Whisper Tiny", "Zipformer English"]);
    expect(arrangeModels(all, prefs({ language: "xx" }))).toEqual([]);
  });

  it("lists the languages the shown models cover", () => {
    expect(languageCodes(all).sort()).toEqual(["de", "en", "es", "ja"]);
  });

  it("a model without details counts as live and English-unknown", () => {
    const bare: LocalSTTModelInfo = { id: "old", engine: "x", name: "old", size_bytes: 1, accuracy_rating: 1, speed_rating: 1, is_streaming: true, is_downloaded: true };
    expect(filterModels([bare], prefs({ availability: "live" }))).toHaveLength(1);
    expect(filterModels([bare], prefs({ language: "en" }))).toHaveLength(0);
    expect(liveDisabledReason(bare)).toBeNull();
  });
});

describe("live pickers", () => {
  it("disable a Files-only model with the reason, and nothing else", () => {
    expect(liveDisabledReason(filesOnly)).toMatch(/Files only/);
    expect(liveDisabledReason(filesOnly)).toMatch(/finished recording/);
    for (const m of [tiny, large, english, mine]) expect(liveDisabledReason(m)).toBeNull();
  });
});

describe("saved picker preferences", () => {
  it("a config saved before the setting existed gives the defaults", () => {
    expect(normalizePickerPrefs(undefined)).toEqual(DEFAULT_PICKER_PREFS);
    expect(normalizePickerPrefs(null)).toEqual(DEFAULT_PICKER_PREFS);
    expect(normalizePickerPrefs({})).toEqual(DEFAULT_PICKER_PREFS);
    expect(normalizePickerPrefs("junk")).toEqual(DEFAULT_PICKER_PREFS);
  });

  it("keeps a valid choice and repairs invalid fields one by one", () => {
    expect(normalizePickerPrefs({ sort: "size", language: "es", availability: "live", downloadedOnly: true })).toEqual({ sort: "size", language: "es", availability: "live", downloadedOnly: true });
    expect(normalizePickerPrefs({ sort: "bogus", language: "Spanish!", availability: 3, downloadedOnly: "yes" })).toEqual(DEFAULT_PICKER_PREFS);
    expect(normalizePickerPrefs({ sort: "speed" })).toEqual({ ...DEFAULT_PICKER_PREFS, sort: "speed" });
    expect(normalizePickerPrefs({ language: "multilingual" }).language).toBe("multilingual");
  });
});

describe("idle unload setting", () => {
  it("an old config (no key) or a bad value means 10 minutes; the four choices are kept", () => {
    expect(DEFAULT_MODEL_IDLE_MINUTES).toBe(10);
    expect(normalizeIdleMinutes(undefined)).toBe(10);
    expect(normalizeIdleMinutes("30")).toBe(10);
    expect(normalizeIdleMinutes(7)).toBe(10);
    for (const minutes of [0, 5, 10, 30]) expect(normalizeIdleMinutes(minutes)).toBe(minutes);
  });
});

describe("speed check in words", () => {
  const base = { audio_secs: 23.6, decode_secs: 3.5 };
  it("maps each verdict to its headline and shows the measured RTF", () => {
    expect(describeSpeed({ ...base, rtf: 0.15, verdict: "keeps_up_live" })).toEqual({ headline: "Keeps up live", detail: "RTF 0.15 (3.5 s for 23.6 s of audio)", tone: "good" });
    const slow = describeSpeed({ audio_secs: 23.6, decode_secs: 31.2, rtf: 1.32, verdict: "too_slow_for_live" });
    expect(slow.headline).toBe("Too slow for live here");
    expect(slow.detail).toContain("RTF 1.32");
    expect(slow.tone).toBe("bad");
  });

  it("Files-only models say how much faster (or slower) than real time they read a recording", () => {
    expect(describeSpeed({ ...base, rtf: 0.25, verdict: "files_only" }).detail).toBe("Reads a recording 4.0× faster than real time (RTF 0.25)");
    expect(describeSpeed({ ...base, rtf: 2, verdict: "files_only" }).detail).toBe("Reads a recording 2.0× slower than real time (RTF 2.00)");
    expect(describeSpeed({ ...base, rtf: 0.25, verdict: "files_only" }).headline).toBe("Files only");
  });
});

describe("whisper.cpp models that cannot keep up live", () => {
  const whisper = (id: string) => model({ id, engine: "whisper_cpp", name: id });

  it("tiny keeps up; base and up are Files only on most PCs, but stay selectable in a live picker", () => {
    expect(keepsUpLive(whisper("tiny"))).toBe(true);
    for (const id of ["base", "small", "medium", "large-v3-turbo", "distil-large-v3"]) {
      expect(keepsUpLive(whisper(id)), id).toBe(false);
      expect(liveDisabledReason(whisper(id)), id).toBeNull();
    }
    expect(keepsUpLive(filesOnly)).toBe(false);
    expect(liveDisabledReason(filesOnly)).toMatch(/Files only/);
  });

  it("the Live and Files only filters and the Recommended order follow it", () => {
    const list = [whisper("small"), whisper("tiny"), english];
    const prefs = (availability: ModelPickerPrefs["availability"]) => ({ ...DEFAULT_PICKER_PREFS, availability });
    expect(ids(filterModels(list, prefs("live")))).toEqual(["tiny", "Zipformer English"]);
    expect(ids(filterModels(list, prefs("files")))).toEqual(["small"]);
    const order = ids(sortModels(list, "recommended"));
    expect(order[order.length - 1]).toBe("small");
  });
});

describe("labels come from the catalog", () => {
  it("names each sort and idle choice, and follows the language", async () => {
    const { setLanguage } = await import("../i18n");
    expect(SORT_KEYS.map(sortLabel)).toEqual(["Recommended", "Accuracy", "Speed", "Size", "Name"]);
    expect(MODEL_IDLE_MINUTES.map(idleLabel)).toEqual(["5 minutes", "10 minutes", "30 minutes", "Never"]);
    await setLanguage("en-XA");
    try {
      expect(sortLabel("size")).not.toBe("Size");
      expect(describeSpeed({ audio_secs: 10, decode_secs: 1, rtf: 0.1, verdict: "keeps_up_live" }).headline).not.toBe("Keeps up live");
    } finally {
      await setLanguage("en");
    }
    expect(sortLabel("size")).toBe("Size");
  });
});
