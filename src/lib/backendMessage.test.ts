import { beforeAll, describe, expect, it } from "vitest";
import i18n, { loadNamespaces } from "../i18n";
import { BackendError, backendCode, backendText, backendTextNow, isBackendCode } from "./backendMessage";

const coded = { code: "library.parserStopped", params: { kind: "PDF" }, message: "English fallback" };
const translate = (key: string, options?: Record<string, unknown>) => String(i18n.t(key, options as never));

beforeAll(async () => {
  await loadNamespaces(["backend"]);
});

describe("backendText", () => {
  it("translates a coded message with its values", () => {
    expect(backendText(translate, coded)).toBe("The PDF reader stopped unexpectedly. Try a new export or a text file.");
  });

  it("falls back to the English message for a code the catalog lacks", () => {
    const unknown = { code: "nothing.like.this", params: {}, message: "The English text" };
    expect(backendText(translate, unknown)).toBe("The English text");
  });

  it("shows a plain string or an Error as it is, and the fallback for nothing", () => {
    const t = (key: string) => key;
    expect(backendText(t, "A plain sentence")).toBe("A plain sentence");
    expect(backendText(t, new Error("An error"))).toBe("An error");
    expect(backendText(t, undefined, "Fallback")).toBe("Fallback");
  });

  it("translates a message inside a message and a list of them", () => {
    const folder = { code: "sources.folderNotFound", params: { label: "Vault" }, message: "Vault: folder not found" };
    const outer = { code: "sources.leftOut", params: { list: [folder, { code: "", params: {}, message: "B: x" }] }, message: "x" };
    expect(backendTextNow(outer)).toBe("Left out: Vault: folder not found; B: x");
    expect(backendTextNow({ code: "sources.cooldownNotice", params: { reason: "boom", when: { code: "sources.tryingNow", params: {}, message: "" } }, message: "x" })).toBe(
      "Your sources couldn't be loaded, so this answer didn't use them. boom. Trying again now.",
    );
  });

  it("reads an event payload that has a code", () => {
    expect(backendTextNow({ code: "audio.backMic", params: { device: "USB Mic" }, message: "x" })).toBe("USB Mic is back as your microphone.");
    expect(backendTextNow({ message: "No code here" })).toBe("No code here");
  });
});

describe("BackendError", () => {
  it("is an Error whose message is in the user's language and keeps the code", () => {
    const err = new BackendError(coded);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe("The PDF reader stopped unexpectedly. Try a new export or a text file.");
    expect(String(err)).toBe(err.message);
    expect(backendCode(err)).toBe("library.parserStopped");
    expect(isBackendCode(err, "library.parserStopped")).toBe(true);
    expect(isBackendCode("a string", "library.parserStopped")).toBe(false);
  });
});
