// Settings > Audio & Devices: the Levels box (Devices and Apps, each with live meters and You | Them toggles),
// kept in step with the You and Them cards, the Them meter on one app, and the browsers in the app list.
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioApp, MeetingAudioConfig, PartyAudioConfig } from "../lib/types";
import type * as IPC from "../lib/ipc";

const bridge = vi.hoisted(() => ({
  handlers: {} as Record<string, Array<(e: { payload: unknown }) => void>>,
  apps: [] as unknown[],
  captures: [] as unknown[][],
  support: { supported: true, reason: null } as { supported: boolean; reason: string | null },
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: async (name: string, cb: (e: { payload: unknown }) => void) => {
    (bridge.handlers[name] ??= []).push(cb);
    return () => {
      bridge.handlers[name] = (bridge.handlers[name] ?? []).filter((h) => h !== cb);
    };
  },
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => null) }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof IPC>()),
  listAudioDevices: async () => ({
    inputs: [
      { id: "Array Mic", name: "Array Mic", is_input: true, is_default: true },
      { id: "USB Mic", name: "USB Mic", is_input: true, is_default: false },
    ],
    outputs: [
      { id: "Speakers", name: "Speakers", is_input: false, is_default: true },
      { id: "Headset", name: "Headset", is_input: false, is_default: false },
    ],
  }),
  startCapturePerParty: async (...args: unknown[]) => {
    bridge.captures.push(args);
  },
  getAudioSessions: async () => [],
  hasApiKey: async () => true,
  listLocalSTTEngines: async () => [],
  startDeviceMonitor: async () => {},
  stopDeviceMonitor: async () => {},
  stopAudioTest: async () => false,
  getPerAppSupport: async () => bridge.support,
  listAudioApps: async () => bridge.apps,
  getThemSourceStatus: async () => null,
  setThemAudioSource: async () => {},
  syncThemAudioSource: async () => {},
  getSpeakerModelStatus: async () => ({ engine: "diarization", model_id: "m", display_name: "m", size_bytes: 1, downloaded: true }),
}));

import { MeetingAudioSettings } from "./MeetingAudioSettings";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useSttSetupStore } from "../stores/sttSetupStore";
import { useThemSourceStore } from "../hooks/useThemSource";
import { useAudioConfigSync } from "../hooks/useAudioConfigSync";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import { expectNoAxeViolations } from "../test/axe";

const emit = (name: string, payload: unknown) =>
  act(() => {
    for (const h of bridge.handlers[name] ?? []) h({ payload });
  });

const you = (device_id = "default"): PartyAudioConfig => ({ role: "You", device_id, is_input_device: true, stt_provider: "deepgram" });
const them = (device_id = "default", is_input_device = false): PartyAudioConfig => ({ role: "Them", device_id, is_input_device, stt_provider: "deepgram" });
const audio = (y: PartyAudioConfig, t: PartyAudioConfig): MeetingAudioConfig => ({ you: y, them: t, recording_enabled: false, preset_name: null });
const app = (exe: string, name: string, over: Partial<AudioApp> = {}): AudioApp => ({ exe, name, call_app: false, playing: false, icon: null, ...over });

const BROWSERS = [
  app("chrome.exe", "Google Chrome"),
  app("msedge.exe", "Microsoft Edge"),
  app("firefox.exe", "Firefox"),
  app("brave.exe", "Brave"),
  app("opera.exe", "Opera"),
  app("arc.exe", "Arc"),
];

beforeEach(() => {
  bridge.handlers = {};
  bridge.captures = [];
  bridge.apps = [app("zoom.exe", "Zoom", { call_app: true }), ...BROWSERS];
  bridge.support = { supported: true, reason: null };
  useThemSourceStore.setState({ status: null, support: null });
  useSttSetupStore.setState({ engines: null });
  useMeetingStore.setState({ audioMode: "online", isRecording: false });
  useConfigStore.setState({
    _loaded: true,
    sttLanguage: "en-US",
    themAudioSource: { mode: "all" },
    meetingAudioConfig: audio(you("USB Mic"), them("default")),
    speakers: { enabled: false, localOnly: false, recognizePeople: false },
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function open() {
  const view = render(<MeetingAudioSettings />);
  await waitFor(() => expect(screen.queryByText("Loading…")).toBeNull());
  await waitFor(() => expect(useThemSourceStore.getState().support).not.toBeNull());
  const box = await screen.findByRole("region", { name: "Levels" });
  await within(box).findByRole("button", { name: "Them: Zoom" });
  return { ...view, box };
}

const pressed = (box: HTMLElement) =>
  within(box)
    .queryAllByRole("button", { pressed: true })
    .map((b) => b.getAttribute("aria-label"));

describe("Levels box: Devices and Apps", () => {
  it("lists every device and app with a You | Them toggle on devices and a Them toggle on apps", async () => {
    const { box } = await open();
    const devices = within(within(box).getByRole("list", { name: "Devices" }));
    expect(devices.getAllByRole("listitem")).toHaveLength(4);
    for (const name of ["Array Mic", "USB Mic", "Speakers", "Headset"]) {
      expect(devices.getByRole("button", { name: `You: ${name}` })).toBeInTheDocument();
      expect(devices.getByRole("button", { name: `Them: ${name}` })).toBeInTheDocument();
    }
    const apps = within(within(box).getByRole("list", { name: "Apps" }));
    expect(apps.getAllByRole("listitem")).toHaveLength(7);
    expect(apps.getByRole("button", { name: "Them: Zoom" })).toBeInTheDocument();
    expect(apps.queryByRole("button", { name: /^You:/ })).toBeNull();
    // the refresh button stays at the top right of the box
    expect(within(box).getByRole("button", { name: "Refresh devices" })).toBeInTheDocument();
  });

  it("offers every browser as an app Them can listen to (Chrome, Edge, Firefox, Brave, Opera, Arc)", async () => {
    const { box } = await open();
    for (const name of ["Google Chrome", "Microsoft Edge", "Firefox", "Brave", "Opera", "Arc"]) {
      expect(within(box).getByRole("button", { name: `Them: ${name}` })).toBeInTheDocument();
    }
    // the One app picker offers the same list
    const user = userEvent.setup();
    await user.click(screen.getByRole("radio", { name: /One app/ }));
    await user.click(await screen.findByRole("combobox", { name: "App" }));
    const list = await screen.findByRole("listbox");
    for (const name of ["Google Chrome", "Microsoft Edge", "Firefox", "Brave", "Opera", "Arc"]) {
      expect(within(list).getByRole("option", { name: new RegExp(name) })).toBeInTheDocument();
    }
  });

  it("highlights only what is in use, with a badge: Them on one app and You on a microphone light two rows, not three", async () => {
    // The bug: the output Them used before was lit too.
    useConfigStore.setState({
      themAudioSource: { mode: "app", exe: "chrome.exe", name: "Google Chrome" },
      meetingAudioConfig: audio(you("USB Mic"), them("Headset")),
    });
    const { box } = await open();
    expect(pressed(box)).toEqual(["You: USB Mic", "Them: Google Chrome"]);
    const lit = within(box).getAllByRole("listitem").filter((li) => li.getAttribute("data-active") === "true");
    expect(lit).toHaveLength(2);
    expect(within(lit[0]).getByText("USB Mic")).toBeInTheDocument();
    expect(within(lit[1]).getByText("Google Chrome")).toBeInTheDocument();
    // Headset is not lit although it is Them's saved output
    expect(within(box).getByRole("button", { name: "Them: Headset" })).toHaveAttribute("aria-pressed", "false");
  });

  it("resolves the default devices: You on the default microphone lights the Array Mic row, Them on PC sound the Speakers row", async () => {
    useConfigStore.setState({ meetingAudioConfig: audio(you("default"), them("default")) });
    const { box } = await open();
    expect(pressed(box)).toEqual(["You: Array Mic", "Them: Speakers"]);
  });

  it("clicking You on a device makes it the You source, and the card above follows", async () => {
    const user = userEvent.setup();
    const { box } = await open();
    await user.click(within(box).getByRole("button", { name: "You: Array Mic" }));
    expect(useConfigStore.getState().meetingAudioConfig?.you).toMatchObject({ device_id: "Array Mic", is_input_device: true });
    expect(screen.getByRole("combobox", { name: "You source" })).toHaveTextContent("Array Mic");
    expect(pressed(box)).toContain("You: Array Mic");
    expect(pressed(box)).not.toContain("You: USB Mic");

    // an output can be You too (a virtual cable plays on one)
    await user.click(within(box).getByRole("button", { name: "You: Headset" }));
    expect(useConfigStore.getState().meetingAudioConfig?.you).toMatchObject({ device_id: "Headset", is_input_device: false });
  });

  it("clicking Them on a microphone sets Listen to = Mic; on an output, PC sound", async () => {
    const user = userEvent.setup();
    const { box } = await open();
    await user.click(within(box).getByRole("button", { name: "Them: USB Mic" }));
    expect(useConfigStore.getState().meetingAudioConfig?.them).toMatchObject({ device_id: "USB Mic", is_input_device: true });
    expect(screen.getByRole("radio", { name: /Mic/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("combobox", { name: "Microphone" })).toHaveTextContent("USB Mic");

    await user.click(within(box).getByRole("button", { name: "Them: Headset" }));
    expect(useConfigStore.getState().meetingAudioConfig?.them).toMatchObject({ device_id: "Headset", is_input_device: false });
    expect(useConfigStore.getState().themAudioSource).toEqual({ mode: "all" });
    expect(screen.getByRole("radio", { name: /PC sound/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("combobox", { name: "Speakers or headphones" })).toHaveTextContent("Headset");
  });

  it("clicking Them on an app sets Listen to = One app with that app, and the card follows", async () => {
    const user = userEvent.setup();
    const { box } = await open();
    await user.click(within(box).getByRole("button", { name: "Them: Google Chrome" }));
    expect(useConfigStore.getState().themAudioSource).toEqual({ mode: "app", exe: "chrome.exe", name: "Google Chrome" });
    expect(useConfigStore.getState().meetingAudioConfig?.them.is_input_device).toBe(false);
    expect(screen.getByRole("radio", { name: /One app/ })).toHaveAttribute("aria-checked", "true");
    expect(await screen.findByRole("combobox", { name: "App" })).toHaveTextContent("Google Chrome");
    expect(within(box).getByRole("button", { name: "Them: Google Chrome" })).toHaveAttribute("aria-pressed", "true");
  });

  it("changing the cards above moves the highlight (the other direction)", async () => {
    const user = userEvent.setup();
    const { box } = await open();
    await user.click(screen.getByRole("radio", { name: /One app/ }));
    await user.click(await screen.findByRole("combobox", { name: "App" }));
    await user.click(within(await screen.findByRole("listbox")).getByRole("option", { name: /Firefox/ }));
    expect(pressed(box)).toContain("Them: Firefox");
    await user.click(screen.getByRole("radio", { name: /Mic/ }));
    await waitFor(() => expect(pressed(box).some((n) => n?.startsWith("Them: Firefox"))).toBe(false));
    expect(pressed(box)).toContain("Them: Array Mic");
  });

  it("an app that is chosen but not running still shows, marked as not running", async () => {
    useConfigStore.setState({ themAudioSource: { mode: "app", exe: "webex.exe", name: "Webex" } });
    const { box } = await open();
    const row = within(box).getByRole("button", { name: "Them: Webex" }).closest("li")!;
    expect(row).toHaveAttribute("data-active", "true");
    expect(within(row).getByText("Not running")).toBeInTheDocument();
  });

  it("on Windows 10 the app toggles stay but do nothing, and the reason is shown", async () => {
    bridge.support = { supported: false, reason: null };
    const user = userEvent.setup();
    const { box } = await open();
    expect(within(box).getByText("Needs Windows 11")).toBeInTheDocument();
    const chip = within(box).getByRole("button", { name: "Them: Zoom" });
    expect(chip).toHaveAttribute("aria-disabled", "true");
    await user.click(chip);
    expect(useConfigStore.getState().themAudioSource).toEqual({ mode: "all" });
  });

  it("in an in-person meeting apps cannot be chosen", async () => {
    useMeetingStore.setState({ audioMode: "in_person" });
    const user = userEvent.setup();
    const render_ = render(<MeetingAudioSettings />);
    const box = await screen.findByRole("region", { name: "Levels" });
    // the side is the Room here
    const chip = await within(box).findByRole("button", { name: "Room: Zoom" });
    expect(chip).toHaveAttribute("aria-disabled", "true");
    await user.click(chip);
    expect(useConfigStore.getState().themAudioSource).toEqual({ mode: "all" });
    render_.unmount();
  });

  it("the call app, found automatically, says so and lights the app once the meeting found it", async () => {
    useConfigStore.setState({ themAudioSource: { mode: "call_app_auto" } });
    const { box } = await open();
    expect(within(box).getByText("Them follows the call app NexQ finds.")).toBeInTheDocument();
    expect(pressed(box)).toEqual(["You: USB Mic"]);
    act(() =>
      useThemSourceStore.getState().setStatus({ mode: "call_app_auto", state: "capturing", app_name: "Zoom", exe: "zoom.exe", note: null, meeting_only: false }),
    );
    expect(pressed(box)).toEqual(["You: USB Mic", "Them: Zoom"]);
  });
});

describe("a click that changes nothing never restarts the capture (mid-meeting)", () => {
  /** The settings next to the hook that restarts the capture when the config changes, in a meeting. */
  function Meeting() {
    useAudioConfigSync();
    return <MeetingAudioSettings />;
  }
  const settle = () => new Promise((r) => setTimeout(r, 450)); // longer than the 300 ms debounce

  async function openInMeeting() {
    useMeetingStore.setState({ activeMeeting: { id: "levels" } as import("../lib/types").Meeting, audioMode: "online", isRecording: true });
    render(<Meeting />);
    await waitFor(() => expect(screen.queryByText("Loading…")).toBeNull());
    await waitFor(() => expect(useThemSourceStore.getState().support).not.toBeNull());
    const box = await screen.findByRole("region", { name: "Levels" });
    await within(box).findByRole("button", { name: "Them: Zoom" });
    await settle();
    return box;
  }

  afterEach(() => useMeetingStore.setState({ activeMeeting: null, isRecording: false }));

  it("pressing a chip that is lit changes no config and starts no capture", async () => {
    useConfigStore.setState({ meetingAudioConfig: audio(you("default"), them("default")), themAudioSource: { mode: "all" } });
    const user = userEvent.setup();
    const box = await openInMeeting();
    const before = useConfigStore.getState();
    expect(pressed(box)).toEqual(["You: Array Mic", "Them: Speakers"]);
    await user.click(within(box).getByRole("button", { name: "You: Array Mic" }));
    await user.click(within(box).getByRole("button", { name: "Them: Speakers" }));
    await settle();
    expect(useConfigStore.getState().meetingAudioConfig).toBe(before.meetingAudioConfig);
    expect(useConfigStore.getState().themAudioSource).toBe(before.themAudioSource);
    expect(bridge.captures).toHaveLength(0);
  });

  it("pressing the chip of the default device keeps the saved default: only the source changes, no capture restarts", async () => {
    // One app, with Them's output saved as "default": PC sound on that same output is a source change only.
    useConfigStore.setState({
      meetingAudioConfig: audio(you("USB Mic"), them("default")),
      themAudioSource: { mode: "app", exe: "chrome.exe", name: "Google Chrome" },
    });
    const user = userEvent.setup();
    const box = await openInMeeting();
    const saved = useConfigStore.getState().meetingAudioConfig;
    await user.click(within(box).getByRole("button", { name: "Them: Speakers" }));
    expect(useConfigStore.getState().themAudioSource).toEqual({ mode: "all" });
    expect(useConfigStore.getState().meetingAudioConfig).toBe(saved);
    expect(useConfigStore.getState().meetingAudioConfig?.them.device_id).toBe("default");
    await settle();
    expect(bridge.captures).toHaveLength(0);
  });

  it("a chip for another device still restarts the capture, so the checks above can fail", async () => {
    useConfigStore.setState({ meetingAudioConfig: audio(you("default"), them("default")), themAudioSource: { mode: "all" } });
    const user = userEvent.setup();
    const box = await openInMeeting();
    await user.click(within(box).getByRole("button", { name: "Them: Headset" }));
    await waitFor(() => expect(bridge.captures).toHaveLength(1));
    expect(useConfigStore.getState().meetingAudioConfig?.them.device_id).toBe("Headset");
  });
});

describe("auto mode with no call app found", () => {
  it("lights the output Them listens to, the one its meter reads", async () => {
    bridge.apps = BROWSERS;
    useConfigStore.setState({ themAudioSource: { mode: "call_app_auto" }, meetingAudioConfig: audio(you("USB Mic"), them("default")) });
    const view = render(<MeetingAudioSettings />);
    await waitFor(() => expect(screen.queryByText("Loading…")).toBeNull());
    const box = await screen.findByRole("region", { name: "Levels" });
    await waitFor(() => expect(pressed(box)).toEqual(["You: USB Mic", "Them: Speakers"]));
    emit("device_levels", [{ device_id: "Speakers", level: 0.1 }]);
    expect(screen.getByTestId("party-level-them").textContent).toBe("50%");
    view.unmount();
  });
});

describe("the live meters", () => {
  const percent = (role: "you" | "them") => screen.getByTestId(`party-level-${role}`).textContent;

  it("Them on one app moves with that app's level, before a meeting, wherever the app plays", async () => {
    // The bug: only the output's level was read, so this stayed at 0% (the app plays on another output).
    useConfigStore.setState({
      themAudioSource: { mode: "app", exe: "chrome.exe", name: "Google Chrome" },
      meetingAudioConfig: audio(you("USB Mic"), them("Speakers")),
    });
    const { box } = await open();
    expect(percent("them")).toBe("0%");
    emit("device_levels", [{ device_id: "Headset", level: 0.5 }]);
    expect(percent("them")).toBe("0%"); // another output's sound is not Them's
    emit("app_levels", [{ exe: "chrome.exe", level: 0.1 }]);
    expect(percent("them")).toBe("50%"); // sqrt(0.1 * 2.5)
    emit("app_levels", [{ exe: "chrome.exe", level: 0.4 }]);
    expect(percent("them")).toBe("100%");
    // and during a meeting alike: nothing about it depends on a capture running
    act(() => useMeetingStore.setState({ isRecording: true }));
    emit("app_levels", [{ exe: "chrome.exe", level: 0.1 }]);
    expect(percent("them")).toBe("50%");
    // the Apps row shows the same level, and a quiet app none
    const row = within(box).getByRole("button", { name: "Them: Google Chrome" }).closest("li")!;
    expect(row).toHaveTextContent("50%");
    expect(within(box).getByRole("button", { name: "Them: Zoom" }).closest("li")).toHaveTextContent("—");
  });

  it("Them on PC sound moves with the output, and on a microphone with the microphone; You with its own", async () => {
    useConfigStore.setState({ meetingAudioConfig: audio(you("default"), them("default")) });
    await open();
    emit("device_levels", [
      { device_id: "Speakers", level: 0.1 },
      { device_id: "Array Mic", level: 0.4 },
      { device_id: "USB Mic", level: 0.025 },
    ]);
    expect(percent("them")).toBe("50%");
    expect(percent("you")).toBe("100%"); // the default microphone is the Array Mic
    act(() => useConfigStore.getState().setMeetingAudioConfig(audio(you("USB Mic"), them("USB Mic", true))));
    expect(percent("them")).toBe("25%");
    expect(percent("you")).toBe("25%");
  });

  it("the Devices rows show each device's level and an app that stops playing goes quiet", async () => {
    const { box } = await open();
    emit("device_levels", [{ device_id: "Headset", level: 0.1 }]);
    expect(within(box).getByRole("button", { name: "Them: Headset" }).closest("li")).toHaveTextContent("50%");
    emit("app_levels", [{ exe: "zoom.exe", level: 0.1 }]);
    expect(within(box).getByRole("button", { name: "Them: Zoom" }).closest("li")).toHaveTextContent("50%");
    emit("app_levels", []);
    expect(within(box).getByRole("button", { name: "Them: Zoom" }).closest("li")).toHaveTextContent("—");
  });
});

describe("Levels box: help and accessibility", () => {
  it("every control has hover help and there are no axe violations, with an active You, Them and app", async () => {
    useConfigStore.setState({
      themAudioSource: { mode: "app", exe: "chrome.exe", name: "Google Chrome" },
      meetingAudioConfig: audio(you("USB Mic"), them("Headset")),
    });
    const { container, box } = await open();
    expectHelpOnEveryControl(container, {});
    await expectNoAxeViolations(container);
    // a pressed toggle is announced as pressed, a blocked one as disabled, never by colour alone
    expect(within(box).getByRole("button", { name: "Them: Google Chrome" })).toHaveAttribute("aria-pressed", "true");
  });

  it("is still accessible on Windows 10 and with no apps", async () => {
    bridge.support = { supported: false, reason: null };
    bridge.apps = [];
    const view = render(<MeetingAudioSettings />);
    await waitFor(() => expect(screen.queryByText("Loading…")).toBeNull());
    await waitFor(() => expect(useThemSourceStore.getState().support).not.toBeNull());
    await screen.findByText(/No call app is running/);
    expectHelpOnEveryControl(view.container, {});
    await expectNoAxeViolations(view.container);
  });
});
