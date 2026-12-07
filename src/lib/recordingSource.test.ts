import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (p: string) => `asset://localhost/${encodeURIComponent(p)}` }));

import { MAX_BLOB_BYTES, RecordingTooLargeError, recordingSource } from "./recordingSource";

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

  it("refuses a recording too large for memory before reading anything, by the known size or the announced one", async () => {
    const create = vi.spyOn(URL, "createObjectURL");
    const load = vi.fn(async () => new Response("x", { headers: { "content-length": String(MAX_BLOB_BYTES + 1) } }));
    // the size the app knows: not even requested
    await expect(recordingSource("/r/big.wav", true, load, MAX_BLOB_BYTES + 1)).rejects.toBeInstanceOf(RecordingTooLargeError);
    expect(load).not.toHaveBeenCalled();
    // the size the response announces: the body is not read
    const body = vi.spyOn(Response.prototype, "blob");
    await expect(recordingSource("/r/big.wav", true, load)).rejects.toMatchObject({ bytes: MAX_BLOB_BYTES + 1 });
    expect(body).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    // an ordinary recording still loads
    const ok = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-length": "3" } }));
    create.mockReturnValue("blob:ok");
    expect((await recordingSource("/r/a.ogg", true, ok, 3)).url).toBe("blob:ok");
    create.mockRestore();
    body.mockRestore();
  });

  it("fails with the status when the file can't be read", async () => {
    await expect(recordingSource("/r/a.ogg", true, async () => new Response("", { status: 404 }))).rejects.toThrow("HTTP 404");
  });
});
