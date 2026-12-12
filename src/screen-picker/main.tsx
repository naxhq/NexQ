// Entry of the area picker window (picker.html). It does not load the app: no
// stores, no i18n, no hooks. The backend gives it the hint line (already in the
// user's language) and the frozen picture of its monitor, and takes the answer.
import React from "react";
import ReactDOM from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { ScreenPicker, type PickerFrame, type PickerSelection } from "./ScreenPicker";

interface PickerInfo {
  hint: string;
  width: number;
  height: number;
}

/** 8 bytes (width, height as little-endian u32), then the pixels as RGBA. */
export function parseFrame(buffer: ArrayBuffer): PickerFrame {
  const header = new DataView(buffer, 0, 8);
  const width = header.getUint32(0, true);
  const height = header.getUint32(4, true);
  return { width, height, rgba: new Uint8ClampedArray(buffer, 8, width * height * 4) };
}

const cancel = () => void invoke("screen_picker_cancel").catch(() => {});
const whole = () => void invoke("screen_picker_whole").catch(() => {});
const select = (selection: PickerSelection) => invoke<boolean>("screen_picker_submit", { selection });
const ready = () => void invoke("screen_picker_ready").catch(() => {});

const root = ReactDOM.createRoot(document.getElementById("root")!);
const show = (hint: string, frame: PickerFrame | null) =>
  root.render(
    <React.StrictMode>
      <ScreenPicker hint={hint} frame={frame} onDrawn={ready} onSelect={select} onWhole={whole} onCancel={cancel} />
    </React.StrictMode>,
  );

// The picture comes as raw bytes next to the hint; the window is shown by the backend once it is drawn.
Promise.all([invoke<PickerInfo>("screen_picker_info"), invoke<ArrayBuffer>("screen_picker_frame")])
  .then(([info, buffer]) => show(info.hint, parseFrame(buffer)))
  .catch((error) => {
    console.error("screen picker: couldn't load", error);
  });
