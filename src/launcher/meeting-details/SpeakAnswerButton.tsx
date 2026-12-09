import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { useT } from "../../i18n";
import { stripThinkTags } from "../../lib/utils";
import { useMeetingStore } from "../../stores/meetingStore";
import { showToast } from "../../stores/toastStore";
import { detectLanguage } from "../../talking-points/prompter/language";
import { IconButton, Tooltip } from "../../ui";

const RUSSIAN_WORDS = new Set(["это", "что", "как", "для", "чтобы", "когда", "можно", "если", "нужно", "который", "ответ"]);

function answerLanguage(text: string): string | null {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (words.filter((word) => RUSSIAN_WORDS.has(word)).length >= 2) return "ru";
  return detectLanguage(text);
}

function spokenText(content: string): string {
  return stripThinkTags(content)
    .replace(/^[ \t]*(?:```|~~~)[^\n]*\n[\s\S]*?^[ \t]*(?:```|~~~)[ \t]*$/gm, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#*_`>~]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 12_000);
}

export function SpeakAnswerButton({ content }: { content: string }) {
  const t = useT("meeting");
  const blocked = useMeetingStore((s) => !!s.activeMeeting || s.meetingStarting);
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    setSpeaking(false);
    return () => {
      if (!current.current) return;
      current.current = null;
      window.speechSynthesis?.cancel();
    };
  }, [blocked, content]);

  function toggle() {
    const speech = window.speechSynthesis;
    if (current.current) {
      current.current = null;
      speech.cancel();
      setSpeaking(false);
      return;
    }
    const meeting = useMeetingStore.getState();
    if (meeting.activeMeeting || meeting.meetingStarting) return;

    const text = spokenText(content);
    if (!text) return;
    const lang = answerLanguage(text);
    const voice = lang && speech?.getVoices().find((item) =>
      item.localService && item.lang.split("-")[0].toLowerCase() === lang,
    );
    if (!voice || typeof SpeechSynthesisUtterance === "undefined") {
      showToast(t("aiLog.speechUnavailable"), "error");
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    const finish = () => {
      if (current.current !== utterance) return;
      current.current = null;
      setSpeaking(false);
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    current.current = utterance;
    setSpeaking(true);
    speech.speak(utterance);
  }

  const label = speaking ? t("aiLog.stopSpeaking") : t("aiLog.speakAnswer");
  const Icon = speaking ? VolumeX : Volume2;
  return (
    <Tooltip content={blocked ? t("aiLog.readAfterMeeting") : label}>
      <IconButton aria-label={label} aria-disabled={blocked} aria-pressed={speaking} onClick={toggle}>
        <Icon className="h-4 w-4" aria-hidden="true" />
      </IconButton>
    </Tooltip>
  );
}
