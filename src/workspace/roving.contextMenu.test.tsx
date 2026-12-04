import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { useRovingRows } from "./roving";

afterEach(cleanup);

function List({ own }: { own: boolean }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  useRovingRows(el);
  return (
    <div ref={setEl}>
      <div data-rove-row {...(own ? { "data-context-menu": "" } : {})}>
        <button>Open row</button>
        <button>Row action</button>
      </div>
    </div>
  );
}

describe("rows and the Menu key", () => {
  it("a plain row moves into its own actions with the Menu key and with Shift+F10", () => {
    render(<List own={false} />);
    const first = screen.getByRole("button", { name: "Open row" });
    first.focus();
    fireEvent.keyDown(first, { key: "ContextMenu" });
    expect(screen.getByRole("button", { name: "Row action" })).toHaveFocus();
    first.focus();
    fireEvent.keyDown(first, { key: "F10", shiftKey: true });
    expect(screen.getByRole("button", { name: "Row action" })).toHaveFocus();
  });

  it("a row with a context menu of its own leaves the Menu key and Shift+F10 to that menu; Right still goes in", () => {
    render(<List own />);
    const first = screen.getByRole("button", { name: "Open row" });
    first.focus();
    const menuKey = fireEvent.keyDown(first, { key: "ContextMenu" });
    expect(menuKey).toBe(true); // not prevented: the browser sends the contextmenu event
    expect(first).toHaveFocus();
    const f10 = fireEvent.keyDown(first, { key: "F10", shiftKey: true });
    expect(f10).toBe(true);
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(screen.getByRole("button", { name: "Row action" })).toHaveFocus();
  });
});
