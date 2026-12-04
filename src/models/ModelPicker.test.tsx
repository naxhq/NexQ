import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ModelPicker } from "./ModelPicker";

vi.mock("./catalog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./catalog")>()),
  useModelCatalog: () => [],
}));

describe("ModelPicker filter box", () => {
  it("is named by one whole sentence of its own, not by the button's label cut into it", async () => {
    render(
      <ModelPicker value={null} onPick={() => {}} label="Modell wählen">
        <span>pick</span>
      </ModelPicker>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Modell wählen" }));
    const filter = await screen.findByRole("combobox");
    // The button label keeps its capitals and is never lowercased into a sentence.
    expect(filter.getAttribute("aria-label")).toBe("Filter models");
    expect(filter.getAttribute("aria-label")).not.toMatch(/modell/i);
  });
});
