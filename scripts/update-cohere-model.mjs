// Moves the Cohere Transcribe 2 Nano files in the model registry to the newest commit of the ONNX
// export, when the files NexQ downloads changed there. The app only ever downloads the commit and
// checksums in the registry, so a new model reaches users through a reviewed change, never by itself.
//
//   node scripts/update-cohere-model.mjs            update the registry
//   node scripts/update-cohere-model.mjs --check    only report
//
// .github/workflows/update-cohere-model.yml runs it every week and opens the pull request.

import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchWithRetry } from "./fetch-retry.mjs";

const REGISTRY = resolve(dirname(fileURLToPath(import.meta.url)), "../src-tauri/src/stt/local_engines/model_registry.rs");
const HUB = "https://huggingface.co";
const REPO = "onnx-community/cohere-transcribe-2.0-nano-ONNX";
const FILES_BLOCK = /pub const COHERE_NANO_FILES: &\[ModelFile\] = &\[[\s\S]*?\n\];/;
const FILE = /url: "https:\/\/huggingface\.co\/([^/"]+\/[^/"]+)\/resolve\/([0-9a-f]{40})\/([^"]+)",\s*sha256: "([0-9a-f]{64})",\s*size_bytes: ([\d_]+),/g;
const MODEL_SIZE = /(model_id: "cohere-transcribe-2\.0-nano",[^{}]*?size_bytes: )[\d_]+/;

const grouped = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, "_");

/** The files the registry pins: `{ commit, path, sha256, size }`. */
export function pinnedFiles(registry) {
  const block = registry.match(FILES_BLOCK)?.[0] ?? "";
  const files = [...block.matchAll(FILE)].map(([, repo, commit, path, sha256, size]) => ({
    repo, commit, path, sha256, size: Number(size.replaceAll("_", "")),
  }));
  const entries = block.match(/ModelFile \{/g)?.length ?? 0;
  if (!files.length || files.length !== entries || files.some((f) => f.repo !== REPO)) {
    throw new Error(`COHERE_NANO_FILES is not a list of pinned files of ${REPO}`);
  }
  if (!MODEL_SIZE.test(registry)) throw new Error("the registry entry of cohere-transcribe-2.0-nano has no size_bytes");
  return files.map(({ repo: _repo, ...file }) => file);
}

/** The same files at `commit`, with the checksums and sizes the Hub has for them. */
async function filesAt(commit, paths, get) {
  const tree = await (await get(`${HUB}/api/models/${REPO}/tree/${commit}?recursive=true`)).json();
  return Promise.all(paths.map(async (path) => {
    const entry = tree.find((e) => e.type === "file" && e.path === path);
    if (!entry) throw new Error(`${path} is gone at ${commit}: the export changed its layout`);
    // Large files are listed with their SHA-256. A small one has only a git hash, so it is read.
    if (entry.lfs) return { commit, path, sha256: entry.lfs.oid, size: entry.lfs.size };
    const bytes = Buffer.from(await (await get(`${HUB}/${REPO}/resolve/${commit}/${path}`)).arrayBuffer());
    return { commit, path, sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length };
  }));
}

/**
 * Compares the registry with the newest commit. Returns null when none of the pinned files changed (a
 * new commit that only touches the model card is not an update).
 * @param {string} registry the text of model_registry.rs
 * @param {(url: string) => Promise<Response>} get
 */
export async function findUpdate(registry, get = fetchWithRetry) {
  const pinned = pinnedFiles(registry);
  const { sha } = await (await get(`${HUB}/api/models/${REPO}`)).json();
  if (!/^[0-9a-f]{40}$/.test(sha ?? "")) throw new Error(`${REPO} has no commit id`);
  if (pinned.every((f) => f.commit === sha)) return null;

  const latest = await filesAt(sha, pinned.map((f) => f.path), get);
  const changed = latest.filter((f, i) => f.sha256 !== pinned[i].sha256);
  if (!changed.length) return null;

  if (latest.some((f) => !/^[0-9a-f]{64}$/.test(f.sha256) || !(f.size > 0))) throw new Error("the Hub sent a malformed checksum or size");
  let next = 0;
  const block = registry.match(FILES_BLOCK)[0].replace(FILE, () => {
    const f = latest[next++];
    return `url: "${HUB}/${REPO}/resolve/${sha}/${f.path}",\n        sha256: "${f.sha256}",\n        size_bytes: ${grouped(f.size)},`;
  });
  const total = (files) => files.reduce((sum, f) => sum + f.size, 0);
  return {
    from: pinned[0].commit,
    to: sha,
    changed: changed.map((f) => f.path),
    sizeBefore: total(pinned),
    sizeAfter: total(latest),
    registry: registry.replace(FILES_BLOCK, () => block).replace(MODEL_SIZE, (_, head) => head + grouped(total(latest))),
  };
}

/** The pull request's text. */
export function describeUpdate({ from, to, changed, sizeBefore, sizeAfter }) {
  const mb = (n) => Math.round(n / 1e6);
  const size = mb(sizeBefore) === mb(sizeAfter)
    ? `The download is still about ${mb(sizeAfter)} MB.`
    : `The download goes from about ${mb(sizeBefore)} MB to ${mb(sizeAfter)} MB: update docs/user-guide/ai-providers.md and THIRD_PARTY_NOTICES.md.`;
  return `The ONNX export of Cohere Transcribe 2 Nano changed. This moves the registry to the new commit, with its checksums and sizes.

- [All commits of the export](${HUB}/${REPO}/commits/main)
- From [\`${from.slice(0, 8)}\`](${HUB}/${REPO}/tree/${from}) to [\`${to.slice(0, 8)}\`](${HUB}/${REPO}/tree/${to})
- Changed files: ${changed.map((p) => `\`${p}\``).join(", ")}
- ${size}

Nothing has run the new files yet. Before merging:

- [ ] Run the \`cohere_smoke\` test in \`src-tauri/src/stt/ort_streaming/cohere.rs\` on the new files (its comment has the command)
- [ ] Download the model in the app and transcribe something
- [ ] Close and reopen this pull request: GitHub does not start CI for one that a workflow opened
`;
}

async function main() {
  const update = await findUpdate(readFileSync(REGISTRY, "utf8"));
  if (!update) return console.log("Cohere Transcribe 2 Nano is up to date.");
  console.log(describeUpdate(update));
  if (process.argv.includes("--check")) return;
  writeFileSync(REGISTRY, update.registry);
  if (process.env.PR_BODY_FILE) writeFileSync(process.env.PR_BODY_FILE, describeUpdate(update));
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `commit=${update.to}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
