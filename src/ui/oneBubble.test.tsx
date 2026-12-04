import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BUBBLE_SURFACE, BUBBLE_Z, HelpTip, HELP_HOVER_DELAY_MS, SettingRow, Term, Tooltip, TooltipBubble, TruncatedText, TOOLTIP_DELAY_MS } from "./index";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const anchor = { left: 200, right: 220, top: 300, bottom: 320, width: 20, height: 20 };

/** The one bubble: the same classes, the same z-index, and no size of its own. */
function expectSharedBubble(el: HTMLElement) {
  expect(el).toHaveAttribute("role", "tooltip");
  expect(el).toHaveAttribute("data-bubble");
  expect(el.className).toBe(BUBBLE_SURFACE);
  expect(el.style.zIndex).toBe(String(BUBBLE_Z));
  // the width comes from the shared classes only: never a width, max-width or min-width of its own
  expect(el.style.width).toBe("");
  expect(el.style.maxWidth).toBe("");
  expect(el.className).toMatch(/\bw-max\b/);
  expect(el.className).toMatch(/max-w-\[min\(20rem,/);
}

describe("every help popup is the one bubble", () => {
  beforeEach(() => vi.useFakeTimers());

  it("Tooltip, HelpTip, Term, SettingRow help and a truncated text's tip render with the same element and classes", () => {
    render(
      <div>
        <Tooltip content="A tooltip.">
          <button type="button">Tip target</button>
        </Tooltip>
        <HelpTip label="own" body="A help tip." />
        <Term id="wer">WER</Term>
        <SettingRow label="Row" help={{ body: "A row help." }}>
          <input aria-label="Row" />
        </SettingRow>
        <TruncatedText text="Short" tip="A tip on text." tabIndex={0} />
      </div>,
    );
    const triggers: Array<() => HTMLElement> = [
      () => screen.getByRole("button", { name: "Tip target" }),
      () => screen.getByRole("button", { name: "About own" }),
      () => screen.getByRole("button", { name: /^About Word error rate/ }),
      () => screen.getByRole("button", { name: "About Row" }),
      () => screen.getByText("Short"),
    ];
    for (const trigger of triggers) {
      fireEvent.pointerEnter(trigger());
      fireEvent.mouseEnter(trigger());
      advance(TOOLTIP_DELAY_MS + 1);
      const bubbles = screen.getAllByRole("tooltip");
      expect(bubbles).toHaveLength(1);
      expectSharedBubble(bubbles[0]);
      fireEvent.pointerLeave(trigger());
      fireEvent.mouseLeave(trigger());
      advance(1000);
      expect(screen.queryByRole("tooltip")).toBeNull();
    }
  });

  it("help and plain tooltips wait the same time before opening", () => {
    expect(HELP_HOVER_DELAY_MS).toBe(TOOLTIP_DELAY_MS);
  });

  it("opens above the trigger when there is room, below when there is none", () => {
    const { rerender } = render(<TooltipBubble anchor={anchor}>Room above.</TooltipBubble>);
    expect(screen.getByRole("tooltip")).toHaveAttribute("data-side", "top");
    rerender(<TooltipBubble anchor={{ ...anchor, top: 2, bottom: 22 }}>No room above.</TooltipBubble>);
    expect(screen.getByRole("tooltip")).toHaveAttribute("data-side", "bottom");
  });

  it("a trigger at the right edge keeps the bubble's width: it is shifted, never squeezed into a narrow column", () => {
    // jsdom has no layout, so the guard is on what makes the width: the box sizes to its text (w-max) up to one
    // shared maximum, and the placement only moves it. A box narrower than its text came from `left` alone
    // limiting its shrink-to-fit width.
    render(
      <TooltipBubble anchor={{ ...anchor, left: 1000, right: 1020 }}>
        Meeting summaries: the summary of each of your newest meetings, sent with every question.
      </TooltipBubble>,
    );
    const bubble = screen.getByRole("tooltip");
    expectSharedBubble(bubble);
    expect(bubble.style.right).toBe("");
    expect(bubble.style.position).toBe("fixed");
  });
});

describe("no other component draws its own help bubble", () => {
  const SOURCES = import.meta.glob(["/src/**/*.ts", "/src/**/*.tsx", "!/src/**/*.test.ts", "!/src/**/*.test.tsx", "!/src/test/**"], {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;
  const files = Object.entries(SOURCES).map(([file, text]) => ({ file: file.replace(/^\/src\//, ""), text }));

  it('only the bubble and the status hover card say role="tooltip", and the card uses the shared surface', () => {
    const drawing = files.filter((f) => /role="tooltip"/.test(f.text)).map((f) => f.file).sort();
    expect(drawing).toEqual(["components/AgentStatusChip.tsx", "ui/Tooltip.tsx"]);
    expect(files.find((f) => f.file === "components/AgentStatusChip.tsx")!.text).toMatch(/BUBBLE_SURFACE/);
  });

  it("no help is click-to-open: HelpTip has no pinned or aria-expanded state", () => {
    const help = files.find((f) => f.file === "ui/HelpTip.tsx")!.text;
    expect(help).not.toMatch(/aria-expanded/);
    expect(help).not.toMatch(/setPinned|pinned/);
  });

  it("callers do not size the bubble: no width or max-width classes inside tooltip content", () => {
    // Content such as `<span className="block max-w-[16rem]">` made two bubbles of one help render at two widths.
    const offenders = files
      .filter((f) => !f.file.startsWith("ui/"))
      .filter((f) => /content=\{\s*<span className="[^"]*(max-w-|w-\[)/.test(f.text))
      .map((f) => f.file);
    expect(offenders).toEqual([]);
  });
});
