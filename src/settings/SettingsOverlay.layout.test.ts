import { describe, expect, it } from "vitest";
import source from "./SettingsOverlay.tsx?raw";

// Layout rules the pseudo-locale sweep (en-XA, 40% longer text) depends on. jsdom has no layout, so
// these read the markup the component is built from.
describe("SettingsOverlay layout", () => {
  it("keeps every nav label on one line and cut with an ellipsis, with the full text in its hover tip", () => {
    const labels = source.match(/<TruncatedText text=\{tabLabel\(tab\.id\)\} className="min-w-0" \/>/g) ?? [];
    expect(labels.length).toBeGreaterThanOrEqual(1);
    // The row is a hover tip carrying the full label and its intro.
    expect(source).toContain("<strong className=\"block\">{tabLabel(tab.id)}</strong>{t(`nav.intros.${tab.id}`)}");
  });

  it("keeps the modal's tab row from being squashed and the modal inside a narrow window", () => {
    expect(source).toContain("max-w-[calc(100%-1rem)]");
    expect(source).toContain("max-h-[min(520px,calc(100%-1rem))]");
    expect(source).toContain('<div className="flex shrink-0 border-b border-border/30 px-2 overflow-x-auto" role="tablist"');
  });
});
