import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getImageSupport = vi.hoisted(() => vi.fn());
vi.mock("./ipc", async (original) => ({
  ...(await original<typeof import("./ipc")>()),
  getImageSupport,
  getApiKey: vi.fn(async () => null),
}));

import { useConfigStore } from "../stores/configStore";
import { imageVision } from "./imageAttachments";
import { watchImageSupport } from "./imageSupport";

let stop = () => {};
beforeEach(() => {
  getImageSupport.mockReset();
  useConfigStore.setState({ _loaded: true, llmProvider: "ollama", llmModel: "a", modelImageSupport: {}, customLlmBaseUrl: "" });
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});
const vision = () => imageVision(useConfigStore.getState());

describe("watchImageSupport", () => {
  it("asks for the chosen model, and again when it changes, once each", async () => {
    getImageSupport.mockImplementation(async (_config: string, model: string) => (model === "a" ? "reads" : "blind"));
    stop = watchImageSupport();
    await vi.waitFor(() => expect(vision()).toBe("reads"));
    expect(JSON.parse(getImageSupport.mock.calls[0][0]).provider_type).toBe("ollama");
    useConfigStore.setState({ llmModel: "b" });
    await vi.waitFor(() => expect(vision()).toBe("blind"));
    useConfigStore.setState({ llmModel: "a" });
    expect(vision()).toBe("reads");
    expect(getImageSupport).toHaveBeenCalledTimes(2);
  });

  it("asks nobody for a provider that has no answer to give, or before the settings are loaded", () => {
    useConfigStore.setState({ llmProvider: "gemini" });
    stop = watchImageSupport();
    useConfigStore.setState({ _loaded: false, llmProvider: "ollama" });
    expect(getImageSupport).not.toHaveBeenCalled();
  });

  it("stays unknown when the server is down, and asks again on focus a minute later", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    getImageSupport.mockRejectedValueOnce(new Error("down")).mockResolvedValue("reads");
    stop = watchImageSupport();
    await vi.waitFor(() => expect(getImageSupport).toHaveBeenCalledTimes(1));
    window.dispatchEvent(new Event("focus"));
    expect(vision()).toBe("unknown");
    vi.setSystemTime(Date.now() + 61_000);
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(vision()).toBe("reads"));
    expect(getImageSupport).toHaveBeenCalledTimes(2);
  });
});
