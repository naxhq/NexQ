#!/usr/bin/env node
import { execFileSync } from "child_process";
import { readFileSync, writeFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { loadCatalogs } from "./i18n-check.mjs";
import { releaseBlockers, statusReport } from "./i18n-status.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");

const dryRun = process.argv.includes("--dry-run");
// `npm run release -- --patch`: the owner wants a patch release although the commits would make it a bigger one.
const forcePatch = process.argv.includes("--patch");

if (dryRun) {
  console.log("=== DRY RUN MODE ===\n");
}

const isWin = process.platform === "win32";

function run(cmd, args, opts = {}) {
  console.log(`  $ ${cmd} ${args.join(" ")}`);
  if (dryRun && !opts.allowInDryRun) {
    console.log("  [dry-run] skipped");
    return "";
  }
  // On Windows, npx/git are .cmd files that need shell resolution
  const resolvedCmd = isWin && !cmd.includes("/") && !cmd.includes("\\")
    ? cmd  // shell: true handles .cmd resolution
    : cmd;
  return execFileSync(resolvedCmd, args, {
    cwd: root,
    encoding: "utf8",
    shell: isWin,
    windowsVerbatimArguments: false,
    ...opts,
  });
}

// 0. Translations: every shipped language (and the six Preview languages) must be 100% before a tag
// is made, so no release goes out with English showing in a translated window. Read-only, so it also runs in a dry run.
const blockers = releaseBlockers(statusReport(loadCatalogs()));
if (blockers.length) {
  console.error("Release stopped: these languages do not have every English key yet (npm run i18n:status <code>):");
  for (const b of blockers) console.error(`  ${b.lang} ${b.name}: ${b.done} of ${b.total} keys (${b.percent}%)`);
  process.exit(1);
}
console.log("Translations: every language is at 100%.\n");

// 1. Read last git tag
let lastTag = "";
try {
  lastTag = run("git", ["describe", "--tags", "--abbrev=0"], { allowInDryRun: true }).trim();
} catch {
  console.log("  No previous tags found. This will be the first release.\n");
}

// 2. Detect bump type from conventional commits
const range = lastTag ? `${lastTag}..HEAD` : "HEAD";
let commits = "";
try {
  commits = run("git", ["log", range, "--pretty=format:%s"], { allowInDryRun: true });
} catch {
  commits = "";
}

const lines = commits.split("\n").filter(Boolean);
let bump = "patch"; // default

for (const line of lines) {
  if (line.includes("BREAKING CHANGE") || /^feat!/.test(line) || /^fix!/.test(line)) {
    bump = "major";
    break;
  }
  if (/^feat(\(.*?\))?:/.test(line)) {
    bump = "minor";
    // don't break — a later commit could be BREAKING
  }
}

if (forcePatch && bump !== "patch") {
  if (bump === "major") {
    console.error("Release stopped: --patch can't be used with a breaking change.");
    process.exit(1);
  }
  console.log(`  --patch: a patch release instead of ${bump}`);
  bump = "patch";
}

// 3. Bump package.json version
const pkgPath = join(root, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const currentVersion = pkg.version;
const [major, minor, patch] = currentVersion.split(".").map(Number);

let newVersion;
switch (bump) {
  case "major":
    newVersion = `${major + 1}.0.0`;
    break;
  case "minor":
    newVersion = `${major}.${minor + 1}.0`;
    break;
  case "patch":
  default:
    newVersion = `${major}.${minor}.${patch + 1}`;
    break;
}

console.log(`\nCurrent version: ${currentVersion}`);
console.log(`Detected bump:   ${bump} (from ${lines.length} commit(s))`);
console.log(`New version:     ${newVersion}\n`);

if (!dryRun) {
  pkg.version = newVersion;
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  console.log("  Updated package.json");
}

// 4. Generate changelog
console.log("\nGenerating changelog...");
run("npx", ["conventional-changelog", "-p", "angular", "-i", "CHANGELOG.md", "-s"]);

// 5. Sync version to other files
console.log("\nSyncing version to all files...");
run("node", ["scripts/sync-version.js"]);

// 6. Git add + commit
console.log("\nCommitting release...");
run("git", ["add", "-A"]);
run("git", ["commit", "-m", `"chore: release v${newVersion}"`]);

// 7. Tag
console.log("\nTagging...");
run("git", ["tag", `v${newVersion}`]);

// 8. Push
console.log("\nPushing...");
run("git", ["push"]);
run("git", ["push", "--tags"]);

console.log(`\n${dryRun ? "[dry-run] " : ""}Release v${newVersion} complete!`);
