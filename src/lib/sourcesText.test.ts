import { beforeAll, describe, expect, it } from "vitest";
import { loadNamespaces } from "../i18n";
import { checkErrorText, codedText, localizedActivity } from "./sourcesText";

beforeAll(async () => {
  await loadNamespaces(["backend"]);
});

describe("codedText", () => {
  it("translates a code with its values and keeps a plain English sentence as it is", () => {
    expect(codedText("sources.driveNotAFolder", null, "x")).toBe(
      "A whole drive can't be a notes folder. Choose the folder that holds your notes.",
    );
    expect(codedText("sources.serverUsesSse", { name: "old" }, "x")).toBe('Server "old" uses SSE, which is not supported yet.');
    expect(codedText(null, null, "Plain English")).toBe("Plain English");
    expect(codedText(undefined, null, null)).toBeNull();
  });
});

describe("checkErrorText", () => {
  it("gives the reason, then what a look at the server alone found", () => {
    expect(
      checkErrorText({
        error: "The server failed to start. Check its command, arguments and sign-in values. It stopped right away (exit code 3), without saying why.",
        error_code: "mcpCheck.failedToStart",
        error_params: null,
        cause_code: "mcpCheck.stoppedSilentlyCode",
        cause_params: { exitCode: 3 },
      }),
    ).toBe("The server failed to start. Check its command, arguments and sign-in values. It stopped right away (exit code 3), without saying why.");
  });

  it("shows the saved English text of a status from an older version, and nothing when the Check did not fail", () => {
    expect(checkErrorText({ error: "The server failed to start.", error_code: null, error_params: null, cause_code: null, cause_params: null })).toBe(
      "The server failed to start.",
    );
    expect(checkErrorText({ error: null })).toBeNull();
    expect(checkErrorText(null)).toBeNull();
  });
});

describe("localizedActivity", () => {
  it("puts the text of a coded line in the user's language and leaves a line of names alone", () => {
    const line = { kind: "notes" as const, label: "x", chip: null, code: "sources.activitySearching", params: { pattern: "budget" } };
    expect(localizedActivity(line).label).toBe("Searching notes for 'budget'");
    const names = { kind: "tool" as const, label: "Mira: tasks", chip: null };
    expect(localizedActivity(names)).toBe(names);
  });
});
