import { useEffect } from "react";
import { useAudioPlayerStore } from "@/stores/audioPlayerStore";

const INTERACTIVE = 'input, textarea, select, button, a[href], [role="button"], [role="separator"], [role="tab"], [role="radio"], [contenteditable="true"]';

export function useAudioKeyboardShortcuts() {
  const audioElement = useAudioPlayerStore((s) => s.audioElement);

  useEffect(() => {
    if (!audioElement) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // The meeting list and its divider use Space and arrows while the reader is open.
      if (e.defaultPrevented || document.activeElement?.closest(INTERACTIVE)) return;

      const store = useAudioPlayerStore.getState();

      switch (e.key) {
        case " ":
          e.preventDefault(); // prevent scrolling
          store.toggle();
          break;
        case "ArrowLeft":
          e.preventDefault();
          store.seekToTime(store.currentTimeMs - (e.shiftKey ? 15000 : 5000));
          break;
        case "ArrowRight":
          e.preventDefault();
          store.seekToTime(store.currentTimeMs + (e.shiftKey ? 15000 : 5000));
          break;
        case "[":
          e.preventDefault();
          store.cycleSpeed("down");
          break;
        case "]":
          e.preventDefault();
          store.cycleSpeed("up");
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [audioElement]);
}
