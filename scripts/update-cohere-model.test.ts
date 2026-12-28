// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript build script
import { describeUpdate, findUpdate, pinnedFiles } from "./update-cohere-model.mjs";

// The real registry, so a change of its layout that the script can't read fails here and not in the weekly run.
const registry = readFileSync("src-tauri/src/stt/local_engines/model_registry.rs", "utf8");
const pinned = pinnedFiles(registry) as { commit: string; path: string; sha256: string; size: number }[];
const NEW = "f".repeat(40);
const tokenizer = "a new tokenizer";

/** The Hub at commit `sha`: large files as pinned unless `lfs` says otherwise, the tokenizer as given. */
function hub(sha: string, lfs: Record<string, { oid: string; size: number }> = {}, missing?: string) {
  const urls: string[] = [];
  const get = async (url: string) => {
    urls.push(url);
    if (url.includes("/tree/")) {
      return Response.json(pinned.filter((f) => f.path !== missing).map((f) => ({
        type: "file", path: f.path, size: f.size,
        ...(f.path === "tokenizer.json" ? {} : { lfs: lfs[f.path] ?? { oid: f.sha256, size: f.size } }),
      })));
    }
    return url.includes("/resolve/") ? new Response(tokenizer) : Response.json({ sha });
  };
  return { get, urls };
}

describe("findUpdate", () => {
  it("has nothing to do at the pinned commit", async () => {
    const { get, urls } = hub(pinned[0].commit);
    expect(await findUpdate(registry, get)).toBeNull();
    expect(urls).toHaveLength(1);
  });

  it("ignores a commit that leaves the pinned files alone", async () => {
    const sha256 = createHash("sha256").update(tokenizer).digest("hex");
    const same = registry.replace(pinned.find((f) => f.path === "tokenizer.json")!.sha256, sha256);
    expect(await findUpdate(same, hub(NEW).get)).toBeNull();
  });

  it("moves every file to the new commit, with the new checksums and total size", async () => {
    const path = "onnx/encoder_model_q4.onnx_data";
    const update = await findUpdate(registry, hub(NEW, { [path]: { oid: "a".repeat(64), size: 1_234_567 } }).get);

    expect(update.changed).toEqual([path, "tokenizer.json"]);
    const files = pinnedFiles(update.registry) as typeof pinned;
    expect(files.map((f) => f.path)).toEqual(pinned.map((f) => f.path));
    expect(files.every((f) => f.commit === NEW)).toBe(true);
    expect(files.find((f) => f.path === path)).toMatchObject({ sha256: "a".repeat(64), size: 1_234_567 });
    expect(files.find((f) => f.path === "tokenizer.json")!.size).toBe(tokenizer.length);
    const total = files.reduce((sum, f) => sum + f.size, 0);
    expect(update.registry).toMatch(new RegExp(`cohere-transcribe-2\\.0-nano",[^{}]*size_bytes: ${total.toLocaleString("en").replaceAll(",", "_")},`));
    // Only the pins and sizes change.
    expect(update.registry.split("\n")).toHaveLength(registry.split("\n").length);
    expect(describeUpdate(update)).toContain("update docs/user-guide/ai-providers.md");
  });

  it("fails when a file it needs is gone", async () => {
    await expect(findUpdate(registry, hub(NEW, {}, "onnx/encoder_model_q4.onnx").get)).rejects.toThrow("is gone");
  });
});
