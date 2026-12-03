import { describe, expect, it } from "vitest";
import { findLogicStrings, isLogicHit, isPluralPair } from "../../scripts/i18n-check.mjs";

// The logic-string scan of scripts/i18n-check.mjs: English typed into code that is not JSX but is
// still read by a person (toasts, native dialogs, a store's error text, constants, ui defaults).
describe("logic string scan", () => {
  const found = (src: string, file = "stores/x.ts", kind = "gate") =>
    findLogicStrings(src, { file })
      .filter((h) => (h.kind === "prose") === (kind === "prose") && isLogicHit(h))
      .map((h) => `${h.kind}: ${h.text}`);

  it("finds English in showToast, including a template and a ternary", () => {
    const src = `
      showToast("Saved the file", "success");
      showToast(\`Couldn't start: \${asText(e)}\`, "error");
      showToast(e instanceof Error ? e.message : "Couldn't undo", "error");
      deps.toast("Added it");`;
    expect(found(src)).toEqual([
      "toast: Saved the file",
      "toast: Couldn't start: {}",
      "toast: Couldn't undo",
      "toast: Added it",
    ]);
  });

  it("skips what t() and i18n.t() already translate, ids, kinds and compared words", () => {
    const src = `
      showToast(i18n.t("app:x.done"), "success");
      showToast(t("a.b", { name: "Some Name" }), "info");
      showToast(msg === "Generation already in progress" ? "x" : y, "info");
      set({ status: "running", kind: "warning" });`;
    expect(found(src)).toEqual([]);
  });

  it("finds native dialog text, a store's error fields and plainError fallbacks", () => {
    const src = `
      import { confirm, save } from "@tauri-apps/plugin-dialog";
      await confirm("Your meeting will be saved.", { title: "End meeting?", kind: "warning", okLabel: "End", cancelLabel: "Cancel" });
      await save({ defaultPath: "a.wav", filters: [{ name: "Audio", extensions: ["wav"] }] });
      set({ error: "Could not stop the notes. Try again." });
      set((s) => ({ ...s, notice: stuck ? "Not running" : null }));
      return plainError(e, "The brief couldn't be read.");`;
    expect(found(src)).toEqual([
      "dialog: Your meeting will be saved.",
      "dialog: End meeting?",
      "dialog: End",
      "dialog: Cancel",
      "dialog: Audio",
      "fallback: The brief couldn't be read.",
      "state: Could not stop the notes. Try again.",
      "state: Not running",
    ]);
  });

  it("finds message fields and setError sentences anywhere, but not ids", () => {
    const src = `
      return { message: "Summary couldn't be written", actionLabel: "Try again", action: "retry_summary" };
      setError("That did not work. Try again.");
      log({ message: "x" });`;
    expect(found(src)).toEqual([
      "field message: Summary couldn't be written",
      "field actionLabel: Try again",
      "state: That did not work. Try again.",
    ]);
  });

  it("finds sentence constants but not CSS classes, selectors or one-word ids", () => {
    const src = [
      `export const NOTES_UNREADABLE = "Live notes couldn't be read. Try again.";`,
      `const FIELD = "w-full rounded-lg border border-border/50 px-3 py-2";`,
      `const FOCUSABLE = "a[href], button:not([disabled])";`,
      `const KEY = "workspace";`,
    ].join("\n");
    expect(found(src)).toEqual(["constant NOTES_UNREADABLE: Live notes couldn't be read. Try again."]);
  });

  it("lists other sentence-like English as candidates, apart from the gate", () => {
    const src = [
      `export const SAYS = { a: "Switch between overlay and dashboard" };`,
      `console.log("Something went wrong in here");`,
      `const id = "some_snake_id"; const two = "Two words";`,
    ].join("\n");
    expect(found(src, "lib/x.ts", "prose")).toEqual(["prose: Switch between overlay and dashboard"]);
    expect(found(src)).toEqual([]);
  });

  // The four kinds of English the first version of the scan missed (found by hand in 3.4.0 review).
  it("finds a template literal that starts with a placeholder", () => {
    const src = [
      "export const err = (failed: number) => new Error(`${failed} transcript lines could not be saved. The meeting is still open.`);",
      "const path = `${base}/models/${id}`;",
      "const who = `${a} ${b}`;",
    ].join("\n");
    expect(found(src, "lib/x.ts", "prose")).toEqual(["prose: {} transcript lines could not be saved. The meeting is still open."]);
  });

  it("finds label fields in an option table, one word or more, and skips brands and ids", () => {
    const src = `
      const OPTIONS = [
        { value: "lecture", label: "Study Notes" },
        { value: "custom", label: "Custom" },
        { value: "openai", label: "OpenAI" },
        { value: "auto", label: t("a.b") },
        { value: "x", shortLabel: "Auto" },
      ];`;
    expect(found(src, "lib/x.ts")).toEqual(["label label: Study Notes", "label label: Custom", "label shortLabel: Auto"]);
  });

  it("finds the label of a toast action", () => {
    const src = `useToastStore.getState().setStickyToast(KEY, message, "info", { label: "Settings", onClick: () => open() });`;
    expect(found(src, "hooks/x.ts")).toEqual(["label label: Settings"]);
  });

  it("finds a plural made by hand, in a template or in JSX, but not other two-way choices", () => {
    const src = `
      const a = \`\${n} line\${n === 1 ? "" : "s"}\`;
      const b = n !== 1 ? "files" : "file";
      const c = count > 1 ? "is" : "are";
      const d = phase === 1 ? "detecting" : "done";
      export const E = () => <p>{n} note{n === 1 ? "" : "s"}</p>;`;
    expect(found(src, "lib/x.tsx").filter((x) => x.startsWith("plural"))).toHaveLength(4);
  });

  it("knows a plural pair from two different words", () => {
    expect(isPluralPair("", "s")).toBe(true);
    expect(isPluralPair("line", "lines")).toBe(true);
    expect(isPluralPair("entries", "entry")).toBe(true);
    expect(isPluralPair("is", "are")).toBe(true);
    expect(isPluralPair("detecting", "done")).toBe(false);
  });

  it("finds English defaults of label, text and placeholder props in src/ui only", () => {
    const src = `export function A({ cancelLabel = "Cancel", placeholder = "Untitled", size = "md" }) { return null; }`;
    expect(found(src, "ui/A.tsx")).toEqual(["default cancelLabel: Cancel", "default placeholder: Untitled"]);
    expect(found(src, "settings/A.tsx")).toEqual([]);
  });
});
