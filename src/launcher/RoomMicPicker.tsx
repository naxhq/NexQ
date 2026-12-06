import { useEffect, useId, useState } from "react";
import { listAudioDevices } from "../lib/ipc";
import type { AudioDeviceList } from "../lib/types";
import { deviceOptions } from "../settings/deviceOptions";
import { Select } from "../ui";
import { useT } from "../i18n";

/**
 * In-person meeting setup: the microphone that records the room in this meeting. Starts on
 * `defaultRoomMic`; the choice is the meeting's own and never changes the saved setup, so
 * Them still hears this PC in the next online call.
 */
export function RoomMicPicker({ value, onChange }: { value: string; onChange: (deviceId: string) => void }) {
  const t = useT(["launcher", "audio"]);
  const [inputs, setInputs] = useState<AudioDeviceList["inputs"] | null>(null);
  const hintId = useId();

  useEffect(() => {
    let gone = false;
    listAudioDevices()
      .then((devices) => {
        if (!gone) setInputs(devices?.inputs ?? []);
      })
      .catch(() => {
        // No list: the saved choice and the default microphone are still offered.
        if (!gone) setInputs([]);
      });
    return () => {
      gone = true;
    };
  }, []);

  const options = deviceOptions(
    inputs ?? [],
    value,
    t("audio:device.defaultMic"),
    (name) => t("audio:device.notConnected", { name }),
    t("audio:device.defaultMark"),
  );

  return (
    <div className="space-y-1.5" data-testid="room-mic">
      <p className="text-[11px] font-medium text-muted-foreground/70">{t("launcher:setup.roomMic")}</p>
      <Select
        label={t("launcher:setup.roomMic")}
        value={value}
        onChange={onChange}
        options={options}
        disabled={inputs === null}
        describedBy={hintId}
        className="w-full"
      />
      <p id={hintId} className="text-[10px] leading-tight text-muted-foreground/60">
        {t("launcher:setup.roomMicHint")}
      </p>
    </div>
  );
}
