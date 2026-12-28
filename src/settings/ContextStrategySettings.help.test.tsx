import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ipc = vi.hoisted(() => ({
  getGeminiCacheStatus: vi.fn(async (): Promise<unknown> => null),
  createGeminiContextCache: vi.fn(async () => ({})),
  deleteGeminiContextCache: vi.fn(async () => {}),
}));
vi.mock("../lib/ipc", async (orig) => ({ ...(await orig<typeof import("../lib/ipc")>()), ...ipc }));
vi.mock("../hooks/useRagEvents", () => ({ useRagEvents: () => {} }));

import { ContextStrategySettings } from "./ContextStrategySettings";
import { useConfigStore } from "../stores/configStore";
import { useRagStore } from "../stores/ragStore";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import type { RagConfig } from "../lib/types";

const RAG: RagConfig = {
  enabled: true,
  embedding_model: "nomic-embed-text",
  ollama_url: "http://localhost:11434",
  batch_size: 32,
  chunk_size: 512,
  chunk_overlap: 64,
  splitting_strategy: "recursive",
  top_k: 5,
  search_mode: "hybrid",
  similarity_threshold: 0.3,
  semantic_weight: 0.7,
  include_transcript: false,
  embedding_dimensions: 768,
};

const noop = vi.fn(async () => {});

beforeEach(() => {
  useRagStore.setState({
    ragConfig: RAG,
    indexStatus: { indexed_files: 2, total_files: 3, total_chunks: 40, total_tokens: 12000, last_indexed_at: "2026-01-02T10:00:00Z" } as never,
    ollamaStatus: { connected: true, models: ["nomic-embed-text:latest"] } as never,
    isIndexing: false,
    indexProgress: null,
    isPullingModel: false,
    pullProgress: null,
    isCheckingConnection: false,
    indexStale: false,
    loadRagConfig: noop,
    refreshIndexStatus: noop,
    checkOllamaStatus: noop,
    saveRagConfig: noop,
    saveRagConfigWithStaleCheck: noop,
    rebuildIndex: noop,
    clearIndex: noop,
    pullModel: noop,
  });
  ipc.getGeminiCacheStatus.mockImplementation(async () => null);
});

afterEach(cleanup);

it("saves the BGE-M3 dimension with the model and checks the existing index", () => {
  useConfigStore.setState({ contextStrategy: "local_rag" });
  const save = vi.fn(async () => {});
  useRagStore.setState({ saveRagConfigWithStaleCheck: save });
  render(<ContextStrategySettings />);
  fireEvent.click(screen.getByRole("combobox", { name: "Embedding Model" }));
  fireEvent.click(screen.getByRole("option", { name: "bge-m3 (1024d)" }));
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ embedding_model: "bge-m3", embedding_dimensions: 1024 }),
    RAG,
  );
});

describe("ContextStrategySettings help coverage", () => {
  it("strategy choice only (nothing chosen yet)", () => {
    useConfigStore.setState({ contextStrategy: "stuffing" });
    const { container } = render(<ContextStrategySettings />);
    expectHelpOnEveryControl(container, {});
  });

  it("local RAG, connected, index built, advanced closed", () => {
    useConfigStore.setState({ contextStrategy: "local_rag" });
    const { container } = render(<ContextStrategySettings />);
    expectHelpOnEveryControl(container, {});
  });

  it("local RAG with advanced settings open and a stale index", () => {
    useConfigStore.setState({ contextStrategy: "local_rag" });
    useRagStore.setState({ indexStale: true });
    const { container } = render(<ContextStrategySettings />);
    fireEvent.click(screen.getByRole("button", { name: "Advanced Settings" }));
    expect(screen.getByRole("slider", { name: "Chunk Size" })).toBeTruthy();
    expectHelpOnEveryControl(container, {});
  });

  it("local RAG while disconnected, pulling a model and indexing", () => {
    useConfigStore.setState({ contextStrategy: "local_rag" });
    useRagStore.setState({
      ollamaStatus: { connected: false, models: [] } as never,
      isPullingModel: true,
      pullProgress: { status: "pulling", total: 100, completed: 40 },
      isIndexing: true,
      indexProgress: { status: "Embedding", filesDone: 1, filesTotal: 3, chunksDone: 4 } as never,
    });
    const { container } = render(<ContextStrategySettings />);
    expectHelpOnEveryControl(container, {});
  });

  it("Gemini cache, not created", async () => {
    useConfigStore.setState({ contextStrategy: "gemini_cache" });
    const { container } = render(<ContextStrategySettings />);
    await waitFor(() => expect(ipc.getGeminiCacheStatus).toHaveBeenCalled());
    expect(screen.getByText("Create Cache from Context Docs")).toBeTruthy();
    expectHelpOnEveryControl(container, {});
  });

  it("Gemini cache, active", async () => {
    useConfigStore.setState({ contextStrategy: "gemini_cache" });
    ipc.getGeminiCacheStatus.mockImplementation(async () => ({
      name: "cachedContents/x",
      model: "models/gemini-2.0-flash-001",
      expire_time: "2026-01-02T12:00:00Z",
      total_token_count: 1234,
    }));
    const { container } = render(<ContextStrategySettings />);
    await waitFor(() => expect(screen.getByText("Cached context")).toBeTruthy());
    expectHelpOnEveryControl(container, {});
  });
});
