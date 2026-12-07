import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { Button, Notice } from "./index";

afterEach(cleanup);

describe("Notice", () => {
  it("is one row: an icon, one sentence and the actions right after it", async () => {
    const { container } = render(
      <Notice tone="warning" text="Token limit reached (244k)." help="It used 244k tokens, the limit you set." actions={<Button size="sm" variant="primary">Keep going (+243k)</Button>} />,
    );
    const note = screen.getByRole("alert");
    expect(note).toHaveAttribute("data-tone", "warning");
    // the icon and the sentence stay together, the actions follow
    expect(note.children).toHaveLength(2);
    expect(note.children[0].querySelector("svg")).not.toBeNull();
    expect(note.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(note).toHaveTextContent("Token limit reached (244k).Keep going (+243k)");
    await userEvent.hover(screen.getByText("Token limit reached (244k)."));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("It used 244k tokens, the limit you set.");
    await expectNoAxeViolations(container);
  });

  it("reads as a status for a note and as an alert for something that went wrong, unless told", () => {
    const { rerender } = render(<Notice tone="info" text="Nothing has been said yet." />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    rerender(<Notice tone="danger" text="That did not work." />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    rerender(<Notice tone="warning" text="Heads up." role="status" />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });
});
