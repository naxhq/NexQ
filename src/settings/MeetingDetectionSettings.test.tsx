import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MeetingDetectionSettings } from "./MeetingDetectionSettings";
import { setLanguage } from "../i18n";
import { useConfigStore } from "../stores/configStore";
import { useScenarioStore } from "../stores/scenarioStore";
import { normalizeMeetingDetection } from "../lib/meetingApps";
import type { AIScenario, MeetingDetectionSupport, ScenarioTemplate } from "../lib/types";

const ipc = vi.hoisted(() => ({
  getMeetingDetectionSupport: vi.fn(),
  requestMeetingDetectionPermission: vi.fn(async () => {}),
}));
vi.mock("../lib/ipc", async (orig) => ({ ...(await orig<typeof import("../lib/ipc")>()), ...ipc }));

// Our own select (never the native one): a combobox button that opens a list of options.
const startAs = () => screen.getByRole("combobox", { name: /Start as/ });

function startingAs(default_scenario: AIScenario) {
  const { meetingDetection } = useConfigStore.getState();
  useConfigStore.setState({ meetingDetection: { ...meetingDetection, enabled: true, default_scenario } });
}

beforeEach(() => {
  // Windows needs no answer from the backend: pin the platform so the tests don't follow the host's.
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
  useScenarioStore.setState({
    customScenarios: [{ id: "custom_1", name: "Board review", is_custom: true } as ScenarioTemplate],
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  startingAs("team_meeting");
  useScenarioStore.setState({ customScenarios: [] });
});

describe("MeetingDetectionSettings' Start as", () => {
  it("offers custom scenarios", () => {
    startingAs("custom_1");
    render(<MeetingDetectionSettings />);
    expect(startAs()).toHaveTextContent("Board review");
    fireEvent.click(startAs());
    expect(screen.getByRole("option", { name: /Board review/ })).toHaveAttribute("aria-selected", "true");
  });

  it("shows Team Meeting when the chosen scenario was deleted", () => {
    startingAs("custom_deleted");
    render(<MeetingDetectionSettings />);
    expect(startAs()).toHaveTextContent("Team Meeting");
  });
});

describe("MeetingDetectionSettings' workspace", () => {
  it("says detected meetings are filed in the default workspace", () => {
    startingAs("team_meeting");
    render(<MeetingDetectionSettings />);
    expect(screen.getByText(/filed in your default workspace, General/)).toBeInTheDocument();
  });
});

describe("MeetingDetectionSettings' Start as line in other languages", () => {
  afterEach(async () => {
    await setLanguage("en");
  });

  // The default workspace "General" is shown by its translated name, not the saved English one.
  it("names the default workspace in German", async () => {
    await setLanguage("de");
    startingAs("team_meeting");
    render(<MeetingDetectionSettings />);
    expect(screen.getByText(/in Ihrem Standard-Arbeitsbereich Allgemein abgelegt/)).toBeInTheDocument();
    expect(screen.queryByText(/General/)).not.toBeInTheDocument();
  });

  it("names the default workspace in Japanese", async () => {
    await setLanguage("ja");
    startingAs("team_meeting");
    render(<MeetingDetectionSettings />);
    expect(screen.getByText(/既定のワークスペースの全般に整理され/)).toBeInTheDocument();
    expect(screen.queryByText(/General/)).not.toBeInTheDocument();
  });
});

describe("MeetingDetectionSettings per-app choice", () => {
  const policyOf = (app: string) => {
    const group = screen.getByRole("radiogroup", { name: app });
    const on = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]')).find((b) => b.getAttribute("aria-checked") === "true");
    return on?.getAttribute("aria-label");
  };

  beforeEach(() => {
    startingAs("team_meeting");
    useConfigStore.setState({ meetingDetection: normalizeMeetingDetection({ enabled: true }) });
  });

  it("lists every app with a choice, chat apps defaulting to the last one", () => {
    render(<MeetingDetectionSettings />);
    expect(screen.getAllByRole("radiogroup").length).toBeGreaterThanOrEqual(13);
    expect(policyOf("Zoom")).toBe("Ask");
    expect(policyOf("GoTo")).toBe("Ask");
    expect(policyOf("Discord")).toBe("Don't ask");
    expect(policyOf("WhatsApp")).toBe("Don't ask");
    expect(policyOf("Slack huddles")).toBe("Don't ask");
  });

  it("shows what a v3.1.0 setting meant: on is Ask, off is Don't ask", () => {
    useConfigStore.setState({
      meetingDetection: normalizeMeetingDetection({ enabled: true, zoom: true, teams: false, slack: true, discord: false }),
    });
    render(<MeetingDetectionSettings />);
    expect(policyOf("Zoom")).toBe("Ask");
    expect(policyOf("Microsoft Teams")).toBe("Don't ask");
    expect(policyOf("Slack huddles")).toBe("Ask");
  });

  it("changes one app and leaves the others", () => {
    render(<MeetingDetectionSettings />);
    const zoom = screen.getByRole("radiogroup", { name: "Zoom" });
    fireEvent.click(zoom.querySelector('[aria-label="Start automatically"]')!);
    const { app_policies } = useConfigStore.getState().meetingDetection;
    expect(app_policies.zoom).toBe("auto");
    expect(app_policies.teams).toBe("ask");
    expect(app_policies.discord).toBe("off");
  });

  it("turns ending the meeting with the call off", () => {
    render(<MeetingDetectionSettings />);
    const toggle = screen.getByRole("switch", { name: "End the meeting when the call ends" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    fireEvent.click(toggle);
    expect(useConfigStore.getState().meetingDetection.end_when_call_ends).toBe(false);
  });
});

describe("MeetingDetectionSettings on macOS and Linux", () => {
  const LINUX = "Mozilla/5.0 (X11; Linux x86_64)";
  const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
  const answer = (support: Partial<MeetingDetectionSupport>) =>
    ipc.getMeetingDetectionSupport.mockResolvedValue({ available: true, reason: null, browser_tabs: true, browser_note: null, ...support });

  beforeEach(() => {
    startingAs("team_meeting");
    useConfigStore.setState({ meetingDetection: normalizeMeetingDetection({ enabled: true }) });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    ipc.getMeetingDetectionSupport.mockReset();
  });

  it("offers the apps on Linux once the backend says PipeWire is there", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(LINUX);
    answer({});
    render(<MeetingDetectionSettings />);
    const toggle = await screen.findByRole("switch", { name: "Detect meetings" });
    expect(await screen.findByRole("radiogroup", { name: "Zoom" })).toBeInTheDocument();
    expect(toggle).not.toBeDisabled();
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("is switched off with the reason when Linux has no PipeWire", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(LINUX);
    answer({ available: false, reason: "no_pipewire", browser_tabs: false });
    render(<MeetingDetectionSettings />);
    expect(await screen.findByText(/Needs PipeWire/)).toBeInTheDocument();
    const toggle = screen.getByRole("switch", { name: "Detect meetings" });
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByRole("radiogroup", { name: "Zoom" })).toBeNull();
  });

  it("says which browsers are recognized on a Wayland desktop without window titles", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(LINUX);
    answer({ browser_tabs: false, browser_note: "wayland" });
    render(<MeetingDetectionSettings />);
    expect(await screen.findByRole("status")).toHaveTextContent(/recognized in Firefox, and in other browsers only when they run under XWayland/);
    expect(screen.queryByRole("button", { name: "Allow in System Settings" })).toBeNull();
  });

  it("asks for Accessibility on macOS when browser titles can't be read", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(MAC);
    answer({ browser_tabs: false, browser_note: "macos_permission" });
    render(<MeetingDetectionSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Allow in System Settings" }));
    expect(ipc.requestMeetingDetectionPermission).toHaveBeenCalled();
  });

  it("names macOS 14 when this Mac is older", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(MAC);
    answer({ available: false, reason: "macos_too_old", browser_tabs: false });
    render(<MeetingDetectionSettings />);
    expect(await screen.findByText(/Needs macOS 14/)).toBeInTheDocument();
  });

  it("asks again when NexQ comes back to the front (a permission granted meanwhile)", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(MAC);
    answer({ browser_tabs: false, browser_note: "macos_permission" });
    render(<MeetingDetectionSettings />);
    await screen.findByRole("status");
    answer({});
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it("never asks the backend on Windows", () => {
    render(<MeetingDetectionSettings />);
    expect(ipc.getMeetingDetectionSupport).not.toHaveBeenCalled();
    expect(screen.getByRole("switch", { name: "Detect meetings" })).not.toBeDisabled();
  });
});
