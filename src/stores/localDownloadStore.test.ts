import { beforeEach, describe, expect, it } from "vitest";
import "../i18n";
import { downloadKey, selectDownload, useLocalDownloadStore } from "./localDownloadStore";
import type { ModelDownloadProgress } from "../lib/types";

function event(over: Partial<ModelDownloadProgress> = {}): ModelDownloadProgress {
  return { engine: "whisper_cpp", model_id: "base", downloaded_bytes: 0, total_bytes: 0, percent: 0, status: "downloading", ...over };
}

beforeEach(() => useLocalDownloadStore.getState().reset());

describe("a local model download", () => {
  it("keeps the reason of a failure from its code, in the language of the window", () => {
    useLocalDownloadStore.getState().apply(event({ status: "error", code: "model.downloadHttp", params: { status: 404 }, message: "English text" }));
    const d = selectDownload(useLocalDownloadStore.getState().byKey, "whisper_cpp", "base");
    expect(d.phase).toBe("error");
    expect(d.message).toBe("The download failed: the server answered with HTTP 404.");
  });

  it("has no reason for a failure that carries none, and none for a download that is going on", () => {
    useLocalDownloadStore.getState().apply(event({ status: "error" }));
    expect(useLocalDownloadStore.getState().byKey[downloadKey("whisper_cpp", "base")].message).toBe("");
    useLocalDownloadStore.getState().apply(event({ status: "downloading", code: "model.downloadHttp" }));
    expect(useLocalDownloadStore.getState().byKey[downloadKey("whisper_cpp", "base")].message).toBe("");
  });
});
