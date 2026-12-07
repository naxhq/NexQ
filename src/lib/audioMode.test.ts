import { describe, expect, it } from "vitest";
import { defaultRoomMic, liveAudioConfig, skipYouStt } from "./audioMode";
import type { PartyAudioConfig } from "./types";

describe("skipYouStt", () => {
  it("skips the You transcriber only in in-person meetings, where the room mic is Them", () => {
    expect(skipYouStt("in_person")).toBe(true);
    expect(skipYouStt("online")).toBe(false);
  });
});

const party = (device_id: string, is_input_device: boolean): PartyAudioConfig =>
  ({ role: "You", device_id, is_input_device, stt_provider: "deepgram" }) as PartyAudioConfig;

// Them on this PC's sound (an online call) and You on a USB mic.
const onPcSound = { you: party("usb-mic", true), them: party("speakers", false) };

describe("defaultRoomMic", () => {
  it("is the You microphone when Them hears this PC (an in-person meeting doesn't transcribe You)", () => {
    expect(defaultRoomMic(onPcSound)).toBe("usb-mic");
  });

  it("is Them's microphone when Them is on one already (a room or conference mic someone set up)", () => {
    expect(defaultRoomMic({ you: party("usb-mic", true), them: party("conference-mic", true) })).toBe("conference-mic");
  });
});

describe("liveAudioConfig", () => {
  it("records the Room with the meeting's microphone in person, whatever Them hears online", () => {
    const live = liveAudioConfig(onPcSound, "in_person", "usb-mic");
    expect(live.them).toMatchObject({ device_id: "usb-mic", is_input_device: true, stt_provider: "deepgram" });
    expect(live.you).toBe(onPcSound.you);
  });

  it("never changes the saved setup it is given", () => {
    liveAudioConfig(onPcSound, "in_person", "usb-mic");
    expect(onPcSound.them).toMatchObject({ device_id: "speakers", is_input_device: false });
  });

  it("is the saved setup online, and before a room microphone is known", () => {
    expect(liveAudioConfig(onPcSound, "online", "usb-mic")).toBe(onPcSound);
    expect(liveAudioConfig(onPcSound, "in_person", null)).toBe(onPcSound);
  });

  it("is the saved setup when Them is already on the room microphone", () => {
    const onMic = { you: party("usb-mic", true), them: party("conference-mic", true) };
    expect(liveAudioConfig(onMic, "in_person", "conference-mic")).toBe(onMic);
  });
});
