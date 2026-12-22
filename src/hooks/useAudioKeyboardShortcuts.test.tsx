import { fireEvent, render, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useAudioPlayerStore } from "../stores/audioPlayerStore";
import { useAudioKeyboardShortcuts } from "./useAudioKeyboardShortcuts";

it("leaves row and divider keys to the meeting list while playback is available", () => {
  const original = useAudioPlayerStore.getState();
  const toggle = vi.fn();
  const seekToTime = vi.fn();
  useAudioPlayerStore.setState({ audioElement: document.createElement("audio"), toggle, seekToTime });
  const hook = renderHook(useAudioKeyboardShortcuts);
  try {
    const { getByRole } = render(<>
      <button data-rove-row>Meeting</button>
      <div role="separator" tabIndex={0} />
    </>);
    for (const control of [getByRole("button"), getByRole("separator")]) {
      control.focus();
      fireEvent.keyDown(control, { key: " " });
      fireEvent.keyDown(control, { key: "ArrowRight" });
      control.blur();
    }
    expect(toggle).not.toHaveBeenCalled();
    expect(seekToTime).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: " " });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(toggle).toHaveBeenCalledOnce();
    expect(seekToTime).toHaveBeenCalledOnce();
  } finally {
    hook.unmount();
    useAudioPlayerStore.setState(original);
  }
});
