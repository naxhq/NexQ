import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { changeListenTo, changeThemDevice } from "./listenTo";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { getLiveAudioConfig } from "../stores/liveAudioConfig";
import type { AudioDeviceList, MeetingAudioConfig } from "../lib/types";

const devices: AudioDeviceList = {
  inputs: [
    { id: "usb-mic", name: "USB mic", is_input: true, is_default: true },
    { id: "room-mic", name: "Room mic", is_input: true, is_default: false },
  ],
  outputs: [{ id: "speakers", name: "Speakers", is_input: false, is_default: true }],
} as AudioDeviceList;

const saved: MeetingAudioConfig = {
  you: { role: "You", device_id: "usb-mic", is_input_device: true, stt_provider: "deepgram" },
  them: { role: "Them", device_id: "speakers", is_input_device: false, stt_provider: "deepgram" },
  recording_enabled: false,
  preset_name: null,
};

beforeAll(() => {
  mockWindows("launcher");
  mockIPC(() => null);
});

beforeEach(() => {
  useConfigStore.setState({ meetingAudioConfig: structuredClone(saved), themAudioSource: { mode: "all" } });
});

afterEach(() => {
  useMeetingStore.setState({ isRecording: false, audioMode: "online", roomMic: null });
});

describe("Them changes during an in-person meeting", () => {
  beforeEach(() => {
    useMeetingStore.setState({ isRecording: true, audioMode: "in_person", roomMic: "usb-mic" });
  });

  it("a microphone picked for Them records the room in this meeting, and the saved setup keeps this PC's sound", () => {
    changeListenTo("mic", { mic: "room-mic" });
    expect(useMeetingStore.getState().roomMic).toBe("room-mic");
    expect(getLiveAudioConfig()?.them).toMatchObject({ device_id: "room-mic", is_input_device: true });
    expect(useConfigStore.getState().meetingAudioConfig?.them).toMatchObject({ device_id: "speakers", is_input_device: false });
  });

  it("a microphone row of the Levels box does the same", () => {
    changeThemDevice("in", "room-mic", devices);
    expect(useMeetingStore.getState().roomMic).toBe("room-mic");
    expect(useConfigStore.getState().meetingAudioConfig?.them.device_id).toBe("speakers");
  });

  it("this PC's sound and an output don't apply to a room", () => {
    changeListenTo("pc");
    changeThemDevice("out", "speakers", devices);
    expect(useMeetingStore.getState().roomMic).toBe("usb-mic");
    expect(getLiveAudioConfig()?.them).toMatchObject({ device_id: "usb-mic", is_input_device: true });
    expect(useConfigStore.getState().meetingAudioConfig).toEqual(saved);
  });
});

describe("Them changes outside an in-person meeting", () => {
  it("change the saved setup, as before", () => {
    changeListenTo("mic", { mic: "room-mic" });
    expect(useConfigStore.getState().meetingAudioConfig?.them).toMatchObject({ device_id: "room-mic", is_input_device: true });
    expect(useMeetingStore.getState().roomMic).toBeNull();
  });

  it("the live setup is the saved one between meetings, even if the last meeting was in person", () => {
    useMeetingStore.setState({ isRecording: false, audioMode: "in_person", roomMic: "room-mic" });
    expect(getLiveAudioConfig()).toEqual(saved);
  });
});
