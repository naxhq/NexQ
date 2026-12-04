import { beforeEach, describe, expect, it, vi } from "vitest";

const tauriInvoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke: tauriInvoke }));

import { BackendError } from "./backendMessage";
import { invoke } from "./invoke";

/** Other code in the window (the logger, the language) calls the same mocked function: only the command under test fails. */
function failWith(command: string, rejection: unknown) {
  tauriInvoke.mockImplementation((cmd: string) => (cmd === command ? Promise.reject(rejection) : Promise.resolve(null)));
}

beforeEach(() => tauriInvoke.mockReset());

describe("invoke", () => {
  it("passes exactly the arguments it was given", async () => {
    tauriInvoke.mockResolvedValue(1);
    await invoke("a_command");
    await invoke("a_command", { x: 1 });
    expect(tauriInvoke.mock.calls).toEqual([["a_command"], ["a_command", { x: 1 }]]);
  });

  it("turns a coded rejection into a BackendError", async () => {
    failWith("start_capture", { code: "audio.alreadyCapturing", params: {}, message: "NexQ is already capturing audio." });
    const err = await invoke("start_capture").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BackendError);
    expect((err as BackendError).code).toBe("audio.alreadyCapturing");
    expect((err as BackendError).message).toBe("NexQ is already capturing audio.");
  });

  it("leaves a plain string rejection a string", async () => {
    failWith("a_command", "Plain failure");
    await expect(invoke("a_command")).rejects.toBe("Plain failure");
  });

  it("gives the English text of an error with an empty code, as a string", async () => {
    failWith("a_command", { code: "", params: {}, message: "Raw failure" });
    await expect(invoke("a_command")).rejects.toBe("Raw failure");
  });
});
