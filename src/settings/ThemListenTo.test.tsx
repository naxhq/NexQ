// Regression tests for the owner's report: "One app as Them: the type selection doesn't appear, when I change the
// Them source it suddenly appears, and selecting an app doesn't change what Them listens to."
// Root cause and the fix: .agent-logs/hex-parity/verify/them-source.md
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioApp, AudioDeviceList, MeetingAudioConfig, PartyAudioConfig, ThemSourceStatus } from "../lib/types";

const ipc = vi.hoisted(() => ({
  support: { supported: true, reason: null } as { supported: boolean; reason: string | null },
  apps: [] as unknown[],
  setThemAudioSource: vi.fn(async (..._args: unknown[]) => {}),
}));

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => null) }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
vi.mock("../lib/ipc", () => ({
  getPerAppSupport: async () => ipc.support,
  listAudioApps: async () => ipc.apps,
  getThemSourceStatus: async () => null,
  setThemAudioSource: (...args: unknown[]) => ipc.setThemAudioSource(...args),
  syncThemAudioSource: async () => {},
  setLocalDiarization: async () => {},
  setSpeakerMemory: async () => {},
  updateDeepgramConfig: async () => {},
}));

import { ThemListenTo } from "./ThemListenTo";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useThemSourceStore } from "../hooks/useThemSource";

const app = (over: Partial<AudioApp>): AudioApp => ({
  exe: "zoom.exe",
  name: "Zoom",
  call_app: true,
  playing: false,
  icon: null,
  ...over,
});

const devices: AudioDeviceList = {
  inputs: [{ id: "mic-1", name: "USB mic", is_input: true, is_default: false }],
  outputs: [{ id: "out-1", name: "Headphones", is_input: false, is_default: true }],
};

const outputThem: PartyAudioConfig = { role: "Them", device_id: "default", is_input_device: false, stt_provider: "deepgram" };
const micThem: PartyAudioConfig = { role: "Them", device_id: "mic-1", is_input_device: true, stt_provider: "deepgram" };

function configWith(them: PartyAudioConfig): MeetingAudioConfig {
  return {
    you: { role: "You", device_id: "default", is_input_device: true, stt_provider: "deepgram" },
    them,
    recording_enabled: false,
    preset_name: null,
  };
}

/** The control, rendered from the saved config the way Settings does. */
function Harness({ inPerson = false }: { inPerson?: boolean }) {
  const them = useConfigStore((s) => s.meetingAudioConfig!.them);
  return <ThemListenTo them={them} devices={devices} loadingDevices={false} inPerson={inPerson} />;
}

const radio = (name: RegExp) => screen.getByRole("radio", { name });
const checked = (name: RegExp) => radio(name).getAttribute("aria-checked");

describe("ThemListenTo: Listen to, one control for what Them hears", () => {
  beforeEach(() => {
    ipc.support = { supported: true, reason: null };
    ipc.apps = [app({}), app({ exe: "chrome.exe", name: "Google Chrome", call_app: false, playing: true })];
    ipc.setThemAudioSource.mockClear();
    useThemSourceStore.setState({ status: null, support: null });
    useConfigStore.setState({ themAudioSource: { mode: "all" }, meetingAudioConfig: configWith(outputThem) });
    useMeetingStore.setState({ isRecording: false });
  });
  afterEach(() => {
    cleanup();
    useMeetingStore.setState({ isRecording: false });
  });

  it("is on screen for the default config, for a config saved on a microphone, and for in-person", async () => {
    const { unmount } = render(<Harness />);
    expect(radio(/PC sound/)).toBeInTheDocument();
    expect(checked(/PC sound/)).toBe("true");
    unmount();

    // The bug: with Them on a microphone the whole "type" card was missing.
    useConfigStore.setState({ meetingAudioConfig: configWith(micThem) });
    const second = render(<Harness />);
    expect(radio(/PC sound/)).toBeInTheDocument();
    expect(checked(/Mic/)).toBe("true");
    expect(screen.getByRole("combobox", { name: "Microphone" })).toBeInTheDocument();
    second.unmount();

    render(<Harness inPerson />);
    expect(radio(/PC sound/)).toBeInTheDocument();
    expect(radio(/One app/)).toBeDisabled();
    expect(document.body.textContent).toContain("Not used in an in-person meeting");
  });

  it("picking an app while Them is on a microphone moves Them to the app in one action", async () => {
    useConfigStore.setState({ meetingAudioConfig: configWith(micThem) });
    const user = userEvent.setup();
    render(<Harness />);
    await waitFor(() => expect(radio(/One app/)).toBeEnabled());

    await user.click(radio(/One app/));
    // Off the microphone at once, listening to the call app until an app is picked.
    expect(useConfigStore.getState().meetingAudioConfig?.them.is_input_device).toBe(false);
    expect(useConfigStore.getState().themAudioSource).toEqual({ mode: "call_app_auto" });

    await user.click(await screen.findByRole("combobox", { name: "App" }));
    const list = await screen.findByRole("listbox");
    await user.click(within(list).getByRole("option", { name: /Google Chrome/ }));

    const state = useConfigStore.getState();
    expect(state.themAudioSource).toEqual({ mode: "app", exe: "chrome.exe", name: "Google Chrome" });
    expect(state.meetingAudioConfig?.them.is_input_device).toBe(false);
    expect(checked(/One app/)).toBe("true");
    await waitFor(() =>
      expect(ipc.setThemAudioSource).toHaveBeenLastCalledWith({ mode: "app", exe: "chrome.exe", name: "Google Chrome" }, false),
    );
  });

  it("picking an app with no meeting running saves it as the next meeting's source", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await waitFor(() => expect(radio(/One app/)).toBeEnabled());
    await user.click(radio(/One app/));
    await user.click(await screen.findByRole("combobox", { name: "App" }));
    await user.click(within(await screen.findByRole("listbox")).getByRole("option", { name: /Zoom/ }));
    expect(useConfigStore.getState().themAudioSource).toEqual({ mode: "app", exe: "zoom.exe", name: "Zoom" });
    // Not in a meeting: the second argument says "for the next meetings", not "this meeting only".
    await waitFor(() => expect(ipc.setThemAudioSource).toHaveBeenLastCalledWith({ mode: "app", exe: "zoom.exe", name: "Zoom" }, false));
  });

  it("switching between this PC and one app in a meeting changes the source only, so no speech-to-text restarts", async () => {
    useMeetingStore.setState({ isRecording: true });
    const before = useConfigStore.getState().meetingAudioConfig;
    const user = userEvent.setup();
    render(<Harness />);
    await waitFor(() => expect(radio(/One app/)).toBeEnabled());

    await user.click(radio(/One app/));
    await user.click(await screen.findByRole("combobox", { name: "App" }));
    await user.click(within(await screen.findByRole("listbox")).getByRole("option", { name: /Zoom/ }));
    await user.click(radio(/PC sound/));

    // The audio config (the restart trigger) is the very same object: capture keys can't change.
    expect(useConfigStore.getState().meetingAudioConfig).toBe(before);
    expect(useConfigStore.getState().themAudioSource).toEqual({ mode: "all" });
    expect(ipc.setThemAudioSource).toHaveBeenCalled();
  });

  it("names what Them hears right now, only during a meeting", async () => {
    useConfigStore.setState({ themAudioSource: { mode: "app", exe: "zoom.exe", name: "Zoom" } });
    const status: ThemSourceStatus = { mode: "app", state: "capturing", app_name: "Zoom", exe: "zoom.exe", note: null, meeting_only: false };
    const { unmount } = render(<Harness />);
    expect(screen.queryByTestId("them-now")).toBeNull();
    unmount();

    useMeetingStore.setState({ isRecording: true });
    useThemSourceStore.setState({ status });
    render(<Harness />);
    await waitFor(() => expect(useThemSourceStore.getState().support).not.toBeNull());
    expect(screen.getByTestId("them-now").textContent).toBe("Now: Zoom only");
  });

  it("on Windows 10 One app is off with the reason beside it and PC sound keeps working", async () => {
    ipc.support = { supported: false, reason: "Needs Windows 11" };
    const user = userEvent.setup();
    render(<Harness />);
    await waitFor(() => expect(screen.getAllByText("Needs Windows 11").length).toBeGreaterThan(0));
    expect(radio(/One app/)).toBeDisabled();
    expect(radio(/PC sound/)).toBeEnabled();
    await user.click(radio(/One app/));
    expect(useConfigStore.getState().themAudioSource).toEqual({ mode: "all" });
    expect(screen.queryByRole("combobox", { name: "App" })).toBeNull();
    expect(ipc.setThemAudioSource).not.toHaveBeenCalled();
  });

  it("lists the saved app even when it is not running", async () => {
    useConfigStore.setState({ themAudioSource: { mode: "app", exe: "webex.exe", name: "Webex" } });
    const user = userEvent.setup();
    render(<Harness />);
    const combo = await screen.findByRole("combobox", { name: "App" });
    expect(combo.textContent).toContain("Webex");
    await user.click(combo);
    const row = within(await screen.findByRole("listbox")).getByRole("option", { name: /Webex/ });
    expect(row.textContent).toContain("Not running");
  });

  it("is one line of short choices with an icon each; the long words are hover help, not a subtitle", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const group = screen.getByRole("radiogroup", { name: "Listen to" });
    // never wraps, whatever the language: one row of three choices
    expect(group.className).toContain("flex-nowrap");
    expect(group.className).not.toContain("flex-wrap");
    expect(within(group).getAllByRole("radio").map((r) => r.textContent)).toEqual(["PC sound", "One app", "Mic"]);
    expect(group.querySelectorAll("svg")).toHaveLength(3);
    // no 2-line subtitle under the label: its text moved into the label's help
    expect(document.body.textContent).not.toContain("What Them hears. A change in a meeting");
    await user.click(screen.getByRole("button", { name: "About Listen to" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("What Them hears. A change in a meeting applies at once, and transcription keeps running.");
  });

  it("explains each choice on hover, since the labels are short", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    for (const r of within(screen.getByRole("radiogroup", { name: "Listen to" })).getAllByRole("radio")) {
      expect(r).toHaveAttribute("data-has-tooltip");
    }
    await user.hover(radio(/Mic/));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/room microphone or a virtual cable/);
  });
});
