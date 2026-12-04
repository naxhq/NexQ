import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import { HelpBlock } from "./galleryHelp";
import UiGallery from "./gallery";

afterEach(cleanup);

describe("UI gallery", () => {
  it("the help samples pass axe, closed and with a bubble open", async () => {
    const { container } = render(<HelpBlock />);
    await expectNoAxeViolations(container);
    await userEvent.hover(screen.getByRole("button", { name: "About Echo cancellation" }));
    expect(await screen.findByRole("tooltip")).toBeInTheDocument();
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
