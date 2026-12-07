import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Bookmark, Sparkles } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button, ContextMenuHost, Menu, openContextMenu, type MenuItemSpec } from "./index";
import { closeContextMenu } from "./contextMenuStore";

afterEach(() => {
  act(() => closeContextMenu());
  cleanup();
});

const items = (onSelect = vi.fn()): MenuItemSpec[] => [
  { id: "a", label: "Alpha", icon: Sparkles, tone: "ai", section: "First group", onSelect },
  { id: "b", label: "Beta", icon: Bookmark, onSelect },
  { id: "c", label: "Gamma", section: "Second group", onSelect },
  { id: "d", label: "Delta", disabled: true, onSelect },
  { id: "e", label: "Epsilon", icon: Bookmark, danger: true, separatorBefore: true, onSelect },
];

function setup(list = items()) {
  render(
    <Menu
      label="Things"
      items={list}
      renderTrigger={(props) => (
        <Button {...props}>Open</Button>
      )}
    />,
  );
}

describe("Menu icons and sections", () => {
  it("draws an icon before the label, violet for an AI item only", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const alpha = screen.getByRole("menuitem", { name: "Alpha" }).querySelector("svg");
    expect(alpha).toHaveClass("text-violet-400");
    const beta = screen.getByRole("menuitem", { name: "Beta" }).querySelector("svg");
    expect(beta).not.toBeNull();
    expect(beta).not.toHaveClass("text-violet-400");
    // an item without an icon keeps its blank slot, so the labels line up
    expect(screen.getByRole("menuitem", { name: "Gamma" }).querySelector("svg")).toBeNull();
  });

  it("shows each section as a heading before its first item, and a heading is not an item", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const menu = screen.getByRole("menu");
    const headings = Array.from(menu.querySelectorAll("[data-menu-section]"));
    expect(headings.map((h) => h.textContent)).toEqual(["First group", "Second group"]);
    for (const h of headings) {
      expect(h).toHaveAttribute("role", "presentation");
      expect(within(menu).queryByRole("menuitem", { name: h.textContent! })).toBeNull();
    }
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(5);
    expect(headings[0].nextElementSibling).toBe(screen.getByRole("menuitem", { name: "Alpha" }));
    expect(headings[1].nextElementSibling).toBe(screen.getByRole("menuitem", { name: "Gamma" }));
  });

  it("skips headings (and disabled items) with the arrow keys, Home and End", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("menuitem", { name: "Alpha" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Beta" })).toHaveFocus();
    // across the second heading
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Gamma" })).toHaveFocus();
    // Delta is disabled: next is Epsilon
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Epsilon" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Alpha" })).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    expect(screen.getByRole("menuitem", { name: "Epsilon" })).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(screen.getByRole("menuitem", { name: "Alpha" })).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(screen.getByRole("menuitem", { name: "Epsilon" })).toHaveFocus();
  });

  it("finds an item by typing its first letters, and chooses it with Enter", async () => {
    const onSelect = vi.fn();
    setup(items(onSelect));
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    await userEvent.keyboard("g");
    expect(screen.getByRole("menuitem", { name: "Gamma" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("puts one rule, not two, where a section starts after a rule", async () => {
    setup([
      { id: "x", label: "One", onSelect: vi.fn() },
      { id: "y", label: "Two", section: "Later", separatorBefore: true, onSelect: vi.fn() },
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const menu = screen.getByRole("menu");
    expect(menu.querySelectorAll("[role=separator]")).toHaveLength(1);
    expect(menu.querySelector("[data-menu-section]")!.className).not.toContain("border-t");
  });

  it("gives a disabled item's reason as its description, and keeps it while the hover help is open", async () => {
    setup([
      { id: "x", label: "One", onSelect: vi.fn() },
      { id: "y", label: "Two", disabled: true, help: "Not while it runs.", onSelect: vi.fn() },
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const two = screen.getByRole("menuitem", { name: "Two" });
    expect(two).toHaveAccessibleDescription("Not while it runs.");
    await userEvent.hover(two);
    await screen.findByRole("tooltip");
    expect(two).toHaveAccessibleDescription(/Not while it runs\./);
    // an enabled item is described by its hover help only
    expect(screen.getByRole("menuitem", { name: "One" })).not.toHaveAttribute("aria-describedby");
  });

  it("leaves a menu without sections or icons as it was", async () => {
    setup([
      { id: "x", label: "One", onSelect: vi.fn() },
      { id: "y", label: "Two", checked: true, onSelect: vi.fn() },
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const menu = screen.getByRole("menu");
    expect(menu.querySelector("[data-menu-section]")).toBeNull();
    expect(within(menu).getByRole("menuitemcheckbox", { name: "Two" })).toHaveAttribute("aria-checked", "true");
  });
});

describe("the app's context menu uses the same rows", () => {
  it("shows icons and section headings, and keys skip the headings", async () => {
    render(<ContextMenuHost />);
    act(() => openContextMenu({ x: 10, y: 10, label: "Right-click", items: items() }));
    const menu = screen.getByRole("menu");
    expect(Array.from(menu.querySelectorAll("[data-menu-section]")).map((h) => h.textContent)).toEqual(["First group", "Second group"]);
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(5);
    expect(screen.getByRole("menuitem", { name: "Alpha" }).querySelector("svg")).toHaveClass("text-violet-400");
    expect(screen.getByRole("menuitem", { name: "Alpha" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Gamma" })).toHaveFocus();
  });
});
