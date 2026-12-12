// Guard: the window calls a command only through src/lib/invoke.ts, so a coded backend error
// always arrives as a BackendError. The logger needs Tauri's own invoke (it must not depend on
// the code that can fail while reporting a failure). The area picker window (src/screen-picker) is
// the other exception: it runs none of the app (no i18n, no stores) so that it opens fast, and it
// shows no backend error text, so it has no use for a BackendError.

import { describe, expect, it } from "vitest";

const sources = import.meta.glob<string>(["../**/*.{ts,tsx}", "!../**/*.test.{ts,tsx}"], {
  query: "?raw",
  import: "default",
  eager: true,
});

const RAW_INVOKE = /import\s*\{[^}]*\binvoke\b[^}]*\}\s*from\s*["']@tauri-apps\/api\/core["']/;

describe("who may import Tauri's raw invoke", () => {
  it("only src/lib/invoke.ts, src/lib/logger.ts and the area picker window", () => {
    const found = Object.entries(sources)
      .filter(([, text]) => RAW_INVOKE.test(text))
      .map(([key]) => key.replace(/^\.\.\//, "").replace(/^\.\//, "lib/"))
      .sort();
    expect(found).toEqual(["lib/invoke.ts", "lib/logger.ts", "screen-picker/main.tsx"]);
  });
});
