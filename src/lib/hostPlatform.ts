import { arch as osArch, platform as osPlatform } from "@tauri-apps/plugin-os";
import { isLinuxPlatform, isMacPlatform } from "./shortcutLabel";

export type HostOs = "windows" | "macos" | "linux";

/** The plugin reads values Tauri injects at startup; outside the app (tests, a plain browser) it throws. */
function fromPlugin<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

/** The OS NexQ runs on, from the OS plugin, or from the user agent when the plugin is not there. */
export function hostOs(platform: string | undefined = fromPlugin(osPlatform)): HostOs {
  if (platform === "windows" || platform === "macos" || platform === "linux") return platform;
  return isMacPlatform() ? "macos" : isLinuxPlatform() ? "linux" : "windows";
}

/**
 * The CPU architecture NexQ was built for, as Rust names it ("x86_64", "aarch64"), or null when it
 * is not known. The user agent cannot tell: WebKit on Apple Silicon still reports an Intel Mac.
 */
export function hostArch(arch: string | undefined = fromPlugin(osArch)): string | null {
  return arch || null;
}

const OS_NAMES: Record<HostOs, string> = { windows: "Windows", macos: "macOS", linux: "Linux" };
const ARCH_NAMES: Record<string, string> = { x86_64: "x64", aarch64: "ARM64", x86: "x86", arm: "ARM" };

/** The short platform name for the About page, e.g. "Windows x64", "macOS ARM64" or "Linux x64". */
export function platformLabel(os: HostOs = hostOs(), arch: string | null = hostArch()): string {
  const name = OS_NAMES[os];
  if (!arch) return name;
  return `${name} ${ARCH_NAMES[arch] ?? arch}`;
}
