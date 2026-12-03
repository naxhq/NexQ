// Every control on the Personal Sources tab (and its dialogs) has hover help. No allowlist.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { McpServer, PersonalSourcesConfig } from "../lib/types";

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));

const ipc = vi.hoisted(() => ({
  inspectNotesFolder: vi.fn(),
  checkMcpServer: vi.fn(),
  deleteMcpSecrets: vi.fn(),
  listClaudeCodeMcpServers: vi.fn(),
  classifySecretNames: vi.fn(),
}));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/ipc")>()),
  inspectNotesFolder: (...a: unknown[]) => ipc.inspectNotesFolder(...a),
  checkMcpServer: (...a: unknown[]) => ipc.checkMcpServer(...a),
  deleteMcpSecrets: (...a: unknown[]) => ipc.deleteMcpSecrets(...a),
  listClaudeCodeMcpServers: (...a: unknown[]) => ipc.listClaudeCodeMcpServers(...a),
  classifySecretNames: (...a: unknown[]) => ipc.classifySecretNames(...a),
}));

import { PersonalSourcesEditor } from "./PersonalSourcesEditor";
import { McpPermissionNotice } from "./McpPermissionNotice";
import { SourcesGuideModal } from "./SourcesGuideModal";
import { useConfigStore } from "../stores/configStore";
import { DEFAULT_SOURCES_CONFIG, useSourcesStore } from "../stores/sourcesStore";
import { expectHelpOnEveryControl } from "../test/helpCoverage";

const server: McpServer = {
  id: "s1",
  key: "mira",
  label: "Mira",
  transport: { type: "stdio", command: "node", args: ["m.js"] },
  enabled: true,
  env: [],
  tools: [
    { name: "person_brief", full_name: "mcp__mira__person_brief", allowed: true },
    { name: "add_task", full_name: "mcp__mira__add_task", allowed: false },
  ],
  last_check: { ok: true, tool_count: 2, error: null, checked_at_ms: 1 },
  needs_sign_in: false,
};

const config: PersonalSourcesConfig = {
  ...DEFAULT_SOURCES_CONFIG,
  mcp_notice_seen: true,
  notes_folders: [{ id: "f1", label: "Vault", path: "D:\Vault", enabled: true }],
  mcp_servers: [server],
};

beforeEach(() => {
  ipc.inspectNotesFolder.mockResolvedValue({ exists: true, md_count: 12, truncated: false, problem: null });
  ipc.listClaudeCodeMcpServers.mockResolvedValue([
    { name: "notes", summary: "node notes.js", unsupported: null, needs_sign_in: false },
    { name: "legacy", summary: "sse", unsupported: "Not supported", needs_sign_in: false },
  ]);
  ipc.classifySecretNames.mockResolvedValue([true]);
  useConfigStore.setState({ llmProvider: "claude_cli" });
  useSourcesStore.setState({ config });
});
afterEach(cleanup);

describe("Personal sources help coverage", () => {
  it("the tab: groups, folder card, server card with its tool list", async () => {
    const { container } = render(<PersonalSourcesEditor variant="full" />);
    await screen.findByText("12 notes");
    fireEvent.click(screen.getByText("1 of 2 tools allowed").closest("button")!);
    expectHelpOnEveryControl(container);
  });

  it("the folder card while it asks to confirm a removal", async () => {
    const { container } = render(<PersonalSourcesEditor variant="full" />);
    await screen.findByText("12 notes");
    fireEvent.click(screen.getByRole("button", { name: "Remove Vault" }));
    expectHelpOnEveryControl(container);
  });

  it.each([
    ["Paste JSON", null],
    ["Form", "Form"],
    ["Import from Claude Code", "Import from Claude Code"],
  ])("the Add server dialog, %s tab", async (_name, tab) => {
    render(<PersonalSourcesEditor variant="full" />);
    fireEvent.click(screen.getByRole("button", { name: /add server/i }));
    const dialog = await screen.findByRole("dialog");
    if (tab) fireEvent.click(screen.getByRole("tab", { name: tab }));
    if (tab === "Form") {
      fireEvent.click(screen.getByRole("button", { name: "Add variable" }));
      fireEvent.click(screen.getByRole("radio", { name: "URL" }));
      fireEvent.click(screen.getByRole("button", { name: "Add header" }));
    }
    if (tab === "Import from Claude Code") await screen.findByLabelText("notes");
    expectHelpOnEveryControl(dialog);
  });

  it("the Edit dialog and the guide and notice dialogs", async () => {
    const { unmount } = render(<PersonalSourcesEditor variant="full" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Mira" }));
    expectHelpOnEveryControl(await screen.findByRole("dialog"));
    unmount();

    const guide = render(<SourcesGuideModal kind="tools" onClose={() => {}} />);
    expectHelpOnEveryControl(screen.getByRole("dialog"));
    guide.unmount();

    render(<McpPermissionNotice onDismiss={() => {}} />);
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    expectHelpOnEveryControl(screen.getByRole("dialog"));
    expect(document.body.querySelectorAll("[title]")).toHaveLength(0);
  });
});
