// Help coverage for tests: every control a person can use on a screen has help, so no setting
// is a mystery. "Help" is one of:
//   - a SettingRow (its row has a HelpTip), or any ancestor marked [data-help-row] with a HelpTip in it
//   - a Tooltip around the control (Tooltip marks it with data-has-tooltip)
//   - the control is itself a HelpTip button
// A control that really needs none (a tab, a close button) goes in `allow`, by name, with a reason.
//
//   render(<GeneralSettings />);
//   expectHelpOnEveryControl(container, { allow: [/^Close$/] });

import { expect } from "vitest";
import { accessibleName } from "./a11yNames";

export interface HelpCoverageOptions {
  /** Controls that need no help: matched against the accessible name (string = exact). */
  allow?: ReadonlyArray<string | RegExp>;
  /** Extra CSS selector for controls to skip (for example a third-party editor). */
  ignore?: string;
}

const CONTROLS = [
  "button",
  "a[href]",
  "input:not([type=hidden])",
  "select",
  "textarea",
  '[role="switch"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="combobox"]',
  '[role="slider"]',
  '[role="spinbutton"]',
  '[role="textbox"]',
  '[role="searchbox"]',
].join(",");

function hidden(el: Element): boolean {
  for (let n: Element | null = el; n; n = n.parentElement) {
    if (n.hasAttribute("hidden") || n.getAttribute("aria-hidden") === "true") return true;
  }
  return false;
}

function hasHelp(el: Element): boolean {
  if (el.hasAttribute("data-helptip")) return true; // it is the help
  if (el.closest("[data-has-tooltip]")) return true;
  if (el.closest('[role="tooltip"]')) return true; // inside a bubble
  const row = el.closest("[data-help-row]");
  return !!row?.querySelector("[data-helptip]");
}

/** Short description of a control, for the failure message. */
function describe(el: Element): string {
  const role = el.getAttribute("role") ?? el.tagName.toLowerCase();
  const name = accessibleName(el) || "(no name)";
  return `${role} "${name}"`;
}

/** The controls under `root` that have no help and are not allowed. */
export function controlsWithoutHelp(root: ParentNode, opts: HelpCoverageOptions = {}): string[] {
  const allow = opts.allow ?? [];
  const missing: string[] = [];
  for (const el of root.querySelectorAll(CONTROLS)) {
    if (hidden(el) || hasHelp(el)) continue;
    if (opts.ignore && el.matches(opts.ignore)) continue;
    const name = accessibleName(el);
    if (allow.some((a) => (typeof a === "string" ? a === name : a.test(name)))) continue;
    missing.push(describe(el));
  }
  return missing;
}

/** Fails, listing every control without help. */
export function expectHelpOnEveryControl(root: ParentNode, opts: HelpCoverageOptions = {}): void {
  const missing = controlsWithoutHelp(root, opts);
  expect(missing, `Controls without help:\n  ${missing.join("\n  ")}`).toEqual([]);
}
