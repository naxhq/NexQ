import { act, cleanup, createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContextMenuHost } from "./ContextMenu";
import { installAppContextMenu } from "./appContextMenu";
import { closeContextMenu, openContextMenu } from "./contextMenuStore";

let uninstall: () => void;
beforeEach(() => {
  uninstall = installAppContextMenu();
});
afterEach(() => {
  uninstall();
  act(() => closeContextMenu());
  cleanup();
  window.getSelection()?.removeAllRanges();
  vi.restoreAllMocks();
});

/** Right-click `el`; returns whether the page's own (WebView) menu was prevented. */
function rightClick(el: Element, init: MouseEventInit = { clientX: 40, clientY: 50 }): boolean {
  const e = createEvent.contextMenu(el, { bubbles: true, cancelable: true, ...init });
  act(() => {
    fireEvent(el, e);
  });
  return e.defaultPrevented;
}

describe("the WebView's own menu", () => {
  it("never opens: a right-click on plain content is prevented and shows no menu of ours either", () => {
    render(
      <>
        <p data-testid="plain">Nothing to offer here</p>
        <ContextMenuHost />
      </>,
    );
    expect(rightClick(screen.getByTestId("plain"))).toBe(true);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("is prevented on buttons and links too", () => {
    render(
      <>
        <button>Go</button>
        <a href="https://example.com">Link</a>
        <ContextMenuHost />
      </>,
    );
    expect(rightClick(screen.getByRole("button", { name: "Go" }))).toBe(true);
    expect(rightClick(screen.getByRole("link", { name: "Link" }))).toBe(true);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("leaves a screen's own menu alone: a handler that already took the event keeps it", () => {
    const own = vi.fn((e: React.MouseEvent) => e.preventDefault());
    render(
      <>
        <div data-testid="row" onContextMenu={own}>
          Transcript line
        </div>
        <ContextMenuHost />
      </>,
    );
    expect(rightClick(screen.getByTestId("row"))).toBe(true);
    expect(own).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("a text field's menu", () => {
  function field() {
    render(
      <>
        <input aria-label="Name" defaultValue="hello world" />
        <ContextMenuHost />
      </>,
    );
    return screen.getByLabelText("Name") as HTMLInputElement;
  }

  it("offers Cut, Copy, Paste and Select all, with the shortcuts shown", () => {
    const input = field();
    input.focus();
    input.setSelectionRange(0, 5);
    expect(rightClick(input)).toBe(true);
    const menu = screen.getByRole("menu");
    const labels = within(menu)
      .getAllByRole("menuitem")
      .map((i) => i.textContent);
    expect(labels).toEqual([expect.stringContaining("Cut"), expect.stringContaining("Copy"), expect.stringContaining("Paste"), expect.stringContaining("Select all")]);
    expect(within(menu).getByRole("menuitem", { name: /Copy/ })).toHaveTextContent(/Ctrl\+C|⌘C/);
  });

  it("greys out Cut and Copy when nothing is selected, and Select all in an empty field", () => {
    const input = field();
    input.setSelectionRange(3, 3);
    rightClick(input);
    expect(screen.getByRole("menuitem", { name: /Cut/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitem", { name: /Copy/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitem", { name: /Paste/ })).not.toHaveAttribute("aria-disabled");
    act(() => closeContextMenu());
    input.value = "";
    rightClick(input);
    expect(screen.getByRole("menuitem", { name: /Select all/ })).toHaveAttribute("aria-disabled", "true");
  });

  it("a read-only field can be copied from but not cut or pasted into", () => {
    render(
      <>
        <input aria-label="Path" defaultValue="C:/Work" readOnly />
        <ContextMenuHost />
      </>,
    );
    const input = screen.getByLabelText("Path") as HTMLInputElement;
    input.setSelectionRange(0, 2);
    rightClick(input);
    expect(screen.getByRole("menuitem", { name: /Cut/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitem", { name: /Paste/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitem", { name: /Copy/ })).not.toHaveAttribute("aria-disabled");
  });

  it("a password field cannot be copied or cut", () => {
    render(
      <>
        <input aria-label="Key" type="password" defaultValue="secret" />
        <ContextMenuHost />
      </>,
    );
    const input = screen.getByLabelText("Key") as HTMLInputElement;
    input.setSelectionRange(0, 6);
    rightClick(input);
    expect(screen.getByRole("menuitem", { name: /Copy/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitem", { name: /Cut/ })).toHaveAttribute("aria-disabled", "true");
  });

  it("Copy puts the selected text on the clipboard", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText, readText: vi.fn() }, configurable: true });
    const input = field();
    input.setSelectionRange(6, 11);
    rightClick(input);
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: /Copy/ }));
    });
    expect(writeText).toHaveBeenCalledWith("world");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("a textarea has the same menu", () => {
    render(
      <>
        <textarea aria-label="Notes" defaultValue="some notes" />
        <ContextMenuHost />
      </>,
    );
    rightClick(screen.getByLabelText("Notes"));
    expect(screen.getByRole("menuitem", { name: /Select all/ })).toBeInTheDocument();
  });
});

describe("selected text", () => {
  it("offers Copy anywhere on the page", () => {
    render(
      <>
        <p data-testid="para">Some words to copy</p>
        <ContextMenuHost />
      </>,
    );
    const para = screen.getByTestId("para");
    const range = document.createRange();
    range.selectNodeContents(para);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    expect(rightClick(para)).toBe(true);
    const items = screen.getAllByRole("menuitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("Copy");
  });
});

describe("the menu's keyboard", () => {
  function open(onA = vi.fn(), onB = vi.fn()) {
    render(<ContextMenuHost />);
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    act(() =>
      openContextMenu({
        x: 10,
        y: 10,
        label: "Test menu",
        returnTo: opener,
        items: [
          { id: "a", label: "Alpha", onSelect: onA },
          { id: "off", label: "Off", disabled: true, onSelect: vi.fn() },
          { id: "b", label: "Beta", onSelect: onB },
        ],
      }),
    );
    return { opener, onA, onB };
  }

  it("focuses the first item, moves with the arrow keys over disabled items, and wraps", () => {
    open();
    const menu = screen.getByRole("menu", { name: "Test menu" });
    expect(screen.getByRole("menuitem", { name: "Alpha" })).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(screen.getByRole("menuitem", { name: "Beta" })).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(screen.getByRole("menuitem", { name: "Alpha" })).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(screen.getByRole("menuitem", { name: "Beta" })).toHaveFocus();
  });

  it("Enter chooses, closes and gives focus back", () => {
    const { opener, onB } = open();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "End" });
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Enter" });
    expect(onB).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("Escape closes without choosing and gives focus back", () => {
    const { opener, onA } = open();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(onA).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("a press outside closes it", () => {
    open();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opened from the keyboard (the Menu key sends 0,0) it sits under the focused field", () => {
    render(
      <>
        <input aria-label="Name" defaultValue="abc" />
        <ContextMenuHost />
      </>,
    );
    const input = screen.getByLabelText("Name");
    vi.spyOn(input, "getBoundingClientRect").mockReturnValue({ left: 100, top: 200, right: 300, bottom: 230, width: 200, height: 30, x: 100, y: 200, toJSON() {} });
    expect(rightClick(input, { clientX: 0, clientY: 0 })).toBe(true);
    const menu = screen.getByRole("menu");
    expect(parseFloat(menu.style.left)).toBeGreaterThanOrEqual(100);
    expect(parseFloat(menu.style.top)).toBeGreaterThanOrEqual(200);
  });
});
