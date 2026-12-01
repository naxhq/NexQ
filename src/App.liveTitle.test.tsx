import { cleanup, render } from "@testing-library/react";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/event", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tauri-apps/api/event")>()),
  listen: () => Promise.resolve(() => {}),
  emit: () => Promise.resolve(),
}));

const useLiveMeetingTitle = vi.hoisted(() => vi.fn());
vi.mock("./hooks/useLiveMeetingTitle", () => ({ useLiveMeetingTitle }));

import App from "./App";

beforeAll(() => {
  mockWindows("launcher");
  mockIPC((cmd, args) => {
    if (cmd === "plugin:store|load") return 1;
    if (cmd === "plugin:store|get") {
      const { key } = args as { key: string };
      return key === "firstRunCompleted" ? [true, true] : [null, false];
    }
    if (cmd === "list_meetings") return "[]";
    if (cmd === "get_rag_status" || cmd === "get_token_budget") return "null";
    return [];
  }, { shouldMockEvents: true });
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  Element.prototype.scrollTo = () => {};
});

afterEach(() => cleanup());

describe("live AI titles", () => {
  it("are mounted in the launcher window", async () => {
    render(<App />);
    await vi.waitFor(() => expect(useLiveMeetingTitle).toHaveBeenCalledWith(true));
  });
});
