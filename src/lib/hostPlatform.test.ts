import { afterEach, describe, expect, it, vi } from "vitest";
import { hostArch, hostOs, platformLabel } from "./hostPlatform";

const UA = {
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Edg/131.0",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)",
  linux: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)",
};

afterEach(() => vi.unstubAllGlobals());

describe("hostOs", () => {
  it("takes the OS plugin's answer", () => {
    expect(hostOs("windows")).toBe("windows");
    expect(hostOs("macos")).toBe("macos");
    expect(hostOs("linux")).toBe("linux");
  });

  it("falls back to the user agent outside the app", () => {
    vi.stubGlobal("navigator", { userAgent: UA.linux });
    expect(hostOs(undefined)).toBe("linux");
    vi.stubGlobal("navigator", { userAgent: UA.mac });
    expect(hostOs(undefined)).toBe("macos");
    vi.stubGlobal("navigator", { userAgent: UA.windows });
    expect(hostOs(undefined)).toBe("windows");
  });

  it("is read from the plugin when no value is passed (and does not throw without it)", () => {
    vi.stubGlobal("navigator", { userAgent: UA.linux });
    expect(hostOs()).toBe("linux");
  });
});

describe("hostArch", () => {
  it("keeps the architecture as Rust names it", () => {
    expect(hostArch("x86_64")).toBe("x86_64");
    expect(hostArch("aarch64")).toBe("aarch64");
  });

  it("is unknown rather than guessed when the plugin is not there", () => {
    expect(hostArch(undefined)).toBeNull();
    expect(hostArch("")).toBeNull();
    expect(hostArch()).toBeNull();
  });
});

describe("platformLabel", () => {
  it("names each OS with its architecture", () => {
    expect(platformLabel("windows", "x86_64")).toBe("Windows x64");
    expect(platformLabel("macos", "aarch64")).toBe("macOS ARM64");
    expect(platformLabel("linux", "x86_64")).toBe("Linux x64");
  });

  it("shows an unlisted architecture as it is, and the OS alone when the architecture is unknown", () => {
    expect(platformLabel("linux", "riscv64")).toBe("Linux riscv64");
    expect(platformLabel("macos", null)).toBe("macOS");
  });
});
