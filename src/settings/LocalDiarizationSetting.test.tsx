import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const status = vi.hoisted(() => ({
  value: { engine: "diarization", model_id: "campplus", display_name: "Speaker model", size_bytes: 29_596_979, downloaded: false },
}));
const invoke = vi.hoisted(() => vi.fn(async (cmd: string, _args?: unknown): Promise<unknown> => {
  if (cmd === "get_speaker_model_status") return status.value;
  return null;
}));
const listeners = vi.hoisted(() => ({ progress: null as ((e: { payload: unknown }) => void) | null }));

vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string, args?: unknown) => invoke(cmd, args) }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (_name: string, cb: (e: { payload: unknown }) => void) => {
    listeners.progress = cb;
    return () => {};
  },
}));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));

import { LocalDiarizationSetting } from "./LocalDiarizationSetting";
import { useConfigStore } from "../stores/configStore";

const progress = (state: string, percent = 0) => ({
  payload: { engine: "diarization", model_id: "campplus", downloaded_bytes: 0, total_bytes: 0, percent, status: state },
});

beforeEach(() => {
  status.value = { ...status.value, downloaded: false };
  invoke.mockClear();
  listeners.progress = null;
  useConfigStore.setState({ localDiarization: false, speakerModelReady: false });
});
afterEach(cleanup);

it("is off by default and says what it does", async () => {
  render(<LocalDiarizationSetting />);
  const toggle = screen.getByRole("switch", { name: "Tell speakers apart on this PC" });
  expect(toggle).toHaveAttribute("aria-checked", "false");
  expect(screen.getByText(/Nothing is uploaded/)).toBeInTheDocument();
  expect(screen.queryByRole("status")).toBeNull();
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("get_speaker_model_status", undefined));
});

it("turning it on downloads the speaker model and tells the backend", async () => {
  const user = userEvent.setup();
  render(<LocalDiarizationSetting />);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("get_speaker_model_status", undefined));
  await waitFor(() => expect(screen.getByRole("switch")).toBeEnabled());
  await user.click(screen.getByRole("switch", { name: "Tell speakers apart on this PC" }));
  expect(useConfigStore.getState().localDiarization).toBe(true);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("download_local_stt_model", { engine: "diarization", modelId: "campplus" }));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("set_local_diarization", { enabled: true }));
  expect(screen.getByRole("status")).toHaveTextContent("30 MB");
});

it("does not download again when the model is already there", async () => {
  status.value = { ...status.value, downloaded: true };
  const user = userEvent.setup();
  render(<LocalDiarizationSetting />);
  await waitFor(() => expect(useConfigStore.getState().speakerModelReady).toBe(true));
  await user.click(screen.getByRole("switch", { name: "Tell speakers apart on this PC" }));
  expect(invoke).not.toHaveBeenCalledWith("download_local_stt_model", expect.anything());
  expect(await screen.findByRole("status")).toHaveTextContent("Speaker model ready");
});

it("shows the download's progress and refreshes when it completes", async () => {
  useConfigStore.setState({ localDiarization: true });
  render(<LocalDiarizationSetting />);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("get_speaker_model_status", undefined));
  await waitFor(() => expect(listeners.progress).not.toBeNull());
  act(() => listeners.progress!(progress("downloading", 42)));
  expect(await screen.findByRole("status")).toHaveTextContent("42%");
  status.value = { ...status.value, downloaded: true };
  act(() => listeners.progress!(progress("complete", 100)));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Speaker model ready"));
  expect(useConfigStore.getState().speakerModelReady).toBe(true);
});

it("offers a retry when the download fails", async () => {
  useConfigStore.setState({ localDiarization: true });
  render(<LocalDiarizationSetting />);
  await waitFor(() => expect(listeners.progress).not.toBeNull());
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("get_speaker_model_status", undefined));
  act(() => listeners.progress!(progress("error")));
  expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
});
