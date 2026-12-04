import { describe, expect, it } from "vitest";
import { aiSend, libraryFolderOf, translationSend } from "./privateSend";
import type { NotesFolder } from "./types";

const folder = (path: string, over: Partial<NotesFolder> = {}): NotesFolder => ({ id: path, label: "Vault", path, enabled: true, ...over });

describe("where a translation sends the text of a private meeting", () => {
  it("names the cloud service the person chose", () => {
    expect(translationSend("microsoft", "openai")).toEqual({ kind: "translate", service: "Microsoft Translator" });
    expect(translationSend("google", "openai")).toEqual({ kind: "translate", service: "Google Translate" });
    expect(translationSend("deepl", "openai")).toEqual({ kind: "translate", service: "DeepL" });
  });

  it("names the AI when the translation goes through it, and asks about a subscription agent and a custom server too", () => {
    expect(translationSend("llm", "openai")).toEqual({ kind: "translate", service: "OpenAI" });
    expect(translationSend("llm", "claude_cli")).toEqual({ kind: "translate", service: "Claude" });
    expect(translationSend("llm", "custom")?.kind).toBe("translate");
  });

  it("asks nothing when the text stays on this PC (the offline models, an AI that runs here)", () => {
    expect(translationSend("opus-mt", "openai")).toBeNull();
    expect(translationSend("llm", "ollama")).toBeNull();
    expect(translationSend("llm", "lm_studio")).toBeNull();
  });
});

describe("the AI a private meeting is sent to", () => {
  it("is named by its own label", () => {
    expect(aiSend("anthropic")).toEqual({ kind: "ai", service: "Anthropic" });
  });
});

describe("the library folder a file lands in", () => {
  const vault = folder("D:\\Notes\\Vault");

  it("finds the folder itself and any folder under it, whatever the slashes and capitals", () => {
    expect(libraryFolderOf("D:\\Notes\\Vault\\meeting.md", [vault])).toBe(vault);
    expect(libraryFolderOf("d:/notes/vault/2026/meeting.md", [vault])).toBe(vault);
    expect(libraryFolderOf("D:\\Notes\\Vault", [vault])).toBe(vault);
  });

  it("does not match a folder that only starts with the same letters", () => {
    expect(libraryFolderOf("D:\\Notes\\Vault-old\\meeting.md", [vault])).toBeNull();
    expect(libraryFolderOf("D:\\Notes\\meeting.md", [vault])).toBeNull();
  });

  it("ignores a folder the AI chats do not read", () => {
    expect(libraryFolderOf("D:\\Notes\\Vault\\meeting.md", [folder("D:\\Notes\\Vault", { enabled: false })])).toBeNull();
    expect(libraryFolderOf("D:\\x.md", [])).toBeNull();
  });
});
