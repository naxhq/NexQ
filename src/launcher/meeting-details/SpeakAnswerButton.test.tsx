import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMeetingStore } from "../../stores/meetingStore";
import { useToastStore } from "../../stores/toastStore";
import { SpeakAnswerButton } from "./SpeakAnswerButton";

class TestUtterance {
  constructor(public text: string) {}
}

const frenchAnswer = "Nous allons parler de la réunion et de ce que vous voulez faire pour les clients.";
const speak = vi.fn();
const cancel = vi.fn();
const getVoices = vi.fn();
const read = () => fireEvent.click(screen.getByRole("button", { name: "Speak answer" }));

beforeEach(() => {
  vi.stubGlobal("speechSynthesis", { getVoices, speak, cancel });
  vi.stubGlobal("SpeechSynthesisUtterance", TestUtterance);
  speak.mockClear();
  cancel.mockClear();
  getVoices.mockReset().mockReturnValue([
    { lang: "en-US", localService: true },
    { lang: "fr-FR", localService: false },
    { lang: "fr-CA", localService: true },
  ]);
  useMeetingStore.setState({ activeMeeting: null, meetingStarting: false });
  useToastStore.setState({ toasts: [] });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useMeetingStore.setState({ activeMeeting: null, meetingStarting: false });
});

describe("reading a saved answer", () => {
  it("chooses a local voice from the answer's language and skips code", () => {
    render(<SpeakAnswerButton content={frenchAnswer + "\n\n```js\nconsole.log('skip');\n```"} />);
    read();
    expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: frenchAnswer, lang: "fr-CA" }));
    expect(screen.getByRole("button", { name: "Stop speaking" })).toHaveAttribute("aria-pressed", "true");
  });

  it("will not read through a remote or mismatched voice", () => {
    getVoices.mockReturnValue([{ lang: "fr-FR", localService: false }, { lang: "en-US", localService: true }]);
    render(<SpeakAnswerButton content={frenchAnswer} />);
    read();
    expect(speak).not.toHaveBeenCalled();
    expect(useToastStore.getState().toasts).toContainEqual(
      expect.objectContaining({ message: "No local voice is available for this answer." }),
    );
  });

  it("cancels playback when a new meeting starts and prevents a new read during it", () => {
    render(<SpeakAnswerButton content={frenchAnswer} />);
    read();
    act(() => useMeetingStore.setState({ meetingStarting: true }));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Speak answer" })).toHaveAttribute("aria-disabled", "true");
    read();
    expect(speak).toHaveBeenCalledTimes(1);
  });
});
