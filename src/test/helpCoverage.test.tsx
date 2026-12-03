import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Segmented, SettingRow, Switch, Tooltip } from "../ui";
import { controlsWithoutHelp, expectHelpOnEveryControl } from "./helpCoverage";

afterEach(cleanup);

describe("expectHelpOnEveryControl", () => {
  it("passes for controls inside a SettingRow or under a Tooltip", () => {
    const { container } = render(
      <div>
        <SettingRow label="Echo" help={{ body: "Removes echo." }}>
          <Switch checked onChange={() => {}} aria-label="Echo" />
        </SettingRow>
        <SettingRow label="Mode" help={{ body: "How it works." }}>
          <Segmented label="Mode" value="a" onChange={() => {}} options={[{ value: "a", label: "A" }, { value: "b", label: "B" }]} />
        </SettingRow>
        <Tooltip content="Start the meeting (Ctrl+M)">
          <button type="button">Start</button>
        </Tooltip>
      </div>,
    );
    expectHelpOnEveryControl(container);
  });

  it("names every control that has no help, and honours the allowlist", () => {
    const { container } = render(
      <div>
        <button type="button">Bare button</button>
        <input aria-label="Bare field" />
        <button type="button">Close</button>
      </div>,
    );
    expect(controlsWithoutHelp(container)).toEqual(['button "Bare button"', 'input "Bare field"','button "Close"']);
    expect(controlsWithoutHelp(container, { allow: ["Close", /^Bare/] })).toEqual([]);
    expect(() => expectHelpOnEveryControl(container)).toThrow(/Controls without help/);
  });

  it("ignores hidden controls", () => {
    const { container } = render(
      <div aria-hidden="true">
        <button type="button">Hidden</button>
      </div>,
    );
    expectHelpOnEveryControl(container);
  });
});
