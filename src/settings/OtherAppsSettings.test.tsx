import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { McpStatus } from "../lib/types";

const ipc = vi.hoisted(() => ({
  getMcpStatus: vi.fn(),
  setMcpAccess: vi.fn(),
  installMcpApp: vi.fn(),
  removeMcpApp: vi.fn(),
}));
vi.mock("../lib/ipc", () => ipc);

import { DATA_FLOW_NOTE, OtherAppsSettings, changeMessage } from "./OtherAppsSettings";
import { useWorkspaceStore } from "../stores/workspaceStore";

function status(over: Partial<McpStatus> = {}): McpStatus {
  return {
    enabled: false,
    workspace_ids: [],
    exe_path: "C:\NexQ\nexq.exe",
    config_json: '{ "mcpServers": {} }',
    apps: [
      { id: "claude_desktop", name: "Claude Desktop", path: "C:\Users\a\AppData\Roaming\Claude\claude_desktop_config.json", file_exists: true, state: "not_installed", method: "file", problem: null },
      { id: "codex", name: "Codex", path: "C:\Users\a\.codex\config.toml", file_exists: true, state: "installed", method: "cli", problem: null },
      { id: "cursor", name: "Cursor", path: "C:\Users\a\.cursor\mcp.json", file_exists: true, state: "not_installed", method: "file", problem: "not valid JSON" },
    ],
    ...over,
  };
}

beforeEach(() => {
  Object.values(ipc).forEach((f) => f.mockReset());
  ipc.getMcpStatus.mockResolvedValue(status());
  ipc.setMcpAccess.mockResolvedValue(undefined);
  useWorkspaceStore.setState({ workspaces: [{ id: "w1", name: "Sales", archived: false } as never] });
});
afterEach(cleanup);

describe("Use NexQ in other AI apps", () => {
  it("starts off, and turning it on saves the setting", async () => {
    render(<OtherAppsSettings />);
    const sw = await screen.findByRole("switch", { name: /Let other AI apps read your meetings/ });
    expect(sw).toHaveAttribute("aria-checked", "false");
    fireEvent.click(sw);
    await waitFor(() => expect(ipc.setMcpAccess).toHaveBeenCalledWith(true, []));
    expect(sw).toHaveAttribute("aria-checked", "true");
  });

  it("offers All workspaces or Only these, and says where the text goes", async () => {
    ipc.getMcpStatus.mockResolvedValue(status({ enabled: true }));
    render(<OtherAppsSettings />);
    expect(await screen.findByRole("radio", { name: "All workspaces" })).toBeChecked();
    expect(screen.getByText(DATA_FLOW_NOTE)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Workspaces other apps can read" })).toBeNull();
  });

  it("Only these starts with a workspace picked, never with none", async () => {
    ipc.getMcpStatus.mockResolvedValue(status({ enabled: true }));
    render(<OtherAppsSettings />);
    fireEvent.click(await screen.findByRole("radio", { name: "Only these" }));
    await waitFor(() => expect(ipc.setMcpAccess).toHaveBeenCalledWith(true, ["w1"]));
    expect(await screen.findByRole("button", { name: "Sales" })).toHaveAttribute("aria-pressed", "true");
  });

  it("the last picked workspace cannot be unpicked, so access never widens by accident", async () => {
    ipc.getMcpStatus.mockResolvedValue(status({ enabled: true, workspace_ids: ["w1"] }));
    render(<OtherAppsSettings />);
    const chip = await screen.findByRole("button", { name: "Sales" });
    fireEvent.click(chip);
    expect(ipc.setMcpAccess).not.toHaveBeenCalled();
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(chip).toHaveAttribute("aria-disabled", "true");
  });

  it("with two picked, one can be unpicked; All workspaces is the way back to everything", async () => {
    useWorkspaceStore.setState({
      workspaces: [{ id: "w1", name: "Sales", archived: false } as never, { id: "w2", name: "Ops", archived: false } as never],
    });
    ipc.getMcpStatus.mockResolvedValue(status({ enabled: true, workspace_ids: ["w1", "w2"] }));
    render(<OtherAppsSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Ops" }));
    await waitFor(() => expect(ipc.setMcpAccess).toHaveBeenCalledWith(true, ["w1"]));
    fireEvent.click(screen.getByRole("radio", { name: "All workspaces" }));
    await waitFor(() => expect(ipc.setMcpAccess).toHaveBeenLastCalledWith(true, []));
  });

  it("does not repeat the page heading", async () => {
    render(<OtherAppsSettings />);
    await screen.findByRole("switch", { name: /Let other AI apps read your meetings/ });
    expect(screen.queryByRole("heading", { name: "Use NexQ in other AI apps" })).toBeNull();
  });

  it("shows the file first and changes nothing until Add NexQ is pressed", async () => {
    ipc.installMcpApp.mockResolvedValue({ changed: true, path: "x", backup: "x.nexq-backup-1", method: "file" });
    render(<OtherAppsSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Add to Claude Desktop" }));
    expect(ipc.installMcpApp).not.toHaveBeenCalled();
    const confirm = screen.getByRole("group", { name: "Confirm for Claude Desktop" });
    expect(confirm).toHaveTextContent("claude_desktop_config.json");
    fireEvent.click(screen.getByRole("button", { name: "Add NexQ" }));
    await waitFor(() => expect(ipc.installMcpApp).toHaveBeenCalledWith("claude_desktop"));
    expect(await screen.findByText(/Added NexQ to Claude Desktop/)).toBeInTheDocument();
  });

  it("Cancel closes the confirmation without calling anything", async () => {
    render(<OtherAppsSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Add to Claude Desktop" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group", { name: "Confirm for Claude Desktop" })).toBeNull();
    expect(ipc.installMcpApp).not.toHaveBeenCalled();
  });

  it("shows the installed state and removes after confirming", async () => {
    ipc.removeMcpApp.mockResolvedValue({ changed: true, path: "x", backup: null, method: "cli" });
    render(<OtherAppsSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove from Codex" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove NexQ" }));
    await waitFor(() => expect(ipc.removeMcpApp).toHaveBeenCalledWith("codex"));
  });

  it("an unreadable file shows why and offers no button", async () => {
    render(<OtherAppsSettings />);
    expect(await screen.findByText("not valid JSON")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to Cursor" })).toBeDisabled();
  });

  it("an error from the install is shown with the way out", async () => {
    ipc.installMcpApp.mockRejectedValue("Claude Desktop can't be changed safely");
    render(<OtherAppsSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Add to Claude Desktop" }));
    fireEvent.click(screen.getByRole("button", { name: "Add NexQ" }));
    expect(await screen.findByText(/copy the config below/)).toBeInTheDocument();
  });

  it("describes what was done", () => {
    expect(changeMessage("Cursor", "add", { changed: false, path: "p", backup: null, method: "file" })).toBe("Cursor already has NexQ.");
    expect(changeMessage("Cursor", "remove", { changed: true, path: "p", backup: "b", method: "file" })).toContain("saved next to it as b");
  });
});
