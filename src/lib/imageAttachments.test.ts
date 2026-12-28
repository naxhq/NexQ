import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ALLOWED_IMAGE_TYPES,
  imageTooLarge,
  MAX_IMAGES,
  MAX_IMAGE_BASE64_LEN,
  MAX_IMAGE_EDGE,
  MAX_INPUT_BYTES,
  base64Length,
  clipboardHasText,
  fitWithin,
  imageFilesFrom,
  providerReadsImages,
  canAttachImages,
  imageNote,
  imageRefusal,
  imageSupportKey,
  imageVision,
  imageProblem,
  prepareImage,
  previewSrc,
  readImage,
} from "./imageAttachments";

describe("imageProblem", () => {
  it("accepts the image types Claude takes", () => {
    for (const type of ALLOWED_IMAGE_TYPES) {
      expect(imageProblem({ type, size: 1000 }, 0)).toBeNull();
    }
  });

  it("refuses other types, big files and a fourth image", () => {
    expect(imageProblem({ type: "image/bmp", size: 10 }, 0)).toMatch(/PNG, JPEG/);
    expect(imageProblem({ type: "application/pdf", size: 10 }, 0)).toMatch(/PNG, JPEG/);
    expect(imageProblem({ type: "image/png", size: MAX_INPUT_BYTES + 1 }, 0)).toBe(imageTooLarge());
    // A 4K screenshot is bigger than 5 MB as a file but shrinks to fit.
    expect(imageProblem({ type: "image/png", size: 8 * 1024 * 1024 }, 0)).toBeNull();
    expect(imageProblem({ type: "image/png", size: 10 }, MAX_IMAGES)).toMatch(/up to 3/);
  });
});

describe("imageFilesFrom", () => {
  const item = (kind: string, type: string, file: File | null) => ({ kind, type, getAsFile: () => file });

  it("returns only the image files on the clipboard", () => {
    const png = new File(["x"], "shot.png", { type: "image/png" });
    const data = {
      items: [item("string", "text/plain", null), item("file", "image/png", png), item("file", "text/csv", null)],
    } as unknown as DataTransfer;
    expect(imageFilesFrom(data)).toEqual([png]);
  });

  it("copes with no clipboard data", () => {
    expect(imageFilesFrom(null)).toEqual([]);
  });
});

describe("readImage", () => {
  it("returns the base64 body without the data: prefix", async () => {
    const file = new File(["hello"], "a.png", { type: "image/png" });
    const image = await readImage(file);
    expect(image).toEqual({ media_type: "image/png", data: btoa("hello") });
    expect(previewSrc(image)).toBe(`data:image/png;base64,${btoa("hello")}`);
  });
});

describe("fitWithin and base64Length", () => {
  it("shrinks the long edge to the limit and never scales up", () => {
    expect(fitWithin(1000, 9000)).toEqual({ width: 174, height: MAX_IMAGE_EDGE });
    expect(fitWithin(4000, 3000)).toEqual({ width: MAX_IMAGE_EDGE, height: 1176 });
    expect(fitWithin(1568, 800)).toEqual({ width: 1568, height: 800 });
    expect(fitWithin(300, 200)).toEqual({ width: 300, height: 200 });
    expect(fitWithin(10000, 1)).toEqual({ width: MAX_IMAGE_EDGE, height: 1 });
  });

  it("counts base64 text like btoa does", () => {
    expect(base64Length(0)).toBe(0);
    expect(base64Length(5)).toBe(btoa("hello").length);
    expect(base64Length(6)).toBe(btoa("hellos").length);
  });
});

describe("prepareImage", () => {
  type Encoded = { width: number; height: number; type: string; quality?: number };
  let encoded: Encoded[] = [];

  /** A decoded image of `width` x `height`; the canvas encodes to `bytesFor(type)` bytes. */
  function stubCanvas(width: number, height: number, bytesFor: (type: string) => number) {
    encoded = [];
    vi.stubGlobal("createImageBitmap", async () => ({ width, height, close: () => {} }));
    const ctx = { drawImage: vi.fn(), fillRect: vi.fn(), fillStyle: "" };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
      this: HTMLCanvasElement,
      callback: BlobCallback,
      type?: string,
      quality?: unknown,
    ) {
      encoded.push({ width: this.width, height: this.height, type: type ?? "", quality: quality as number | undefined });
      callback(new Blob([new Uint8Array(bytesFor(type ?? ""))], { type }));
    });
    return ctx;
  }

  const file = (bytes: number, type = "image/png") => new File([new Uint8Array(bytes)], "x", { type });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends a small image within the edge limit as pasted", async () => {
    stubCanvas(800, 600, () => 1);
    const small = new File(["hello"], "a.png", { type: "image/png" });
    expect(await prepareImage(small)).toEqual({ media_type: "image/png", data: btoa("hello") });
    expect(encoded).toEqual([]);
  });

  it("shrinks a tall 1000x9000 PNG to a long edge of 1568 and keeps it PNG", async () => {
    const ctx = stubCanvas(1000, 9000, () => 200_000);
    const image = await prepareImage(file(900_000));
    expect(encoded).toEqual([{ width: 174, height: 1568, type: "image/png", quality: undefined }]);
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 174, 1568);
    expect(image.media_type).toBe("image/png");
    expect(base64Length(200_000)).toBeLessThan(MAX_IMAGE_BASE64_LEN);
    expect(image.data.length).toBe(base64Length(200_000));
  });

  it("re-encodes a big image that fits the edge limit (a 6 MB file) without resizing it", async () => {
    stubCanvas(1500, 1000, () => 1_000_000);
    const image = await prepareImage(file(6_000_000));
    expect(encoded).toEqual([{ width: 1500, height: 1000, type: "image/png", quality: undefined }]);
    expect(image.media_type).toBe("image/png");
  });

  it("makes a GIF or WebP that needs shrinking a PNG", async () => {
    stubCanvas(4000, 3000, () => 100_000);
    expect((await prepareImage(file(2_000_000, "image/gif"))).media_type).toBe("image/png");
    expect((await prepareImage(file(2_000_000, "image/webp"))).media_type).toBe("image/png");
  });

  it("sends a small GIF or WebP as pasted, or as a PNG for a provider that needs PNG or JPEG", async () => {
    stubCanvas(100, 100, () => 1000);
    expect((await prepareImage(file(500, "image/gif"))).media_type).toBe("image/gif");
    expect((await prepareImage(file(500, "image/gif"), true)).media_type).toBe("image/png");
    expect((await prepareImage(file(500, "image/webp"))).media_type).toBe("image/webp");
    expect((await prepareImage(file(500, "image/webp"), true)).media_type).toBe("image/png");
    expect(encoded).toHaveLength(2);
    expect((await prepareImage(file(500, "image/jpeg"), true)).media_type).toBe("image/jpeg");
    expect((await prepareImage(file(500, "image/png"), true)).media_type).toBe("image/png");
    expect(encoded).toHaveLength(2);
  });

  it("encodes a JPEG as JPEG at 0.9 on a white background", async () => {
    const ctx = stubCanvas(4000, 3000, () => 300_000);
    const image = await prepareImage(file(2_000_000, "image/jpeg"));
    expect(encoded).toEqual([{ width: MAX_IMAGE_EDGE, height: 1176, type: "image/jpeg", quality: 0.9 }]);
    expect(ctx.fillRect).toHaveBeenCalled();
    expect(image.media_type).toBe("image/jpeg");
  });

  it("falls back to JPEG when the PNG is still over the 5 MB base64 limit", async () => {
    stubCanvas(4000, 3000, (type) => (type === "image/png" ? 4_000_000 : 500_000));
    const image = await prepareImage(file(9_000_000));
    expect(encoded.map((e) => e.type)).toEqual(["image/png", "image/jpeg"]);
    expect(image.media_type).toBe("image/jpeg");
    expect(image.data.length).toBeLessThanOrEqual(MAX_IMAGE_BASE64_LEN);
  });

  it("refuses an image that is still too big after shrinking", async () => {
    stubCanvas(4000, 3000, () => 4_000_000);
    await expect(prepareImage(file(9_000_000))).rejects.toThrow(imageTooLarge());
  });

  it("refuses a file the browser can't decode", async () => {
    vi.stubGlobal("createImageBitmap", async () => {
      throw new Error("bad image");
    });
    await expect(prepareImage(file(10))).rejects.toThrow("Couldn't read the image");
  });
});

describe("clipboardHasText", () => {
  const clip = (text: string) => ({ getData: () => text }) as unknown as DataTransfer;

  it("is true for a clipboard with text, false for none or blank", () => {
    expect(clipboardHasText(clip("A1\tB1"))).toBe(true);
    expect(clipboardHasText(clip(""))).toBe(false);
    expect(clipboardHasText(clip("  \n"))).toBe(false);
    expect(clipboardHasText(null)).toBe(false);
  });
});

describe("providerReadsImages", () => {
  it("is true only for the providers NexQ can send images to", () => {
    for (const takes of ["gemini", "ollama", "custom"]) expect(providerReadsImages(takes)).toBe(true);
    expect(providerReadsImages("claude_cli")).toBe(true);
    expect(providerReadsImages("opencode_cli")).toBe(true);
    for (const other of ["openai", "anthropic", "lm_studio", "groq", "openrouter", "codex_cli", "antigravity_cli", ""]) {
      expect(providerReadsImages(other)).toBe(false);
    }
  });
});

describe("images with Gemini", () => {
  it("a Gemini model reads images; another model on the same key is unknown and may still try", () => {
    const gemini = { llmProvider: "gemini", llmModel: "gemini-3.8-flash" };
    expect(imageVision(gemini)).toBe("reads");
    expect(canAttachImages(gemini)).toBe(true);
    expect(imageRefusal(gemini)).toBeNull();
    expect(imageNote(gemini)).toBeNull();
    const gemma = { llmProvider: "gemini", llmModel: "gemma-3-1b-it" };
    expect(imageVision(gemma)).toBe("unknown");
    expect(canAttachImages(gemma)).toBe(true);
    expect(imageNote(gemma)).toEqual({ tone: "info", text: "This model may not be able to read images." });
    expect(imageVision({ llmProvider: "gemini" })).toBe("unknown");
  });
});

describe("images with Ollama and a custom server: their answer decides", () => {
  const state = (llmProvider: string, support?: "reads" | "blind" | "unknown") => {
    const base = { llmProvider, llmModel: "m", customLlmBaseUrl: "http://a/v1" };
    return { ...base, modelImageSupport: support ? { [imageSupportKey(base)!]: support } : {} };
  };

  it("reads, refuses, or tries with a note", () => {
    for (const provider of ["ollama", "custom"]) {
      expect(imageVision(state(provider, "reads"))).toBe("reads");
      expect(imageNote(state(provider, "reads"))).toBeNull();
      expect(canAttachImages(state(provider, "blind"))).toBe(false);
      expect(imageRefusal(state(provider, "blind"))).toMatch(/can't see images/);
      for (const unsure of [state(provider), state(provider, "unknown")]) {
        expect(canAttachImages(unsure)).toBe(true);
        expect(imageNote(unsure)).toEqual({ tone: "info", text: "This model may not be able to read images." });
      }
    }
  });

  it("does not carry an answer over to another model or custom address", () => {
    expect(imageVision({ ...state("custom", "blind"), llmModel: "other" })).toBe("unknown");
    expect(imageVision({ ...state("custom", "blind"), customLlmBaseUrl: "http://b/v1" })).toBe("unknown");
  });

  it("asks nobody for other providers or without a model", () => {
    expect(imageSupportKey({ llmProvider: "openai", llmModel: "m" })).toBeNull();
    expect(imageSupportKey({ llmProvider: "ollama", llmModel: "" })).toBeNull();
  });
});

describe("images with OpenCode: the Fast model decides", () => {
  const entry = (value: string, takes_images?: boolean) => ({
    value,
    resolved_model: value,
    display_name: value,
    description: "",
    supports_effort: false,
    effort_levels: [],
    ...(takes_images === undefined ? {} : { takes_images }),
  });
  const state = (fast: string, catalog: ReturnType<typeof entry>[]) => ({
    llmProvider: "opencode_cli",
    cliAgentConfigs: { opencode_cli: { fast_model: fast } },
    cliAgentModels: { opencode_cli: catalog },
  });

  it("reads, can't see, or unknown, from takes_images", () => {
    expect(imageVision(state("a/x", [entry("a/x", true)]))).toBe("reads");
    expect(imageVision(state("a/x", [entry("a/x", false)]))).toBe("blind");
    expect(imageVision(state("a/x", [entry("a/x")]))).toBe("unknown");
    expect(imageVision(state("a/x", [entry("b/y", false)]))).toBe("unknown");
    expect(imageVision(state("", []))).toBe("unknown");
    expect(imageVision({ llmProvider: "claude_cli" })).toBe("reads");
    expect(imageVision({ llmProvider: "openai" })).toBe("blind");
  });

  it("only a model known to be blind stops an attachment", () => {
    expect(canAttachImages(state("a/x", [entry("a/x", false)]))).toBe(false);
    expect(canAttachImages(state("a/x", [entry("a/x", true)]))).toBe(true);
    expect(canAttachImages(state("a/x", []))).toBe(true);
    expect(canAttachImages({ llmProvider: "openai" })).toBe(false);
  });

  it("says why, in the plain words", () => {
    expect(imageRefusal(state("a/x", [entry("a/x", false)]))).toBe("This model can't see images. Pick another model in Settings > LLM Providers.");
    expect(imageRefusal({ llmProvider: "openai" })).toMatch(/Claude \(subscription\), OpenCode, Gemini, Ollama or a custom server/);
    expect(imageRefusal(state("a/x", [entry("a/x", true)]))).toBeNull();
  });

  it("notes that OpenCode drops images for a text-only model, only when it is not known", () => {
    expect(imageNote(state("a/x", [entry("a/x")]))).toEqual({ tone: "info", text: "OpenCode leaves images out when its model is text only." });
    expect(imageNote(state("a/x", [entry("a/x", true)]))).toBeNull();
    expect(imageNote(state("a/x", [entry("a/x", false)]))?.tone).toBe("warning");
    expect(imageNote({ llmProvider: "claude_cli" })).toBeNull();
  });
});
