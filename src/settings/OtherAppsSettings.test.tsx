import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { McpStatus } from "../lib/types";
import i18n from "../i18n";
import { expectHelpOnEveryControl } from "../test/helpCoverage";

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
      { id: "claude_desktop", name: "Claude Desktop", path: "C:\Users\a\AppData\Roaming\Claude\claude_desktop_config.json", file_exists: true, state: "not_installed", method: "file", problem: null, problem_kind: null, app_running: false },
      { id: "codex", name: "Codex", path: "C:\Users\a\.codex\config.toml", file_exists: true, state: "installed", method: "cli", problem: null, problem_kind: null, app_running: false },
      { id: "cursor", name: "Cursor", path: "C:\Users\a\.cursor\mcp.json", file_exists: true, state: "not_installed", method: "file", problem: "not valid JSON", problem_kind: "unparseable", app_running: false },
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

  it("the last picked workspace explains itself in the app's tooltip, not a native title, and by keyboard", async () => {
    ipc.getMcpStatus.mockResolvedValue(status({ enabled: true, workspace_ids: ["w1"] }));
    render(<OtherAppsSettings />);
    const chip = await screen.findByRole("button", { name: "Sales" });
    expect(chip).not.toHaveAttribute("title");
    for (let i = 0; i < 12 && document.activeElement !== chip; i++) await userEvent.tab();
    expect(chip).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Pick another first, or choose All workspaces");
  });

  it("the Store build of Claude Desktop gets calm guidance and a Copy config button in its own row", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const storeProblem = "Claude Desktop from the Microsoft Store keeps its settings in a private folder. Copy the config and add it yourself.";
    const s = status();
    s.apps[0] = { ...s.apps[0], problem: storeProblem, problem_kind: "store_unknown" };
    ipc.getMcpStatus.mockResolvedValue(s);
    render(<OtherAppsSettings />);
    const guidance = await screen.findByText(storeProblem);
    expect(guidance).not.toHaveClass("text-destructive");
    expect(guidance).toHaveAttribute("role", "status");
    fireEvent.click(screen.getByRole("button", { name: "Copy config for Claude Desktop" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(s.config_json));
    // A real file problem stays an alert.
    expect(screen.getByText("not valid JSON")).toHaveAttribute("role", "alert");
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
    const t = i18n.getFixedT("en", "connect");
    expect(changeMessage(t, "Cursor", "add",{ changed: false, path: "p", backup: null, method: "file" })).toBe("Cursor already has NexQ.");
    expect(changeMessage(t, "Cursor", "remove",{ changed: true, path: "p", backup: "b", method: "file" })).toContain("saved next to it as b");
  });

  it("is called Connect AI apps and says what it is for", async () => {
    render(<OtherAppsSettings />);
    expect(await screen.findByText("Let Claude, Cursor, Codex and others read your meetings")).toBeInTheDocument();
  });

  it("asks to quit Claude Desktop, tray too, only when it is running", async () => {
    const running = status();
    running.apps[0] = { ...running.apps[0], app_running: true };
    ipc.getMcpStatus.mockResolvedValue(running);
    render(<OtherAppsSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Add to Claude Desktop" }));
    expect(screen.getByRole("group", { name: "Confirm for Claude Desktop" })).toHaveTextContent("Quit Claude Desktop (tray too), then open it again.");
    cleanup();

    ipc.getMcpStatus.mockResolvedValue(status());
    render(<OtherAppsSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Add to Claude Desktop" }));
    expect(screen.getByRole("group", { name: "Confirm for Claude Desktop" })).not.toHaveTextContent("Quit Claude Desktop");
  });

  it("keeps a plain-looking problem as an alert when the kind is not store_unknown, whatever the words say", async () => {
    const s = status();
    s.apps[0] = { ...s.apps[0], problem: "Something about the Microsoft Store", problem_kind: "unparseable" };
    ipc.getMcpStatus.mockResolvedValue(s);
    render(<OtherAppsSettings />);
    expect(await screen.findByText("Something about the Microsoft Store")).toHaveAttribute("role", "alert");
  });

  it("every control has hover help, with the confirm step and a problem row open", async () => {
    ipc.getMcpStatus.mockResolvedValue(status({ enabled: true, workspace_ids: ["w1"] }));
    const { container } = render(<OtherAppsSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Add to Claude Desktop" }));
    expectHelpOnEveryControl(container);
  });
});
