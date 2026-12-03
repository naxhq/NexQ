// A minimal axe check for tests (axe-core directly; no jest-axe / vitest-axe wrapper needed).
// jsdom has no layout or paint, so colour contrast cannot be judged here (it is covered by
// src/lib/contrast.test.ts on the theme tokens) and the page-level "region" rule does not apply.

import axe from "axe-core";
import { expect } from "vitest";

export async function axeViolations(root: Element): Promise<string[]> {
  const result = await axe.run(root, {
    rules: {
      "color-contrast": { enabled: false },
      region: { enabled: false },
    },
  });
  return result.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.help}\n    ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 120)).join("\n    ")}`,
  );
}

export async function expectNoAxeViolations(root: Element): Promise<void> {
  const found = await axeViolations(root);
  expect(found, `axe found:\n${found.join("\n")}`).toEqual([]);
}
