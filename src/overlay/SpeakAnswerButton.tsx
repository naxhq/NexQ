import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { useT } from "../i18n";
import { showToast } from "../stores/toastStore";
import { Tooltip } from "../ui";

export function SpeakAnswerButton({ content }: { content: string }) {
  const t = useT("overlay");
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    setSpeaking(false);
    return () => {
      if (!current.current) return;
      current.current = null;
      window.speechSynthesis?.cancel();
    };
  }, [content]);

  function toggle() {
    const speech = window.speechSynthesis;
    if (current.current) {
      current.current = null;
      speech.cancel();
      setSpeaking(false);
      return;
    }

    const text = content
      .replace(/^[ \t]*```[^\n]*\n[\s\S]*?^[ \t]*```[^\n]*$/gm, "")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[#*_`>~]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 12_000);
    if (!text) return;
    const language = /\p{Script=Cyrillic}/u.test(text) ? "ru" : "en";
    const voice = speech?.getVoices().find((item) =>
      item.localService && item.lang.split("-")[0].toLowerCase() === language,
    );
    if (!voice || typeof SpeechSynthesisUtterance === "undefined") {
      showToast(t("aiResponse.speechUnavailable"), "error");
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

  const label = speaking ? t("aiResponse.stopSpeaking") : t("aiResponse.speakAnswer");
  const Icon = speaking ? VolumeX : Volume2;
  return (
    <Tooltip content={label}>
      <button
        type="button"
        onClick={toggle}
        className="rounded-lg p-1.5 text-muted-foreground/60 transition-colors hover:bg-accent hover:text-muted-foreground"
        aria-label={label}
        aria-pressed={speaking}
      >
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </Tooltip>
  );
}
