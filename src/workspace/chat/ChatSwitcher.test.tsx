import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

import { setLanguage } from "../../i18n";
import { formatRelative } from "../../i18n/format";
import type { WorkspaceChat } from "../../lib/types";
import { mockBackend } from "../testUtils";
import { ChatSwitcher } from "./ChatSwitcher";

const HOUR = 3600 * 1000;

function chatOf(id: string, title: string, ageMs: number): WorkspaceChat {
  const at = Date.now() - ageMs;
  return {
    id, workspace_id: "general", title, provider: null, model: null, effort: null, depth: "standard" as WorkspaceChat["depth"],
    include_meetings: false, condensed_upto: null, message_count: 2, created_at: at, updated_at: at,
  };
}

const CHATS = [chatOf("c1", "Budget", 3 * HOUR), chatOf("c2", "Roadmap", 2 * 24 * HOUR)];

beforeEach(() => {
  mockBackend({});
});
afterEach(async () => {
  cleanup();
  await setLanguage("en");
});

// The "3 hours ago" under each chat in the list is formatted for the UI language.
describe("ChatSwitcher relative time", () => {
  async function openList() {
    const user = userEvent.setup();
    render(<ChatSwitcher workspaceId="general" chats={CHATS} chat={CHATS[0]} busyIds={[]} />);
    await user.click(document.querySelector("[aria-haspopup=dialog]") as HTMLElement);
    return screen.getByRole("list");
  }

  it("is in English by default", async () => {
    const list = await openList();
    expect(list).toHaveTextContent("3 hours ago");
    expect(list).toHaveTextContent("2 days ago");
  });

  it("is in German", async () => {
    await setLanguage("de");
    const list = await openList();
    expect(list).toHaveTextContent("vor 3 Stunden");
    expect(list).toHaveTextContent("vorgestern");
    expect(list).not.toHaveTextContent("ago");
  });

  it("is in Japanese", async () => {
    await setLanguage("ja");
    const list = await openList();
    expect(list).toHaveTextContent("3 時間前");
    expect(list).toHaveTextContent("一昨日");
    expect(list).not.toHaveTextContent("ago");
  });

  it("matches the shared formatter for the same moment", () => {
    const now = Date.now();
    expect(formatRelative(now - 3 * HOUR, now, "de")).toBe("vor 3 Stunden");
    expect(formatRelative(now - 3 * HOUR, now, "ja")).toBe("3 時間前");
  });
});
