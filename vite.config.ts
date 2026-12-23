import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig(async () => ({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  // Catalogs and other JSON become a string for JSON.parse, which the engine reads faster than an object literal.
  json: { stringify: true },
  test: {
    environment: "jsdom",
    setupFiles: ["src/test/setup.ts"],
    globals: true,
    // Whole-screen help and axe tests render a full settings tab; on a loaded machine (cargo building alongside) 5 s is too tight.
    testTimeout: 15_000,
    // The colour guard (src/lib/contrast.test.ts) reads index.css and talkingPoints.css as text; other CSS stays blank in tests.
    css: { include: [/src\/index\.css/, /src\/talking-points\/talkingPoints\.css/] },
    // Agent worktrees hold full copies of the repo.
    exclude: ["**/node_modules/**", "**/dist/**", ".claude/**"],
  },
  build: {
    // Vite 6's defaults. Vite 8's need Safari 16.4, but we support macOS 12.3 (Safari 15.4).
    target: ["es2020", "edge88", "firefox78", "chrome87", "safari14"],
    // The app, and the area picker window (a page of its own, so it opens fast).
    rollupOptions: {
      input: {
        main: path.resolve(import.meta.dirname, "index.html"),
        picker: path.resolve(import.meta.dirname, "picker.html"),
      },
    },
  },
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: false,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 5174,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
}));
