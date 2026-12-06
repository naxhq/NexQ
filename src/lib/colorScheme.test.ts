import { describe, expect, it } from "vitest";
import indexCss from "../index.css?raw";

// Native controls are drawn by the web view in the theme it is told. WebKitGTK on a light GTK
// theme otherwise drew light select boxes under the dark theme's light text (#226).
describe("color-scheme", () => {
  const light = /:root\s*\{\s*color-scheme:\s*light;\s*\}/.exec(indexCss);
  const dark = /\.dark\s*\{\s*color-scheme:\s*dark;\s*\}/.exec(indexCss);

  it("is light by default and dark under the dark theme", () => {
    expect(light).not.toBeNull();
    expect(dark).not.toBeNull();
  });

  it('comes after the light rule for the dark theme, so it wins on <html class="dark">', () => {
    expect(dark!.index).toBeGreaterThan(light!.index);
  });
});
