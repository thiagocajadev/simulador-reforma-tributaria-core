#!/usr/bin/env node

/**
 * check-update: tells the agent at session start whether a newer release of
 * the kit exists, and what the project may do about it.
 *
 * The router runs it as Session Start step 4. It finds the project root (the
 * folder holding `.ai/.sdg-manifest.json`, searched upward), asks the npm
 * registry at most once a day through `tmp/sdg/update-check.json`, and judges
 * the answer every session with `auto-update-policy.mjs`, which `update --auto`
 * also reads. It prints at most two lines, or one JSON object with `--json`,
 * and always exits 0: the check never blocks a session.
 *
 * why: the verdict is computed here and the agent only acts on it, so a
 * release reaches a command line only as the plain `x.y.z` the policy checked.
 */

import fileSystem from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { AutoUpdatePolicy } from "./auto-update-policy.mjs";
import { SessionMode } from "./session-mode.mjs";

const MANIFEST_FILE = path.join(".ai", ".sdg-manifest.json");
const CACHE_FILE = path.join("tmp", "sdg", "update-check.json");
const CACHE_LIFETIME_MS = 24 * 60 * 60 * 1000;
const CHANGELOG_URL =
  "https://github.com/thiagocajadev/spec-driven-guide/blob/main/CHANGELOG.md";
// why: the manifest and the cache are files anyone can write, so a version
// read from either passes the registry's own rule before it is trusted.
const PLAIN_VERSION = /^\d{1,9}\.\d{1,9}\.\d{1,9}$/;
const MAX_DETAIL_CHARS = 160;
const NO_SELECTION = { eligible: null, cooling: null, newerMajor: null };
const CLEAN_TREE = { isTreeDirty: false, detail: "", dirtyFiles: [] };
const REGISTRY_SKIP_REASONS = {
  unreachable: "offline",
  invalid: "offline",
  oversized: "oversized",
};

async function run() {
  await printUpdateCheck();
}

async function printUpdateCheck() {
  const report = await checkForUpdate();
  const isJson = process.argv.slice(2).includes("--json");

  const output = isJson
    ? JSON.stringify(report)
    : formatReport(report).join("\n");

  console.log(output);
}

/**
 * why: the check never blocks a session, so a failure nobody foresaw is
 * reported as a skipped check with its cause, never thrown to the harness.
 */
async function checkForUpdate(dependencies = {}) {
  const tools = resolveTools(dependencies);

  try {
    const report = await evaluateUpdate(tools);
    return report;
  } catch (error) {
    const failedReport = {
      verdict: "skipped",
      reason: "error",
      detail: error?.message ?? String(error),
    };

    return failedReport;
  }
}

function resolveTools(dependencies) {
  const tools = {
    cwd: process.cwd(),
    env: process.env,
    now: Date.now(),
    fetchUrl: fetch,
    runGit: undefined,
    isTaskInProgress: SessionMode.isTaskInProgress,
    ...dependencies,
  };

  return tools;
}

async function evaluateUpdate(tools) {
  const settings = AutoUpdatePolicy.readSettings(tools.env);
  const switchVerdict = AutoUpdatePolicy.decide({
    settings,
    selection: NO_SELECTION,
    project: {},
  });

  if (switchVerdict.verdict === "skipped") {
    return switchVerdict;
  }

  const install = readInstall(tools.cwd);
  if (install === null) {
    const noManifestReport = { verdict: "skipped", reason: "no-manifest" };
    return noManifestReport;
  }

  const answer = await readReleasesThroughCache(install.projectRoot, tools);
  if (answer.outcome !== "found") {
    const registryReport = {
      verdict: "skipped",
      reason: REGISTRY_SKIP_REASONS[answer.outcome] ?? "offline",
      detail: answer.detail,
    };

    return registryReport;
  }

  const report = judgeReleases({ settings, install, answer, tools });
  return report;
}

function judgeReleases({ settings, install, answer, tools }) {
  const selection = AutoUpdatePolicy.selectCandidate({
    releases: answer.releases,
    installedVersion: install.installedVersion,
    now: tools.now,
  });

  // why: git is asked only when a release could apply; most sessions have none.
  const treeState = selection.eligible
    ? AutoUpdatePolicy.readDirtyInstallFiles({
        projectRoot: install.projectRoot,
        runGit: tools.runGit,
      })
    : CLEAN_TREE;

  const verdict = AutoUpdatePolicy.decide({
    settings,
    selection,
    project: {
      autoUpdate: install.autoUpdate,
      isTaskInProgress: tools.isTaskInProgress(install.projectRoot),
      isTreeDirty: treeState.isTreeDirty,
    },
  });

  const treeDetail =
    verdict.reason === "dirty-tree"
      ? { dirtyFiles: treeState.dirtyFiles, detail: treeState.detail }
      : {};

  const report = {
    ...verdict,
    installedVersion: install.installedVersion,
    ...treeDetail,
  };

  return report;
}

/**
 * why: a manifest that cannot be read, or that records a version the policy
 * cannot compare, is no install the check can judge: `no-manifest`.
 */
function readInstall(startDirectory) {
  const projectRoot = findProjectRoot(path.resolve(startDirectory));
  if (projectRoot === null) {
    const noInstall = null;
    return noInstall;
  }

  let manifest;

  try {
    manifest = JSON.parse(
      fileSystem.readFileSync(path.join(projectRoot, MANIFEST_FILE), "utf8"),
    );
  } catch {
    const unreadableInstall = null;
    return unreadableInstall;
  }

  const installedVersion = String(manifest?.sdgAgentVersion ?? "");
  if (!PLAIN_VERSION.test(installedVersion)) {
    const unreadableVersion = null;
    return unreadableVersion;
  }

  const install = {
    projectRoot,
    installedVersion,
    autoUpdate: manifest.selections?.autoUpdate,
  };

  return install;
}

function findProjectRoot(directory) {
  if (fileSystem.existsSync(path.join(directory, MANIFEST_FILE))) {
    return directory;
  }

  const parentDirectory = path.dirname(directory);
  const isFileSystemRoot = parentDirectory === directory;

  if (isFileSystemRoot) {
    const notFound = null;
    return notFound;
  }

  const projectRoot = findProjectRoot(parentDirectory);
  return projectRoot;
}

/**
 * why: the registry is asked once a day and the answer judged every session,
 * so a release that leaves its cooldown applies on the next session start
 * without another request. Only a found answer is kept: a registry that did
 * not answer is asked again next session.
 */
async function readReleasesThroughCache(projectRoot, tools) {
  const cachePath = path.join(projectRoot, CACHE_FILE);
  const cachedReleases = readFreshCache(cachePath, tools.now);

  if (cachedReleases !== null) {
    const cachedAnswer = { outcome: "found", releases: cachedReleases };
    return cachedAnswer;
  }

  const answer = await AutoUpdatePolicy.readReleases({
    fetchUrl: tools.fetchUrl,
  });

  if (answer.outcome === "found") {
    writeCache(cachePath, {
      checkedAt: new Date(tools.now).toISOString(),
      releases: answer.releases,
    });
  }

  return answer;
}

/**
 * Null when the cache is missing, older than a day, dated in the future, or
 * holds one release the policy would not have written.
 */
function readFreshCache(cachePath, now) {
  let cache;

  try {
    cache = JSON.parse(fileSystem.readFileSync(cachePath, "utf8"));
  } catch {
    const noCache = null;
    return noCache;
  }

  const cacheAge = now - Date.parse(cache?.checkedAt ?? "");
  const isFresh = cacheAge >= 0 && cacheAge < CACHE_LIFETIME_MS;

  const isReadable =
    Array.isArray(cache?.releases) && cache.releases.every(isCachedRelease);

  const freshReleases = isFresh && isReadable ? cache.releases : null;
  return freshReleases;
}

function isCachedRelease(release) {
  const isRelease =
    PLAIN_VERSION.test(String(release?.version)) &&
    Number.isFinite(Date.parse(release?.publishedAt ?? "")) &&
    typeof release?.isDeprecated === "boolean";

  return isRelease;
}

// why: a folder the check cannot write still gets its answer; it asks again next session.
function writeCache(cachePath, cache) {
  try {
    fileSystem.mkdirSync(path.dirname(cachePath), { recursive: true });
    fileSystem.writeFileSync(cachePath, `${JSON.stringify(cache, null, 2)}\n`);
  } catch {
    // The cache is an optimization; the verdict does not depend on it.
  }
}

/**
 * why: an error's text reaches the agent's context, so it is printed on one
 * line, capped, and a report that cannot be printed still prints a line.
 */
function formatReport(report) {
  const FORMATTERS = {
    skipped: formatSkipped,
    current: formatCurrent,
    notify: formatNotify,
    apply: formatApply,
  };

  const shownReport = { ...report, detail: toOneLine(report.detail) };

  try {
    const lines = (FORMATTERS[report.verdict] ?? formatSkipped)(shownReport);
    return lines;
  } catch {
    const fallbackLines = [
      "Update check skipped: its report could not be printed.",
    ];

    return fallbackLines;
  }
}

function toOneLine(detail) {
  const oneLine = String(detail ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_DETAIL_CHARS);

  return oneLine;
}

function formatSkipped(report) {
  const SKIP_CAUSES = {
    disabled: "SDG_AUTO_UPDATE is off",
    ci: "CI is set",
    offline: `the npm registry gave no answer (${report.detail})`,
    oversized: "the npm registry's answer passed 5 MiB",
    "no-manifest":
      "no .ai/.sdg-manifest.json with a plain x.y.z version in this folder or above it",
  };

  const cause = SKIP_CAUSES[report.reason] ?? report.detail ?? report.reason;
  const lines = [`Update check skipped: ${cause}.`];
  return lines;
}

function formatCurrent(report) {
  const lines = [
    `spec-driven-guide v${report.installedVersion} is up to date.`,
  ];

  return lines;
}

function formatNotify(report) {
  const WAIT_REASONS = {
    cooldown: `It applies on its own from ${report.eligibleOn}, ${AutoUpdatePolicy.COOLDOWN_DAYS} days after its release. Changes: ${CHANGELOG_URL}`,
    major: `A major version applies only on a message that names it. Changes: ${CHANGELOG_URL}`,
    "opted-out":
      "The manifest records autoUpdate: false, so it waits for an update the developer asks for.",
    "in-cycle":
      "A task is in progress in .ai/backlog/session.md, so it waits for a session start between cycles.",
    "dirty-tree": describeDirtyTree(report),
  };

  const lines = [announceRelease(report), WAIT_REASONS[report.reason]];
  return lines;
}

function describeDirtyTree(report) {
  const hasDirtyFiles = (report.dirtyFiles ?? []).length > 0;

  const description = hasDirtyFiles
    ? `Uncommitted changes in ${report.detail}, so it waits until they are committed.`
    : `${report.detail}, so no install file can be proven committed.`;

  return description;
}

function formatApply(report) {
  const lines = [announceRelease(report), `Apply: ${report.command}`];
  return lines;
}

function announceRelease(report) {
  const hasOtherMajor =
    report.newerMajor !== null &&
    report.newerMajor !== undefined &&
    report.newerMajor !== report.version;

  const majorNote = hasOtherMajor
    ? `, and v${report.newerMajor}, a new major`
    : "";

  const announcement = `spec-driven-guide v${report.version} is out${majorNote}; v${report.installedVersion} is installed.`;
  return announcement;
}

export const CheckUpdate = {
  CACHE_FILE,
  checkForUpdate,
  formatReport,
};

function isDirectRun() {
  if (!process.argv[1]) {
    return false;
  }

  const currentFile = fileURLToPath(import.meta.url);
  const entryFile = fileSystem.realpathSync(path.resolve(process.argv[1]));

  const isEntry = currentFile === entryFile;
  return isEntry;
}

// why: the file is copied into projects that do not have the engine, so it
// carries its own entry guard instead of importing FsUtils.bootstrapIfDirect.
if (isDirectRun()) {
  run();
}
