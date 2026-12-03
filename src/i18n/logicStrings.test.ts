import { describe, expect, it } from "vitest";
import { findLogicStrings, isLogicHit } from "../../scripts/i18n-check.mjs";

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

  it("finds English defaults of label, text and placeholder props in src/ui only", () => {
    const src = `export function A({ cancelLabel = "Cancel", placeholder = "Untitled", size = "md" }) { return null; }`;
    expect(found(src, "ui/A.tsx")).toEqual(["default cancelLabel: Cancel", "default placeholder: Untitled"]);
    expect(found(src, "settings/A.tsx")).toEqual([]);
  });
});
