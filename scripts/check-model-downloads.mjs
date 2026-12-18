#!/usr/bin/env node
// Compares the SHA-256 pinned for every speech model in
// src-tauri/src/stt/local_engines/model_registry.rs with what the host says the file is now:
// GitHub's `digest` of the release asset, or Hugging Face's `x-linked-etag` (the LFS SHA-256).
// Release assets and `resolve/main` links are mutable: sherpa-onnx replaced the Parakeet TDT 0.6B
// v3 archive on 2026-12-14 and every download failed its checksum until NexQ pinned the new one.
//
// Run it before every release (needs the network, not run in CI):
//   node scripts/check-model-downloads.mjs        (set GITHUB_TOKEN to avoid the API rate limit)
// Exit code 1 when a pinned checksum differs from the host's; a file the host gives no digest for
// (older GitHub assets) is listed as "no digest" and does not fail the run. Nothing is downloaded.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const REGISTRY = join(dirname(fileURLToPath(import.meta.url)), "..", "src-tauri", "src", "stt", "local_engines", "model_registry.rs");

/** Every `ModelDefinition { ... }` that has a model_id, a download_url and a sha256. */
export function parseRegistry(source) {
  const models = [];
  for (const block of source.split("ModelDefinition {").slice(1)) {
    const id = /model_id:\s*(?:"([^"]+)"|([A-Z_]+))/.exec(block);
    const url = /download_url:\s*"([^"]+)"/.exec(block);
    const sha = /sha256:\s*"([0-9a-f]{64})"/.exec(block);
    if (!id || !url || !sha) continue;
    models.push({ id: id[1] ?? id[2], url: url[1], sha256: sha[1] });
  }
  return models;
}

/** Where to ask for the file's current checksum, or null for a host this script does not know. */
export function locate(url) {
  const gh = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\/download\/([^/]+)\/([^/?]+)$/.exec(url);
  if (gh) return { host: "github", repo: gh[1], tag: gh[2], asset: decodeURIComponent(gh[3]) };
  if (/^https:\/\/huggingface\.co\/.+\/resolve\//.test(url)) return { host: "huggingface", url };
  return null;
}

const headers = { "user-agent": "nexq-check-model-downloads", accept: "application/vnd.github+json", ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };

async function githubAssets(repo, tag) {
  const release = await fetch(`https://api.github.com/repos/${repo}/releases/tags/${tag}`, { headers });
  if (!release.ok) throw new Error(`GitHub answered ${release.status} for release ${repo}@${tag}`);
  const { id } = await release.json();
  const assets = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/${id}/assets?per_page=100&page=${page}`, { headers });
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for the assets of ${repo}@${tag}`);
    const batch = await res.json();
    assets.push(...batch);
    if (batch.length < 100) return assets;
  }
}

/** The host's current SHA-256 of the file (lowercase hex), or "" when it states none. */
async function currentDigest(where, cache) {
  if (where.host === "github") {
    const key = `${where.repo}@${where.tag}`;
    cache[key] ??= await githubAssets(where.repo, where.tag);
    const asset = cache[key].find((a) => a.name === where.asset);
    if (!asset) throw new Error(`the asset ${where.asset} is gone from ${key}`);
    return (asset.digest ?? "").replace(/^sha256:/, "");
  }
  const res = await fetch(where.url, { method: "HEAD", redirect: "manual", headers: { "user-agent": headers["user-agent"] } });
  if (res.status >= 400) throw new Error(`Hugging Face answered ${res.status}`);
  return (res.headers.get("x-linked-etag") ?? "").replaceAll('"', "").toLowerCase();
}

async function main() {
  const models = parseRegistry(readFileSync(REGISTRY, "utf8"));
  const cache = {};
  const seen = new Set();
  let bad = 0;
  for (const model of models) {
    if (seen.has(model.url)) continue;
    seen.add(model.url);
    const where = locate(model.url);
    let verdict;
    try {
      if (!where) verdict = "SKIP  unknown host";
      else {
        const digest = await currentDigest(where, cache);
        if (!digest) verdict = "NODIGEST  the host states no checksum";
        else if (digest === model.sha256) verdict = "ok";
        else {
          bad++;
          verdict = `MISMATCH  pinned ${model.sha256}\n      host   ${digest}`;
        }
      }
    } catch (e) {
      bad++;
      verdict = `ERROR  ${e.message}`;
    }
    console.log(`${model.id}: ${verdict}`);
  }
  console.log(bad ? `\n${bad} problem(s): verify the new file, then update sha256 and size_bytes in model_registry.rs` : "\nevery pinned checksum matches the host");
  process.exitCode = bad ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
