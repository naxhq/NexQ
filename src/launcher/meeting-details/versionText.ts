import i18n, { formatDate, formatNumber } from "../../i18n";
import { backendTextNow } from "../../lib/backendMessage";
import type { RetranscribeInfo, TranscriptVersion } from "../../lib/types";

/** Why "Transcribe again" is off, in the UI language (null when it is on). */
export function retranscribeReason(info: RetranscribeInfo | null): string | null {
  if (!info || info.available || !info.reason) return null;
  return backendTextNow({ code: info.reason_code ?? "", params: info.reason_params ?? {}, message: info.reason });
}

const PROVIDER_NAMES: Record<string, string> = {
  deepgram: "Deepgram",
  groq_whisper: "Groq Whisper",
  whisper_api: "OpenAI Whisper",
  whisper_cpp: "whisper.cpp",
  parakeet_tdt: "Parakeet",
  ort_streaming: "NexQ engine",
  sherpa_onnx: "sherpa-onnx",
  gigaam: "GigaAM",
};

/** "Deepgram nova-3", "whisper.cpp large-v3". */
export function providerName(id: string | null, model: string | null): string {
  if (!id) return "";
  const base = PROVIDER_NAMES[id] ?? id;
  return model ? `${base} ${model}` : base;
}

/** The day and time in the UI language ("14 Nov, 10:02" in British English). */
export function shortWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return formatDate(d, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** What a version is called in a list or a picker: its label and when it was made. */
export function versionName(version: TranscriptVersion | undefined): string {
  if (!version) return i18n.t("meetingTranscript:versions.noneSelected");
  const when = shortWhen(version.created_at);
  return when ? i18n.t("meetingTranscript:versions.nameWhen", { label: version.label, when }) : version.label;
}

/** Where a version came from, in a few words. */
export function versionOrigin(version: TranscriptVersion): string {
  switch (version.source) {
    case "live":
      return i18n.t("meetingTranscript:versions.originLive");
    case "import":
      return i18n.t("meetingTranscript:versions.originImport");
    default: {
      // Made by "Find speakers": the words are the earlier transcript's, only the speakers are new.
      if (version.provider === "speaker_model") return i18n.t("meetingTranscript:versions.originSpeakers");
      const who = providerName(version.provider, version.model);
      return who
        ? i18n.t("meetingTranscript:versions.originAgainWith", { who })
        : i18n.t("meetingTranscript:versions.originAgain");
    }
  }
}

/** "312 lines · 4,810 words". */
export function versionSize(version: TranscriptVersion): string {
  const lines = version.line_count;
  const words = version.word_count;
  return i18n.t("meetingTranscript:versions.size", {
    lines: i18n.t("meetingTranscript:versions.lines", { count: lines, n: formatNumber(lines) }),
    words: i18n.t("meetingTranscript:versions.words", { count: words, n: formatNumber(words) }),
  });
}
