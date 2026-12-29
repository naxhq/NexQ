import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useStreamStore } from "../stores/streamStore";
import { generateAssist } from "../lib/ipc";
import { runUserAction } from "../lib/userAction";
import type { Meeting } from "../lib/types";
import { AssistModelPicker } from "./AssistModelPicker";

vi.mock("../lib/ipc", async (load) => ({
  ...(await load<typeof import("../lib/ipc")>()), generateAssist: vi.fn(async () => {}),
}));

const original = useConfigStore.getState();
const model = (value: string) => ({
  value, display_name: value, resolved_model: value, description: "",
  supports_effort: true, effort_levels: ["low", "high"], default_effort: "low",
});

function setup() {
  useMeetingStore.getState().setActiveMeeting({ id: "live" } as Meeting);
  useConfigStore.setState({
    llmProvider: "codex_cli",
    cliAgentConfigs: { ...original.cliAgentConfigs, codex_cli: {
      ...original.cliAgentConfigs.codex_cli, fast_model: "First", fast_effort: "low",
    } },
    cliAgentModels: { ...original.cliAgentModels, codex_cli: [model("First"), model("Second")] },
  });
  render(<AssistModelPicker meetingId="live" />);
  fireEvent.click(screen.getByRole("button", { name: /Model for Assist/ }));
  fireEvent.click(screen.getByRole("button", { name: "Second" }));
}

afterEach(() => {
  cleanup();
  useMeetingStore.getState().setActiveMeeting(null);
  useConfigStore.setState(original);
  useStreamStore.getState().resetForMeeting();
  vi.clearAllMocks();
});

describe("meeting Assist model", () => {
  it("sends the selection for Assist only and leaves the saved model intact", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /high/i }));
    await runUserAction("Assist", "Question?", { requestId: "automatic" });
    expect(generateAssist).toHaveBeenCalledWith("Assist", "Question?", expect.objectContaining({
      assistModel: { provider: "codex_cli", selected: "Second", effort: "high", pinnedRevision: "Second", meetingId: "live" },
    }));
    await runUserAction("Recap");
    expect(vi.mocked(generateAssist).mock.calls[1][2]).not.toHaveProperty("assistModel");
    expect(useConfigStore.getState().cliAgentConfigs.codex_cli.fast_model).toBe("First");
    act(() => useMeetingStore.getState().setActiveMeeting({ id: "next" } as Meeting));
    expect(useMeetingStore.getState().assistModel).toBeNull();
  });

  it("refuses a missing model and drops the pin on a provider switch", async () => {
    setup();
    act(() => useConfigStore.setState({ cliAgentModels: { ...original.cliAgentModels, codex_cli: [model("First")] } }));
    await expect(runUserAction("Assist")).rejects.toThrow(/no longer available/);
    expect(generateAssist).not.toHaveBeenCalled();
    act(() => useConfigStore.setState({ llmProvider: "claude_cli" }));
    expect(useMeetingStore.getState().assistModel).toBeNull();
  });
});
