import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VoiceTurn } from "../lib/types";

vi.mock("./useVoiceKeyLabel", () => ({ useVoiceKeyLabel: () => "Ctrl+Alt+Shift+A" }));
vi.mock("./cues", () => ({ playCue: vi.fn() }));
vi.mock("./openSettings", () => ({ openSettingsInLauncher: vi.fn(async () => {}) }));

import { VoiceAsk } from "./VoiceAskWindow";

afterEach(cleanup);

describe("VoiceAsk", () => {
  it("does not show No documents matched when a search was stopped early", () => {
    const turn: VoiceTurn = {
      request_id: "t1",
      question: "What is our budget?",
      spoken: false,
      answer: "",
      sources: [],
      searched: false,
      workspace: "Acme",
      status: "stopped",
      error: null,
      model: "gpt-4o",
    };
    render(<VoiceAsk demo={{ turns: [turn], status: { phase: "idle" } }} />);
    expect(screen.getByText("Stopped.")).toBeInTheDocument();
    expect(screen.queryByText("Nothing in your documents matched.")).toBeNull();
  });
});
