import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import { HelpBlock } from "./galleryHelp";
import UiGallery from "./gallery";

afterEach(cleanup);

describe("UI gallery", () => {
  it("the help samples pass axe, closed and with a bubble pinned open", async () => {
    const { container } = render(<HelpBlock />);
    await expectNoAxeViolations(container);
    fireEvent.click(screen.getByRole("button", { name: "About Echo cancellation" }));
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    await expectNoAxeViolations(document.body);
  });

  it("every control in the help samples has help", () => {
    const { container } = render(<HelpBlock />);
    // The samples' own tooltip button and the segmented options sit inside rows or tooltips.
    expectHelpOnEveryControl(container);
  });

  it("the whole gallery passes axe", async () => {
    const { container } = render(<UiGallery />);
    expect(screen.getByText("Help: HelpTip, Term, SettingRow")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  }, 30000);
});
