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

  it("a click pins it: it stays after the pointer leaves, is announced, and a second click closes it", () => {
    render(<HelpTip label="the thing">It does a thing.</HelpTip>);
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.pointerEnter(trigger());
    fireEvent.click(trigger());
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    expect(tip()).not.toBeNull();
    fireEvent.pointerLeave(trigger());
    advance(5000);
    expect(tip()).not.toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("the thing. It does a thing.");
    fireEvent.click(trigger());
    expect(tip()).toBeNull();
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a tap (touch) pins it without a hover preview", () => {
    render(<HelpTip label="the thing">It does a thing.</HelpTip>);
    fireEvent.pointerEnter(trigger(), { pointerType: "touch" });
    advance(1000);
    expect(tip()).toBeNull();
    fireEvent.click(trigger());
    expect(tip()).not.toBeNull();
    fireEvent.click(trigger());
    expect(tip()).toBeNull();
  });

  it("Esc closes a pinned bubble and does not reach other Esc handlers", () => {
    const outer = vi.fn();
    document.addEventListener("keydown", outer);
    render(<HelpTip label="the thing">It does a thing.</HelpTip>);
    fireEvent.click(trigger());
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
    fireEvent.click(trigger());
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
    fireEvent.click(trigger("About first"));
    expect(screen.getAllByRole("tooltip")).toHaveLength(1);
    fireEvent.pointerEnter(trigger("About second"));
    advance(HELP_HOVER_DELAY_MS);
    const open = screen.getAllByRole("tooltip");
    expect(open).toHaveLength(1);
    expect(open[0]).toHaveTextContent("Two.");
    expect(trigger("About first")).toHaveAttribute("aria-expanded", "false");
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

  it("Enter pins it and a second Enter closes it, Space pins too", async () => {
    const user = userEvent.setup();
    render(<HelpTip label="the thing">It does a thing.</HelpTip>);
    await user.tab();
    await user.keyboard("{Enter}");
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{Enter}");
    expect(tip()).toBeNull();
    await user.keyboard(" ");
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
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
});

describe("HelpTip content and names", () => {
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
    fireEvent.click(trigger("About echo"));
    const bubble = tip()!;
    expect(bubble).toHaveTextContent("Echo cancellation");
    expect(bubble).toHaveTextContent("Removes your speakers from the mic.");
    expect(bubble).toHaveTextContent("Default: On");
    expect(screen.getByRole("link", { name: "Learn more about echo" })).toHaveAttribute("href", "https://example.com/echo");
  });

  it("a glossary term reads its copy from the help catalog", () => {
    render(<HelpTip label="word error rate" term="wer" />);
    fireEvent.click(trigger("About word error rate"));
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
    fireEvent.click(screen.getByRole("button", { name: "About Echo cancellation" }));
    expect(tip()).toHaveTextContent("Default: On");
  });
});
