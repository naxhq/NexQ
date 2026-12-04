import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const translateText = vi.hoisted(() => vi.fn());
vi.mock("../lib/ipc", async (importOriginal) => ({ ...(await importOriginal<typeof import("../lib/ipc")>()), translateText }));
vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {}, onKeyChange: async () => () => {} }) }));

import { SelectionToolbar } from "./SelectionToolbar";
import { useTranslationStore } from "../stores/translationStore";
import { useConfigStore } from "../stores/configStore";

function select(el: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  act(() => void fireEvent.mouseUp(document.body));
}

function page(privateMeeting: boolean) {
  render(
    <>
      <div data-ai-private={privateMeeting ? "true" : undefined}>
        <p data-testid="line">We pay twelve dollars per seat</p>
      </div>
      <SelectionToolbar />
    </>,
  );
}

beforeEach(() => {
  Range.prototype.getBoundingClientRect = () => ({ top: 10, left: 10, width: 20, height: 10, right: 30, bottom: 20, x: 10, y: 10, toJSON: () => ({}) });
  translateText.mockReset().mockResolvedValue({ original: "x", translated: "y", source_lang: "en", target_lang: "fr", provider: "google" });
  useTranslationStore.setState({ selectionToolbarEnabled: true, provider: "google", targetLang: "fr", sourceLang: "auto" });
  useConfigStore.setState({ llmProvider: "openai" });
});
afterEach(() => {
  cleanup();
  window.getSelection()?.removeAllRanges();
});

describe("the selection toolbar", () => {
  it("translates a selection from a private meeting only after asking, naming the service", async () => {
    page(true);
    select(screen.getByTestId("line"));
    await userEvent.click(await screen.findByRole("button", { name: "Translate" }));
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent("Translate this private meeting?");
    expect(ask).toHaveTextContent("Google Translate");
    expect(translateText).not.toHaveBeenCalled();
    await userEvent.click(within(ask).getByRole("button", { name: "Translate" }));
    await vi.waitFor(() => expect(translateText).toHaveBeenCalledTimes(1));
  });

  it("translates nothing when the answer is no", async () => {
    page(true);
    select(screen.getByTestId("line"));
    await userEvent.click(await screen.findByRole("button", { name: "Translate" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(translateText).not.toHaveBeenCalled();
  });

  it("asks nothing for text that is not from a private meeting", async () => {
    page(false);
    select(screen.getByTestId("line"));
    await userEvent.click(await screen.findByRole("button", { name: "Translate" }));
    await vi.waitFor(() => expect(translateText).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("asks nothing when an offline model translates a private selection", async () => {
    useTranslationStore.setState({ provider: "opus-mt" });
    page(true);
    select(screen.getByTestId("line"));
    await userEvent.click(await screen.findByRole("button", { name: "Translate" }));
    await vi.waitFor(() => expect(translateText).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("explains Translate on hover", async () => {
    page(false);
    select(screen.getByTestId("line"));
    await userEvent.hover(await screen.findByRole("button", { name: "Translate" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/Translates the selected text with the translation service chosen in Settings/);
  });
});
