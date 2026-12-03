import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { axeViolations } from "./axe";

afterEach(cleanup);

describe("axe helper", () => {
  it("catches a button with no name and an image with no alt", async () => {
    const { container } = render(
      <div>
        <button type="button" />
        <img src="x.png" />
      </div>,
    );
    const found = (await axeViolations(container)).join("\n");
    expect(found).toMatch(/button-name/);
    expect(found).toMatch(/image-alt/);
  });

  it("passes clean markup", async () => {
    const { container } = render(<button type="button">Save</button>);
    expect(await axeViolations(container)).toEqual([]);
  });
});
