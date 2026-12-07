import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (p: string) => `asset://localhost/${encodeURIComponent(p)}` }));

import { recordingSource } from "./recordingSource";

describe("recordingSource", () => {
  it("streams the asset URL on Windows and macOS, without reading anything", () => {
    const load = vi.fn();
    const source = recordingSource("C:/rec/a.ogg", false, load);
    expect(source).not.toBeInstanceOf(Promise);
    expect((source as { url: string }).url).toBe("asset://localhost/C%3A%2Frec%2Fa.ogg");
    expect((source as { preload: string }).preload).toBe("metadata");
    expect(load).not.toHaveBeenCalled();
  });

  it("reads the file through the asset protocol on Linux and plays it from a Blob URL of the right type", async () => {
    const blobs: Blob[] = [];
    const create = vi.spyOn(URL, "createObjectURL").mockImplementation((b) => { blobs.push(b as Blob); return "blob:x"; });
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const load = vi.fn(async () => new Response(new Uint8Array([1, 2, 3])));

    const ogg = await recordingSource("/r/a.ogg", true, load);
    expect(load).toHaveBeenCalledWith("asset://localhost/%2Fr%2Fa.ogg");
    expect(ogg.url).toBe("blob:x");
    // in memory already, and "metadata" stalls WebKitGTK after a pause or a seek
    expect(ogg.preload).toBe("auto");
    expect(blobs[0].type).toBe("audio/ogg");
    expect(blobs[0].size).toBe(3);
    ogg.release();
    ogg.release();
    expect(revoke).toHaveBeenCalledTimes(1);

    await recordingSource("/r/b.WAV", true, load);
    expect(blobs[1].type).toBe("audio/wav");
    create.mockRestore();
    revoke.mockRestore();
  });

  it("fails with the status when the file can't be read", async () => {
    await expect(recordingSource("/r/a.ogg", true, async () => new Response("", { status: 404 }))).rejects.toThrow("HTTP 404");
  });
});
