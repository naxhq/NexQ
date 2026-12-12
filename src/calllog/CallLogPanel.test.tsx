import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));

import { CallLogPanel } from "./CallLogPanel";
import { useCallLogStore } from "../stores/callLogStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useAgentStore } from "../stores/agentStore";
import { useConfigStore } from "../stores/configStore";
import { EMPTY_USAGE } from "../lib/agentUsage";
import type { AgentSessionStatus, CliAgentStatus, LogEntry } from "../lib/types";

const SESSION: AgentSessionStatus = {
  scope: "live",
  meeting_id: "m1",
  tier: "fast",
  state: "ready",
  model: "gpt-6-sol",
  detail: null,
  error_kind: null,
  with_sources: false,
  sources_notice: null,
  usage: { ...EMPTY_USAGE, requests: 2, input_tokens: 10, output_tokens: 5, cost_usd: 0.5 },
};

const API_BILLED_CLAUDE: CliAgentStatus = {
  kind: "claude_cli",
  installed: true,
  binary_path: "claude.exe",
  version: "2.1.0",
  auth: { logged_in: true, auth_method: "api_key", subscription_type: null, email: null, login: "api_billed" },
  npm_only: false, required_version: null,
};

function measuredCall(id: string, latencyMs: number, firstTokenAt: number | null): LogEntry {
  return {
    id, latencyMs, firstTokenAt, timestamp: 1000, startedAt: 1000, completedAt: 1000 + latencyMs,
    mode: "Assist", provider: "Custom", model: "synthetic", status: "complete", totalTokens: null,
    usage: null, sessionKey: null, temperature: null, responseContent: "", responseContentClean: "",
    actualSystemPrompt: "", actualUserPrompt: "", includeTranscript: false, includeRag: false,
    includeInstructions: false, includeQuestion: false, ragQuery: null, ragChunks: [],
    ragChunksFiltered: 0, ragTotalCandidates: 0, transcriptWindowSeconds: null,
    transcriptSegmentsCount: null, transcriptSegmentsTotal: null, snapshotTranscript: "",
    snapshotContext: "", reconstructedSystemPrompt: "", errorMessage: null,
  };
}

describe("CallLogPanel agent usage line", () => {
  beforeEach(() => {
    useCallLogStore.setState({ isOpen: true });
    useMeetingStore.setState({ activeMeeting: { id: "m1" } as never });
    useAgentStore.setState({ sessions: { k: SESSION }, statuses: { claude_cli: API_BILLED_CLAUDE } });
  });
  afterEach(() => cleanup());

  it("names the active CLI agent", () => {
    useConfigStore.setState({ llmProvider: "codex_cli" });
    render(<CallLogPanel />);
    const line = screen.getByTestId("claude-usage");
    expect(line).toHaveTextContent("Codex");
    expect(line).toHaveTextContent("included in your subscription");
  });

  it("stays neutral and makes no billing claim once an API provider is active", () => {
    useConfigStore.setState({ llmProvider: "openai" });
    render(<CallLogPanel />);
    const line = screen.getByTestId("claude-usage");
    expect(line).toHaveTextContent("Subscription AI");
    expect(line).not.toHaveTextContent("Claude");
    expect(line).not.toHaveTextContent("billed to your API account");
    expect(line).not.toHaveTextContent("included in your subscription");
    expect(line).toHaveTextContent("≈ $0.50 estimate");
  });
});

describe("CallLogPanel latency percentiles", () => {
  beforeEach(() => {
    useCallLogStore.setState({ isOpen: true, entries: [], activeFilter: "all" });
    useMeetingStore.setState({ activeMeeting: null });
  });
  afterEach(() => {
    cleanup();
    useCallLogStore.setState({ entries: [] });
  });

  const tileOf = (text: string) => screen.getByText(text).closest("[data-has-tooltip]") as HTMLElement;

  it("shows the P95 beside each average in the one stats row", () => {
    useCallLogStore.setState({ entries: [measuredCall("first", 600, 1100), measuredCall("second", 800, null)] });
    render(<CallLogPanel />);

    const row = screen.getByTestId("call-log-stats");
    expect(within(row).getByText("700 ms")).toBeVisible();
    expect(within(row).getByText("p95 800 ms")).toBeVisible();
    expect(within(row).getByText("100 ms")).toBeVisible();
    expect(within(row).getByText("p95 100 ms")).toBeVisible();
    expect(screen.queryByText(/samples/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/P50|Response P95|First word P95/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^About / })).not.toBeInTheDocument();
  });

  it("lists average, P50, P95 and the call count on hover, with the small-sample note under 20 calls", async () => {
    const user = userEvent.setup();
    useCallLogStore.setState({ entries: [measuredCall("first", 600, 1100), measuredCall("second", 800, null)] });
    render(<CallLogPanel />);

    await user.hover(tileOf("p95 100 ms"));
    let tip = await screen.findByRole("tooltip");
    expect(within(tip).getByText("Average 100 ms · P50 100 ms · P95 100 ms")).toBeVisible();
    expect(within(tip).getByText("From 1 call")).toBeVisible();
    expect(within(tip).getByText(/with fewer than 20 calls, P95 is the slowest call/i)).toBeVisible();
    await user.unhover(tileOf("p95 100 ms"));
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());

    await user.hover(tileOf("p95 800 ms"));
    tip = await screen.findByRole("tooltip");
    expect(within(tip).getByText("Average 700 ms · P95 800 ms")).toBeVisible();
    expect(within(tip).getByText("From 2 calls")).toBeVisible();
  });

  it("explains P95 normally once there are 20 calls, and the tile takes keyboard focus", async () => {
    const user = userEvent.setup();
    useCallLogStore.setState({
      entries: Array.from({ length: 20 }, (_, i) => measuredCall(`c${i}`, (i + 1) * 100, null)),
    });
    render(<CallLogPanel />);

    const tile = tileOf("p95 1.9 s");
    expect(tile).toHaveAttribute("tabindex", "0");
    tile.focus();
    const tip = await screen.findByRole("tooltip");
    expect(within(tip).getByText("From 20 calls")).toBeVisible();
    expect(within(tip).getByText(/95% of calls were this fast or faster/i)).toBeVisible();
    expect(within(tip).queryByText(/fewer than 20/i)).not.toBeInTheDocument();
  });

  it("shows no P95 and no hover help before any timing is available", () => {
    useCallLogStore.setState({ entries: [{ ...measuredCall("open", 0, null), status: "streaming" as const, latencyMs: null }] });
    render(<CallLogPanel />);
    expect(screen.queryByText(/p95/i)).not.toBeInTheDocument();
    expect(document.querySelector('[data-has-tooltip][tabindex="0"]')).toBeNull();
  });
});
