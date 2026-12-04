import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { ChatStep } from "../../lib/types";
import { expectHelpOnEveryControl } from "../../test/helpCoverage";
import { StepTrace } from "./StepTrace";

afterEach(cleanup);

const step = (over: Partial<ChatStep>): ChatStep => ({ id: "t1", kind: "search", target: "", count: null, tokens: 0, status: "done", ...over });

const steps: ChatStep[] = [
  step({ id: "rewrite", kind: "rewrite", target: "budget funding money", count: 3, tokens: 90 }),
  step({ id: "t1", kind: "search", target: "budget, funding", count: 8, tokens: 1500 }),
  step({ id: "t2", kind: "transcript", target: "AD Meeting", tokens: 3200 }),
  step({ id: "t3", kind: "file", target: "report.pdf", tokens: 1200 }),
  step({ id: "t4", kind: "tool", target: "mira: calendar", tokens: 0 }),
];

describe("StepTrace", () => {
  it("shows nothing when the answer did nothing on its own", () => {
    const { container } = render(<StepTrace steps={[]} live={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("is open while the answer is written, with every step in plain words, its count and its tokens", () => {
    render(<StepTrace steps={steps} live />);
    expect(screen.getByRole("button", { name: /5 steps/ })).toHaveAttribute("aria-expanded", "true");
    const list = screen.getByRole("list", { name: "Steps of this answer" });
    const text = within(list).getAllByRole("listitem").map((li) => li.textContent);
    expect(text[0]).toContain("Added search words: budget funding money");
    expect(text[0]).toContain("3 words");
    expect(text[1]).toContain("Searched for “budget, funding”");
    expect(text[1]).toContain("8 results");
    expect(text[1]).toContain("1.5k tokens");
    expect(text[2]).toContain("Read the transcript of AD Meeting");
    expect(text[3]).toContain("Opened report.pdf");
    expect(text[4]).toContain("Called mira: calendar");
  });

  it("is closed on a saved answer and opens on a click", async () => {
    render(<StepTrace steps={steps} live={false} />);
    const toggle = screen.getByRole("button", { name: /5 steps/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("list", { name: "Steps of this answer" })).toBeNull();
    await userEvent.setup().click(toggle);
    expect(screen.getByRole("list", { name: "Steps of this answer" })).toBeInTheDocument();
  });

  it("says what a running step is doing and marks a failed one", () => {
    render(
      <StepTrace
        steps={[step({ id: "a", kind: "transcript", target: "Kickoff", status: "running" }), step({ id: "b", kind: "file", target: "plan.md", status: "failed" })]}
        live
      />,
    );
    expect(screen.getByText("Reading the transcript of Kickoff")).toBeInTheDocument();
    const failed = screen.getByText("Opened plan.md").closest("li")!;
    expect(failed).toHaveTextContent("Didn't work");
  });

  it("shows a call refused for a limit as a neutral note, not as something that failed", () => {
    render(<StepTrace steps={[step({ id: "a", kind: "transcript", target: "Kickoff", status: "limit" })]} live />);
    const row = screen.getByText("Read the transcript of Kickoff").closest("li")!;
    expect(row).toHaveTextContent("Limit reached");
    expect(row).not.toHaveTextContent("Didn't work");
    expect(row.className).not.toMatch(/destructive/);
  });

  it("says when what was read is an extract of the transcript, because the meeting has no summary", () => {
    render(<StepTrace steps={[step({ id: "a", kind: "extract", target: "Standup" })]} live />);
    expect(screen.getByText("Read the extract of Standup")).toBeInTheDocument();
  });

  it("closes itself when the answer is finished", () => {
    const { rerender } = render(<StepTrace steps={steps} live />);
    expect(screen.getByRole("button", { name: /5 steps/ })).toHaveAttribute("aria-expanded", "true");
    rerender(<StepTrace steps={steps} live={false} />);
    expect(screen.getByRole("button", { name: /5 steps/ })).toHaveAttribute("aria-expanded", "false");
  });

  it("totals the tokens in the header and explains each kind of model in its help", async () => {
    const { container } = render(<StepTrace steps={steps} live />);
    expect(screen.getByRole("button", { name: /5 steps/ })).toHaveTextContent("6k tokens");
    await userEvent.setup().click(screen.getByRole("button", { name: "About the steps of this answer" }));
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent(/subscription agent reads your meetings and folders itself/);
    expect(tip).toHaveTextContent(/asks NexQ for more/);
    expect(tip).toHaveTextContent(/package built by search/);
    expect(tip.textContent).not.toMatch(/Claude|Gemini|Codex/);
    expectHelpOnEveryControl(container, {});
  });
});
