import type { AudioDeviceList } from "../lib/types";
import type { SelectOption } from "../ui";

const DEFAULT_DEVICE = "default";

/** The options of a device list, with the saved device kept when it is unplugged. */
export function deviceOptions(
  list: AudioDeviceList["inputs"],
  saved: string,
  defaultLabel: string,
  notConnected: (name: string) => string,
  defaultMark: string,
): SelectOption[] {
  const options: SelectOption[] = [
    { value: DEFAULT_DEVICE, label: defaultLabel },
    ...list.map((d) => ({ value: d.id, label: d.is_default ? `${d.name} (${defaultMark})` : d.name })),
  ];
  if (saved !== DEFAULT_DEVICE && !list.some((d) => d.id === saved)) {
    options.push({ value: saved, label: notConnected(saved) });
  }
  return options;
}
