import { describe, expect, it } from "vitest";
import type { ImportProviderOption, JobView, MediaInfo } from "../../lib/types";
import {
  chooseProvider,
  dropOverlayFor,
  formatDuration,
  formatSize,
  fromLocalInput,
  hasErrors,
  isMediaPath,
  jobStatusText,
  MAX_TITLE,
  optionKey,
  providerDetail,
  providerReason,
  routeDrop,
  toLocalInput,
  validateImport,
  type ImportForm,
} from "./importForm";

function option(over: Partial<ImportProviderOption> = {}): ImportProviderOption {
  return {
    id: "groq_whisper",
    model: "whisper-large-v3-turbo",
    label: "Groq (whisper-large-v3-turbo)",
    detail: "Your audio is sent to Groq.",
    local: false,
    uploads: true,
    diarizes: false,
    available: true,
    unavailable_reason: null,
    is_default: false,
    ...over,
  };
}

const info: MediaInfo = {
  path: "C:/audio/call.m4a",
  file_name: "call.m4a",
  size_bytes: 4_200_000,
  duration_ms: 1_800_000,
  format: "M4A",
  codec: "AAC",
  sample_rate: 44100,
  channels: 2,
  has_video: false,
  recorded_at: "2026-02-10T09:30:00.000Z",
  recorded_at_source: "metadata",
};

function form(over: Partial<ImportForm> = {}): ImportForm {
  return { info, when: "2026-02-10T09:30", title: "", workspaceId: "general", language: "en-US", provider: option(), ...over };
}

function job(over: Partial<JobView> = {}): JobView {
  return {
    id: "j1",
    kind: "import",
    meeting_id: null,
    status: "running",
    progress: 0.42,
    provider: "deepgram",
    error: null,
    created_at: "2026-02-10T10:00:00Z",
    updated_at: "2026-02-10T10:00:00Z",
    phase: "Transcribing",
    waiting: null,
    title: "Budget call",
    local: false,
    workspace_id: "general",
    ...over,
  };
}

describe("which files are media", () => {
  it("recognizes audio and video by extension, in any case and any folder style", () => {
    for (const p of ["C:\\Users\\me\\Voice 12.M4A", "/home/me/call.mp3", "meeting.WEBM", "screen.mkv", "x.opus", "phone.3gp"]) expect(isMediaPath(p), p).toBe(true);
    for (const p of ["notes.pdf", "plan.docx", "readme.md", "log.txt", "photo.png", "noextension", ".mp3"]) expect(isMediaPath(p), p).toBe(false);
    // A backslash path: the name is what follows the last backslash, so a hidden ".mp3" has no extension.
    for (const p of ["D:\\rec.d\\call.mp3", "C:\\Users\\me\\Voice.WAV"]) expect(isMediaPath(p), p).toBe(true);
    for (const p of ["C:\\Users\\me\\.mp3", "C:\\rec.mp3\\notes"]) expect(isMediaPath(p), p).toBe(false);
  });
});

describe("where a drop goes", () => {
  it("sends audio and video to the recording dialog and documents to the library", () => {
    const routed = routeDrop(["C:\\a\\call.mp3", "C:\\a\\notes.pdf", "C:\\a\\plan.DOCX", "C:\\a\\pic.png", "C:\\a\\clip.mp4"]);
    expect(routed.media).toEqual(["C:\\a\\call.mp3", "C:\\a\\clip.mp4"]);
    expect(routed.documents).toEqual(["C:\\a\\notes.pdf", "C:\\a\\plan.DOCX"]);
    expect(routed.other).toEqual(["C:\\a\\pic.png"]);
  });

  it("loses nothing: every path lands in exactly one place", () => {
    const paths = ["a.mp3", "b.pdf", "c.xyz", "d.mkv", "e.md"];
    const r = routeDrop(paths);
    expect([...r.media, ...r.documents, ...r.other].sort()).toEqual([...paths].sort());
  });

  it("shows the meeting overlay for anything with media in it and the documents overlay otherwise", () => {
    expect(dropOverlayFor(["a.mp3"])).toBe("meeting");
    expect(dropOverlayFor(["a.pdf", "b.m4a"])).toBe("meeting");
    expect(dropOverlayFor(["a.pdf", "b.docx"])).toBe("documents");
    expect(dropOverlayFor(["pic.png"])).toBe("documents");
    expect(dropOverlayFor([])).toBeNull();
  });
});

describe("the form's rules", () => {
  it("a complete form has no errors", () => {
    expect(validateImport(form(), new Date("2026-03-01T00:00:00Z"))).toEqual({});
  });

  it("each missing piece is named", () => {
    const now = new Date("2026-03-01T00:00:00Z");
    expect(validateImport(form({ info: null }), now).file).toMatch(/Choose a recording/);
    expect(validateImport(form({ when: "" }), now).when).toMatch(/date and time/);
    expect(validateImport(form({ when: "tomorrow" }), now).when).toMatch(/date and time/);
    expect(validateImport(form({ workspaceId: "" }), now).workspace).toMatch(/workspace/);
    expect(validateImport(form({ language: "" }), now).language).toMatch(/language/);
    expect(validateImport(form({ provider: null }), now).provider).toMatch(/how to transcribe/);
  });

  it("a date in the future is refused, today is not", () => {
    const now = new Date("2026-03-01T12:00:00");
    expect(validateImport(form({ when: "2026-03-05T09:00" }), now).when).toBe("The date is in the future.");
    expect(validateImport(form({ when: "2026-03-01T11:00" }), now).when).toBeUndefined();
  });

  it("a title is optional but not endless", () => {
    const now = new Date("2026-03-01T00:00:00Z");
    expect(validateImport(form({ title: "" }), now).title).toBeUndefined();
    expect(validateImport(form({ title: "x".repeat(MAX_TITLE) }), now).title).toBeUndefined();
    expect(validateImport(form({ title: "x".repeat(MAX_TITLE + 1) }), now).title).toMatch(/longer than/);
  });

  it("a provider that is not available says why", () => {
    const blocked = option({ available: false, unavailable_reason: "Add a Groq key in Settings" });
    const errors = validateImport(form({ provider: blocked }), new Date("2026-03-01T00:00:00Z"));
    expect(errors.provider).toBe("Add a Groq key in Settings");
    expect(hasErrors(errors)).toBe(true);
    expect(hasErrors({})).toBe(false);
  });
});

describe("the dates in the form", () => {
  it("round-trips an instant through the local field", () => {
    const iso = "2026-02-10T09:30:00.000Z";
    const field = toLocalInput(iso);
    expect(field).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(fromLocalInput(field)).toBe(iso);
  });

  it("gives nothing for what is not a date", () => {
    expect(toLocalInput("nonsense")).toBe("");
    expect(fromLocalInput("")).toBeNull();
    expect(fromLocalInput("2026-13-45T99:99")).toBeNull();
  });
});

describe("which provider is picked first", () => {
  const dg = option({ id: "deepgram", model: "nova-3", label: "Deepgram (nova-3)" });
  const groq = option({ is_default: true });
  const local = option({ id: "whisper_cpp", model: "small", label: "Whisper Small", local: true, uploads: false });
  const blocked = option({ id: "whisper_api", model: "whisper-1", available: false, unavailable_reason: "Add an OpenAI key in Settings" });

  it("the last one used when it can still be used", () => {
    expect(chooseProvider([dg, groq, local], { id: "whisper_cpp", model: "small" })).toBe(local);
    expect(chooseProvider([dg, groq, local], { id: "deepgram", model: "nova-3" })).toBe(dg);
  });

  it("else the one the app suggests", () => {
    expect(chooseProvider([dg, groq, local], null)).toBe(groq);
    expect(chooseProvider([dg, groq, local], { id: "whisper_cpp", model: "medium" })).toBe(groq);
  });

  it("a remembered provider that is no longer available is passed over", () => {
    const gone = option({ id: "deepgram", model: "nova-3", available: false, unavailable_reason: "Add a Deepgram key in Settings" });
    expect(chooseProvider([gone, groq], { id: "deepgram", model: "nova-3" })).toBe(groq);
  });

  it("else the first one that works, else none", () => {
    expect(chooseProvider([blocked, dg], null)).toBe(dg);
    expect(chooseProvider([blocked], null)).toBeNull();
    expect(chooseProvider([], null)).toBeNull();
    expect(optionKey(dg)).toBe("deepgram|nova-3");
    expect(optionKey(option({ model: null }))).toBe("groq_whisper|");
  });
});

describe("the words of a job row", () => {
  it("says what is happening and how far", () => {
    expect(jobStatusText(job())).toBe("Transcribing… 42%");
    expect(jobStatusText(job({ phase: "Transcribing", phase_code: "job.phaseTranscribing", progress: 0.5 }))).toBe("Transcribing… 50%");
    expect(jobStatusText(job({ phase: "Reading the file", progress: 0.04 }))).toBe("Reading the file… 4%");
    expect(jobStatusText(job({ phase: null, progress: 0 }))).toBe("Working… 0%");
    expect(jobStatusText(job({ progress: 7 }))).toBe("Transcribing… 100%");
  });

  it("says why a job waits, failed or was interrupted", () => {
    expect(jobStatusText(job({ status: "queued", waiting: "Waiting for your meeting to end" }))).toBe("Waiting for your meeting to end");
    expect(jobStatusText(job({ status: "queued", waiting: null }))).toBe("Waiting to start");
    expect(jobStatusText(job({ status: "failed", error: "Deepgram did not accept the API key." }))).toBe("Deepgram did not accept the API key.");
    expect(jobStatusText(job({ status: "interrupted" }))).toBe("Interrupted");
  });

  it("shows the coded phase, wait and failure from the catalog, with the values of the failure", () => {
    expect(jobStatusText(job({ phase: "Reading the file", phase_code: "job.phaseReadingFile", progress: 0.1 }))).toBe("Reading the file… 10%");
    expect(jobStatusText(job({ status: "queued", waiting: "Waiting", waiting_code: "job.waitingForMeeting" }))).toBe("Waiting for your meeting to end");
    const failed = job({ status: "failed", error: "English text", error_code: "import.serviceKeyRejected", error_params: { service: "Groq" } });
    expect(jobStatusText(failed)).toBe("Groq did not accept the API key. Check it in Settings, STT Providers.");
  });
});

describe("the texts of a provider", () => {
  it("come from the catalog when the backend sends their codes, and as sent when it does not", () => {
    expect(providerDetail(option({ detail: "Sent to Deepgram.", detail_code: "import.detailLocalMb", detail_params: { size: 150 } }))).toBe("Stays on this PC. 150 MB on disk.");
    expect(providerDetail(option({ detail: "Plain text" }))).toBe("Plain text");
    expect(providerReason(option({ unavailable_reason: null }))).toBeNull();
  });

  it("name the language from its code, in the language of the window", () => {
    const reason = providerReason(option({ unavailable_reason: "Doesn't cover Japanese: this model is English only.", unavailable_code: "import.languageEnglishOnly", unavailable_params: { language: "Japanese", languageCode: "ja" } }));
    expect(reason).toBe("Doesn't cover Japanese: this model is English only.");
    const one = providerReason(option({ unavailable_reason: "x", unavailable_code: "import.languageOne", unavailable_params: { language: "Japanese", languageCode: "ja", covers: "Spanish", coversCode: "es" } }));
    expect(one).toBe("Doesn't cover Japanese: this model covers Spanish only.");
  });
});

describe("what people read", () => {
  it("lengths and sizes", () => {
    expect(formatDuration(45_000)).toBe("45 s");
    expect(formatDuration(725_000)).toBe("12 min 05 s");
    expect(formatDuration(3_720_000)).toBe("1 h 02 min");
    expect(formatDuration(null)).toBe("Length unknown");
    expect(formatSize(42_000)).toBe("42 KB");
    expect(formatSize(4_200_000)).toBe("4 MB");
    expect(formatSize(2_500_000_000)).toBe("2.5 GB");
  });
});
