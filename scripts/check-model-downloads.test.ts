import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript script
import { locate, parseRegistry } from "./check-model-downloads.mjs";

describe("check-model-downloads (offline parts)", () => {
  const models = parseRegistry(readFileSync("src-tauri/src/stt/local_engines/model_registry.rs", "utf8")) as { id: string; url: string; sha256: string }[];

  it("reads every pinned download of the registry", () => {
    expect(models.length).toBeGreaterThanOrEqual(15);
    const parakeet = models.find((m) => m.id === "parakeet-tdt-0.6b-v3-int8");
    expect(parakeet?.url).toContain("/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2");
    expect(parakeet?.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("knows where to ask for each host's checksum", () => {
    expect(locate("https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/a.tar.bz2")).toEqual({ host: "github", repo: "k2-fsa/sherpa-onnx", tag: "asr-models", asset: "a.tar.bz2" });
    expect(locate("https://huggingface.co/o/r/resolve/main/f.bin")?.host).toBe("huggingface");
    expect(locate("https://example.com/f.bin")).toBeNull();
    expect(models.every((m) => locate(m.url) !== null)).toBe(true);
  });
});
