import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HelpTip, HELP_HOVER_DELAY_MS, SettingRow, Term, TOOLTIP_GRACE_MS } from "./index";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const trigger = (name = "About the thing") => screen.getByRole("button", { name });
const tip = () => screen.queryByRole("tooltip");
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
/** Hover the button and wait out the delay: the way a mouse user reads help. */
const hoverOpen = (name = "About the thing") => {
  fireEvent.pointerEnter(trigger(name));
  advance(HELP_HOVER_DELAY_MS);
};
/** A tap on a touch screen: there is no hover there. */
const tap = (name = "About the thing") => {
  fireEvent.pointerDown(trigger(name), { pointerType: "touch" });
  fireEvent.click(trigger(name), { detail: 1 });
};

describe("HelpTip with the pointer", () => {
  beforeEach(() => vi.useFakeTimers());

  it("previews after 300 ms of hover, not before", () => {
    render(<HelpTip label="the thing">It does a thing.</HelpTip>);
    fireEvent.pointerEnter(trigger());
    advance(HELP_HOVER_DELAY_MS - 1);
    expect(tip()).toBeNull();
    advance(1);
    expect(tip()).toHaveTextContent("It does a thing.");
    expect(trigger()).toHaveAttribute("aria-describedby", tip()!.id);
  });

  it("never opens when the pointer leaves before the delay", () => {
    render(<HelpTip label="the thing">It does a thing.</HelpTip>);
    fireEvent.pointerEnter(trigger());
    advance(200);
    fireEvent.pointerLeave(trigger());
    advance(1000);
    expect(tip()).toBeNull();
  });

  it("closes a preview shortly after the pointer leaves", () => {
    render(<HelpTip label="the thing">It does a thing.</HelpTip>);
    fireEvent.pointerEnter(trigger());
    advance(HELP_HOVER_DELAY_MS);
    fireEvent.pointerLeave(trigger());
    expect(tip()).not.toBeNull();
    advance(TOOLTIP_GRACE_MS);
    expect(tip()).toBeNull();
  });

  it("lets the pointer move onto the bubble (hoverable), and closes when it leaves the bubble", () => {
    render(<HelpTip label="the thing">It does a thing.</HelpTip>);
    fireEvent.pointerEnter(trigger());
    advance(HELP_HOVER_DELAY_MS);
    fireEvent.pointerLeave(trigger());
    advance(TOOLTIP_GRACE_MS - 20);
    fireEvent.pointerEnter(tip()!);
    advance(2000);
    expect(tip()).not.toBeNull();
    fireEvent.pointerLeave(tip()!);
    advance(TOOLTIP_GRACE_MS);
    expect(tip()).toBeNull();
  });

  it("a mouse click opens nothing and pins nothing: hover is the only way", () => {
    render(<HelpTip label="the thing">It does a thing.</HelpTip>);
    expect(trigger()).not.toHaveAttribute("aria-expanded");
    fireEvent.pointerDown(trigger(), { pointerType: "mouse" });
    fireEvent.click(trigger(), { detail: 1 });
    expect(tip()).toBeNull();
    hoverOpen();
    expect(tip()).not.toBeNull();
    fireEvent.click(trigger(), { detail: 1 });
    expect(tip()).not.toBeNull(); // a click does not close it either
    fireEvent.pointerLeave(trigger());
    advance(TOOLTIP_GRACE_MS);
    expect(tip()).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a tap (touch) shows the same bubble without a hover preview, and a second tap closes it", () => {
    render(<HelpTip label="the thing">It does a thing.</HelpTip>);
    fireEvent.pointerEnter(trigger(), { pointerType: "touch" });
    advance(1000);
    expect(tip()).toBeNull();
    tap();
    expect(tip()).toHaveTextContent("It does a thing.");
    expect(tip()).toHaveAttribute("data-bubble");
    tap();
    expect(tip()).toBeNull();
  });

  it("Esc closes the bubble and does not reach other Esc handlers", () => {
    const outer = vi.fn();
    document.addEventListener("keydown", outer);
    render(<HelpTip label="the thing">It does a thing.</HelpTip>);
    hoverOpen();
    expect(tip()).not.toBeNull();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(tip()).toBeNull();
    expect(outer).not.toHaveBeenCalled();
    // With nothing open Esc is left alone (a dialog around it can close).
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(outer).toHaveBeenCalledTimes(1);
    document.removeEventListener("keydown", outer);
  });

  it("a press outside closes it; a press on the bubble does not", () => {
    render(
      <div>
        <HelpTip label="the thing">It does a thing.</HelpTip>
        <p>elsewhere</p>
      </div>,
    );
    tap();
    fireEvent.pointerDown(tip()!);
    expect(tip()).not.toBeNull();
    fireEvent.pointerDown(screen.getByText("elsewhere"));
    expect(tip()).toBeNull();
  });

  it("only one is open at a time", () => {
    render(
      <div>
        <HelpTip label="first">One.</HelpTip>
        <HelpTip label="second">Two.</HelpTip>
      </div>,
    );
    hoverOpen("About first");
    expect(screen.getAllByRole("tooltip")).toHaveLength(1);
    hoverOpen("About second");
    const open = screen.getAllByRole("tooltip");
    expect(open).toHaveLength(1);
    expect(open[0]).toHaveTextContent("Two.");
  });
});

describe("HelpTip with the keyboard", () => {
  it("shows at once on keyboard focus, hides on blur, and Esc closes it", async () => {
    const user = userEvent.setup();
    render(<HelpTip label="the thing">It does a thing.</HelpTip>);
    await user.tab();
    expect(trigger()).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("It does a thing.");
    await user.keyboard("{Escape}");
    expect(tip()).toBeNull();
    await user.tab({ shift: true });
    await user.tab();
    expect(await screen.findByRole("tooltip")).toBeInTheDocument();
    await user.tab();
    expect(tip()).toBeNull();
  });

  it("Enter and Space do not toggle it: keyboard focus already shows it", async () => {
    const user = userEvent.setup();
    render(<HelpTip label="the thing">It does a thing.</HelpTip>);
    await user.tab();
    expect(await screen.findByRole("tooltip")).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(tip()).not.toBeNull();
    await user.keyboard(" ");
    expect(tip()).not.toBeNull();
    expect(trigger()).not.toHaveAttribute("aria-expanded");
  });

  it("Tab goes from the button to Learn more in the bubble, and back", async () => {
    const user = userEvent.setup();
    render(<HelpTip label="vocabulary" term="vocabulary" />);
    await user.tab();
    const link = await screen.findByRole("link", { name: "Learn more about vocabulary" });
    await user.tab();
    expect(link).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "About vocabulary" })).toHaveFocus();
  });

  it("Tab from Learn more closes the bubble and goes on to the next control after the (i)", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <button>Before</button>
        <HelpTip label="vocabulary" term="vocabulary" />
        <button>After</button>
      </div>,
    );
    screen.getByRole("button", { name: "Before" }).focus();
    await user.tab();
    expect(screen.getByRole("button", { name: "About vocabulary" })).toHaveFocus();
    const link = await screen.findByRole("link", { name: "Learn more about vocabulary" });
    await user.tab();
    expect(link).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    expect(tip()).toBeNull();
  });
});

describe("HelpTip content and names", () => {
  beforeEach(() => vi.useFakeTimers());

  it("names the button 'About <label>', never uses a title attribute", () => {
    render(<HelpTip label="sound from this PC">Text.</HelpTip>);
    const b = screen.getByRole("button", { name: "About sound from this PC" });
    expect(b).not.toHaveAttribute("title");
  });

  it("shows the bold term, the text, the default and a link", () => {
    render(
      <HelpTip label="echo" title="Echo cancellation" defaultValue="On" learnMore="https://example.com/echo">
        Removes your speakers from the mic.
      </HelpTip>,
    );
    hoverOpen("About echo");
    const bubble = tip()!;
    expect(bubble).toHaveTextContent("Echo cancellation");
    expect(bubble).toHaveTextContent("Removes your speakers from the mic.");
    expect(bubble).toHaveTextContent("Default: On");
    expect(screen.getByRole("link", { name: "Learn more about echo" })).toHaveAttribute("href", "https://example.com/echo");
  });

  it("a glossary term reads its copy from the help catalog", () => {
    render(<HelpTip label="word error rate" term="wer" />);
    hoverOpen("About word error rate");
    expect(tip()).toHaveTextContent("Word error rate (WER)");
    expect(tip()).toHaveTextContent("share of words");
  });

  it("Term shows its words and renders only a HelpTip", () => {
    const { container } = render(
      <p>
        The <Term id="wer">WER</Term> is low.
      </p>,
    );
    expect(container).toHaveTextContent("The WER is low.");
    expect(screen.getByRole("button", { name: "About Word error rate (WER)" })).toBeInTheDocument();
    expect(container.querySelectorAll("button")).toHaveLength(1);
  });

  it("SettingRow shows label, description, the control, the disabled reason, and its help", () => {
    render(
      <SettingRow
        label="Echo cancellation"
        description="Keeps the other side out of your mic."
        help={{ body: "Removes speaker sound from the microphone.", defaultValue: "On" }}
        disabled
        disabledReason="Turn on a microphone first."
      >
        {(ids) => <input id={ids.controlId} type="checkbox" aria-describedby={ids.describedBy} disabled />}
      </SettingRow>,
    );
    expect(screen.getByRole("group", { name: "Echo cancellation" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Echo cancellation" })).toHaveAccessibleDescription(
      "Keeps the other side out of your mic. Turn on a microphone first.",
    );
    hoverOpen("About Echo cancellation");
    expect(tip()).toHaveTextContent("Default: On");
  });
});
