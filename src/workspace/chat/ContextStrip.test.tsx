import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContextReport } from "../../lib/types";
import { expectHelpOnEveryControl } from "../../test/helpCoverage";
import { ContextStrip, fillPercent } from "./ContextStrip";

afterEach(cleanup);

const report = (over: Partial<ContextReport> = {}): ContextReport => ({
  strategy: "ladder",
  depth: "balanced",
  budget: 60000,
  window: 200000,
  used: 613,
  omitted: 0,
  notices: [],
  estimate: false,
  bars: [],
  ...over,
});

const strip = (over: Partial<React.ComponentProps<typeof ContextStrip>> = {}) => (
  <ContextStrip report={report()} subject="estimate" estimating={false} failed={false} model="Claude Sonnet" scope="All meetings" onReveal={() => {}} {...over} />
);

describe("the strip over the question box", () => {
  it("is one calm line: the model, the scope and the tokens, with a tiny bar", () => {
    const { container } = render(strip());
    const region = screen.getByRole("region", { name: "Context" });
    expect(within(region).getByText("Claude Sonnet")).toBeInTheDocument();
    expect(within(region).getByText("All meetings")).toBeInTheDocument();
    expect(container.querySelector("[data-strip-tokens]")).toHaveTextContent("613 / 60k");
    expect(container.querySelector("[data-strip-fill]")).toHaveAttribute("data-strip-fill", "1");
    // no graph, legend or explanation here: that is the card in the library panel
    expect(container.querySelector("[data-wave-legend]")).toBeNull();
    expect(container.querySelector("[role='group']")).toBeNull();
  });

  it("names what it shows and how full it is, for a screen reader", () => {
    render(strip({ report: report({ estimate: true, used: 1234 }) }));
    expect(screen.getByRole("button", { name: "What the next answer will see: About 1.2k of 60k (estimate). Show details." })).toBeInTheDocument();
  });

  it("says which answer it is about", () => {
    render(strip({ subject: "live" }));
    expect(screen.getByRole("button", { name: /^What this answer is seeing: 613 of 60k\./ })).toBeInTheDocument();
  });

  it("reads Estimating and No estimate while there are no numbers", () => {
    const { rerender } = render(strip({ report: null, estimating: true }));
    expect(screen.getByRole("button", { name: /Estimating/ })).toHaveTextContent("Estimating");
    rerender(strip({ report: null, failed: true }));
    expect(screen.getByRole("button", { name: /No estimate/ })).toHaveTextContent("No estimate");
  });

  it("shows the card when the meter is clicked, and explains itself on hover", async () => {
    const onReveal = vi.fn();
    render(strip({ onReveal }));
    const meter = screen.getByRole("button", { name: /Show details\./ });
    const user = userEvent.setup();
    await user.hover(meter);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/How much of the token budget the next answer would use\. Click to see the details in the Context section of the library panel\./);
    await user.unhover(meter);
    await user.click(meter);
    expect(onReveal).toHaveBeenCalledTimes(1);
  });

  it("calls the numbers an estimate in its help when they are one", async () => {
    render(strip({ report: report({ estimate: true }) }));
    await userEvent.setup().hover(screen.getByRole("button", { name: /Show details\./ }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/An estimate of how much of the token budget/);
  });

  it("has hover help on its one control", () => {
    const { container } = render(strip());
    expectHelpOnEveryControl(container);
  });

  it("fills the bar by how much of the budget is used, never past full", () => {
    expect(fillPercent(0, 60000)).toBe(0);
    expect(fillPercent(613, 0)).toBe(0);
    expect(fillPercent(30000, 60000)).toBe(50);
    expect(fillPercent(90000, 60000)).toBe(100);
    expect(fillPercent(1, 60000)).toBe(1);
  });
});
