import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SpeakAnswerButton } from "./SpeakAnswerButton";

class Utterance {
  constructor(readonly text: string) {}
}

afterEach(() => vi.unstubAllGlobals());

it("reads formatted answer text aloud using a local voice and stops on a new answer", () => {
  const remote = { lang: "ru-RU", localService: false };
  const local = { lang: "ru-RU", localService: true };
  const speech = { getVoices: () => [remote, local], speak: vi.fn(), cancel: vi.fn() };
  vi.stubGlobal("speechSynthesis", speech);
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);

  const { rerender } = render(<SpeakAnswerButton content={"**Привет**\n```java\nexample();\n```"} />);
  fireEvent.click(screen.getByRole("button", { name: "Speak answer" }));
  expect(speech.speak).toHaveBeenCalledWith(expect.objectContaining({ text: "Привет", voice: local, lang: "ru-RU" }));
  expect(screen.getByRole("button", { name: "Stop speaking" })).toHaveAttribute("aria-pressed", "true");

  rerender(<SpeakAnswerButton content="A different answer" />);
  expect(speech.cancel).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Speak answer" })).toHaveAttribute("aria-pressed", "false");
});

it("does not speak through a network voice", () => {
  const speech = { getVoices: () => [{ lang: "en-US", localService: false }], speak: vi.fn() };
  vi.stubGlobal("speechSynthesis", speech);
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
  render(<SpeakAnswerButton content="Local speech only" />);
  fireEvent.click(screen.getByRole("button", { name: "Speak answer" }));
  expect(speech.speak).not.toHaveBeenCalled();
});
