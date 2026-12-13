#!/usr/bin/env node
/**
 * check-scope: holds an ai-driven run's commits to its impact map.
 *
 * Usage, from a git pre-commit hook at the project root:
 *   node .ai/kit/tooling/scripts/check-scope.mjs
 *
 * During an ai-driven run (`session-mode.mjs`), every staged path, deletions
 * included, must match `## Changed` of `.ai/backlog/impact-map.md`, or be
 * `CHANGELOG.md` or under `.ai/backlog/`, which Phase END stages with every
 * cycle. A file outside the map is an impediment of the run
 * (`ai-driven.md`, Obstacle or impediment), so the commit is refused with each path named.
 *
 * `## Changed` is read as every backticked span without whitespace: braces
 * expand (`{a,b}.mjs`), a span ending in `/` or `/**` covers a directory, `*`
 * and `**` are globs, and a span with no `/` is a bare file name that matches
 * by its last segment, as `recall-backlog.mjs` reads them.
 *
 * Outside a run, in a guided cycle (`session.md` holds an `[IN_PROGRESS]`
 * task under `## Active`) whose map names paths, each staged path outside the
 * map is printed to stderr as a warning and the commit goes on: the developer
 * approves each guided commit and reads the warning. With no task in progress
 * or an idle map it says it skipped and exits 0. During a run with no map, or
 * a `## Changed` that names no path, it exits 1: the run's package requires
 * the map, and a check with nothing to compare against has not passed.
 *
 * Usage, from a git commit-msg hook, with the message file git passes:
 *   node .ai/kit/tooling/scripts/check-scope.mjs --message "$1"
 *
 * During a run it adds `Scope-Map: sha256:<12 hex>`, a digest of `## Changed`,
 * to the message's trailers. The map is local and writable, so this cannot
 * stop a run from widening its own scope; it records it. Two values across a
 * run's commits mean the map changed mid-run, and a run commit without the
 * trailer was made with the hooks off. Outside a run it writes nothing.
 */

import fileSystem from "node:fs";
import path from "node:path";
import process from "node:process";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

import { SessionMode } from "./session-mode.mjs";

const IMPACT_MAP_FILE = path.join(".ai", "backlog", "impact-map.md");
const ALWAYS_IN_SCOPE = [/^CHANGELOG\.md$/, /^\.ai\/backlog\//];
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const CHANGED_SECTION = /^## Changed\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m;
const BACKTICK_SPAN = /`([^`\s]+)`/g;
const BRACE_GROUP = /\{([^{}]*)\}/;
const DIRECTORY_SUFFIX = /\/(?:\*\*)?$/;
const GLOB_CHARACTER = /[*?]/;
const REGEX_SPECIAL = /[.+^${}()|[\]\\]/g;
const LEADING_DOT_SLASH = /^\.\//;
// why: with rename detection on, a rename lists only its new path and hides
// the old one leaving; --no-renames lists both, as a deletion and an addition.
const STAGED_ARGUMENTS = [
  "diff",
  "--cached",
  "--name-only",
  "--no-renames",
  "-z",
];
// why: a span of only globs and dots (`**`, `*`, `./**`) covers the whole
// tree, which is no scope at all.
const MATCH_ALL_SPAN = /^[*./]+$/;
const SKIPPED_MESSAGE =
  "check-scope: no ai-driven run in progress, skipped (no guided cycle with an impact map either).\n";
const UNREAD_STAGED_MESSAGE =
  "check-scope: could not read the staged paths from git; the guided warning is skipped.\n";
const MESSAGE_FLAG = "--message";
const STAMP_LENGTH = 12;

function run() {
  routeInvocation();
}

/**
 * why: with `--message`, `git interpret-trailers` places the stamp among the
 * message's other trailers and replaces an earlier one, so a retried commit
 * carries one value. Outside a run, or with no map, nothing is written.
 */
function routeInvocation() {
  const commandArguments = process.argv.slice(2);
  const messageIndex = commandArguments.indexOf(MESSAGE_FLAG);
  const projectDirectory = process.cwd();

  if (messageIndex === -1) {
    reportProjectScope(projectDirectory);
    return;
  }

  const messagePath = commandArguments[messageIndex + 1];
  const mapText = SessionMode.isAiDrivenRun(projectDirectory)
    ? readImpactMap(projectDirectory)
    : null;

  if (mapText === null) {
    return;
  }

  if (typeof messagePath !== "string") {
    process.stderr.write(
      "check-scope: --message needs the message file git passes.\n",
    );

    process.exitCode = 1;
    return;
  }

  const trailer = `Scope-Map: ${computeScopeStamp(mapText)}`;

  writeTrailer({ projectDirectory, messagePath, trailer });
}

function writeTrailer({ projectDirectory, messagePath, trailer }) {
  try {
    execFileSync(
      "git",
      [
        "interpret-trailers",
        "--in-place",
        "--if-exists",
        "replace",
        "--trailer",
        trailer,
        messagePath,
      ],
      { cwd: projectDirectory, stdio: ["ignore", "ignore", "pipe"] },
    );
  } catch (error) {
    process.stderr.write(
      `check-scope: could not add the Scope-Map trailer (${error.message.split("\n")[0]}).\n`,
    );

    process.exitCode = 1;
  }
}

/**
 * why: the digest covers `## Changed` only, comments out, line endings and
 * edge blanks normalized, so a note elsewhere in the map does not read as a
 * scope change and a Windows checkout stamps the same value.
 */
function computeScopeStamp(mapText) {
  const changedText = (
    mapText.replace(HTML_COMMENT, "").match(CHANGED_SECTION)?.[1] ?? ""
  )
    .replaceAll("\r\n", "\n")
    .trim();

  const digest = createHash("sha256").update(changedText).digest("hex");

  const scopeStamp = `sha256:${digest.slice(0, STAMP_LENGTH)}`;
  return scopeStamp;
}

function reportProjectScope(projectDirectory) {
  if (SessionMode.isAiDrivenRun(projectDirectory)) {
    reportRunScope(projectDirectory);
    return;
  }

  const verdict = judgeGuidedScope({
    hasTaskInProgress: SessionMode.isTaskInProgress(projectDirectory),
    mapText: readImpactMap(projectDirectory),
    readStaged: () => readGuidedStagedPaths(projectDirectory),
  });

  const outputStream = verdict.isWarning ? process.stderr : process.stdout;
  outputStream.write(verdict.message);
}

/**
 * why: a guided cycle only warns, so a staged list git cannot give (no
 * repository, no git on the path) is reported and the commit goes on; during
 * a run the same failure refuses, as it did.
 */
function readGuidedStagedPaths(projectDirectory) {
  try {
    const stagedOutput = execFileSync("git", STAGED_ARGUMENTS, {
      cwd: projectDirectory,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });

    const stagedPaths = stagedOutput.split("\0").filter(Boolean);
    return stagedPaths;
  } catch {
    const unreadPaths = null;
    return unreadPaths;
  }
}

function reportRunScope(projectDirectory) {
  const mapText = readImpactMap(projectDirectory);
  const stagedPaths = readStagedPaths(projectDirectory);
  const verdict = judgeScope({ mapText, stagedPaths });
  const outputStream = verdict.exitCode === 0 ? process.stdout : process.stderr;

  outputStream.write(verdict.message);
  process.exitCode = verdict.exitCode;
}

function readImpactMap(projectDirectory) {
  const mapPath = path.join(projectDirectory, IMPACT_MAP_FILE);

  if (!fileSystem.existsSync(mapPath)) {
    const missingMap = null;
    return missingMap;
  }

  const mapText = fileSystem.readFileSync(mapPath, "utf8");
  return mapText;
}

function readStagedPaths(projectDirectory) {
  const stagedOutput = execFileSync("git", STAGED_ARGUMENTS, {
    cwd: projectDirectory,
    encoding: "utf8",
  });

  const stagedPaths = stagedOutput.split("\0").filter(Boolean);
  return stagedPaths;
}

/**
 * why: pure over the map text and the staged list, so a test reads the same
 * verdict a commit would meet.
 */
function judgeScope({ mapText, stagedPaths }) {
  const scopePatterns = mapText === null ? [] : readScopePatterns(mapText);

  if (scopePatterns.length === 0) {
    const noMapVerdict = {
      exitCode: 1,
      message:
        "check-scope: refused. An ai-driven run needs `## Changed` in .ai/backlog/impact-map.md, and it names no path. Write the map from the approved package first.\n",
    };

    return noMapVerdict;
  }

  const outOfScope = stagedPaths.filter(
    (stagedPath) => !isInScope(stagedPath, scopePatterns),
  );

  if (outOfScope.length === 0) {
    const inScopeVerdict = {
      exitCode: 0,
      message: `check-scope: ${stagedPaths.length} staged path(s) inside the impact map.\n`,
    };

    return inScopeVerdict;
  }

  const outOfScopeVerdict = {
    exitCode: 1,
    message: formatOutOfScope(outOfScope),
  };

  return outOfScopeVerdict;
}

/**
 * why: a guided cycle writes an impact map at Phase PLAN too, and nothing
 * held its commit to it once a run ended. Outside a run the developer
 * approves each commit, so a path outside the map is named, never refused:
 * the warning reaches the person who signs off. Pure over the session, the
 * map and a reader of the staged list, which runs only when there is a map
 * to compare against. Whether a task is in progress is `session-mode`'s
 * reading, the same one the run check makes.
 */
function judgeGuidedScope({ hasTaskInProgress, mapText, readStaged }) {
  const scopePatterns =
    hasTaskInProgress && mapText !== null ? readScopePatterns(mapText) : [];

  if (scopePatterns.length === 0) {
    const skippedVerdict = { isWarning: false, message: SKIPPED_MESSAGE };
    return skippedVerdict;
  }

  const stagedPaths = readStaged();

  if (stagedPaths === null) {
    const unreadVerdict = { isWarning: false, message: UNREAD_STAGED_MESSAGE };
    return unreadVerdict;
  }

  const outOfScope = stagedPaths.filter(
    (stagedPath) => !isInScope(stagedPath, scopePatterns),
  );

  const guidedVerdict =
    outOfScope.length === 0
      ? {
          isWarning: false,
          message: `check-scope: guided cycle, ${stagedPaths.length} staged path(s) inside the impact map.\n`,
        }
      : { isWarning: true, message: formatGuidedWarning(outOfScope) };

  return guidedVerdict;
}

function formatGuidedWarning(outOfScope) {
  const message = [
    "check-scope: warning. Staged outside `## Changed` of the impact map, in a guided cycle (the commit goes on):",
    ...outOfScope.map((stagedPath) => `  ${stagedPath}`),
    "Unstage it, or name it in the map with the developer's word before the commit is approved.",
    "",
  ].join("\n");

  return message;
}

function formatOutOfScope(outOfScope) {
  const pathLines = outOfScope.map((stagedPath) => `  ${stagedPath}`);

  const message = [
    "check-scope: refused. Staged outside `## Changed` of the impact map:",
    ...pathLines,
    "A file outside the impact map is an impediment of the run (ai-driven.md, Obstacle or impediment): unstage it, or park the epic and ask the developer.",
    "",
  ].join("\n");

  return message;
}

function readScopePatterns(mapText) {
  const changedSection =
    mapText.replace(HTML_COMMENT, "").match(CHANGED_SECTION)?.[1] ?? "";

  const scopePatterns = [...changedSection.matchAll(BACKTICK_SPAN)]
    .flatMap((match) => expandBraces(match[1]))
    .filter((entry) => !MATCH_ALL_SPAN.test(entry))
    .map(compileScopePattern);

  return scopePatterns;
}

function expandBraces(entry) {
  const braceMatch = entry.match(BRACE_GROUP);

  if (!braceMatch) {
    const plainEntry = [entry];
    return plainEntry;
  }

  const before = entry.slice(0, braceMatch.index);
  const after = entry.slice(braceMatch.index + braceMatch[0].length);

  const expandedEntries = braceMatch[1]
    .split(",")
    .flatMap((choice) => expandBraces(`${before}${choice}${after}`));

  return expandedEntries;
}

/**
 * why: `./README.md` names the root file, so the kind is read before the
 * `./` goes; stripped first, it would read as a bare name and match every
 * README in the tree.
 */
function compileScopePattern(rawEntry) {
  const kind = rawEntry.includes("/") ? "path" : "name";
  const entry = rawEntry.replace(LEADING_DOT_SLASH, "");

  if (DIRECTORY_SUFFIX.test(entry)) {
    const directoryPrefix = entry.replace(DIRECTORY_SUFFIX, "/");
    const directoryPattern = { kind: "directory", value: directoryPrefix };
    return directoryPattern;
  }

  if (GLOB_CHARACTER.test(entry)) {
    const globPattern = { kind: "glob", value: compileGlob(entry) };
    return globPattern;
  }

  const exactPattern = { kind, value: entry };
  return exactPattern;
}

function compileGlob(entry) {
  const source = entry
    .replace(REGEX_SPECIAL, String.raw`\$&`)
    .replaceAll("**", "\u0000")
    .replaceAll("*", "[^/]*")
    .replaceAll("?", "[^/]")
    .replaceAll("\u0000", ".*");

  const globExpression = new RegExp(`^${source}$`);
  return globExpression;
}

function isInScope(stagedPath, scopePatterns) {
  const isAlwaysInScope = ALWAYS_IN_SCOPE.some((pattern) =>
    pattern.test(stagedPath),
  );

  if (isAlwaysInScope) {
    return isAlwaysInScope;
  }

  const fileName = stagedPath.split("/").pop();

  const isMapped = scopePatterns.some((scopePattern) => {
    const matchesByKind = {
      directory: () => stagedPath.startsWith(scopePattern.value),
      glob: () => scopePattern.value.test(stagedPath),
      path: () => stagedPath === scopePattern.value,
      name: () => fileName === scopePattern.value,
    };

    const isMatch = matchesByKind[scopePattern.kind]();
    return isMatch;
  });

  return isMapped;
}

export const CheckScope = {
  judgeScope,
  judgeGuidedScope,
  computeScopeStamp,
  readScopePatterns,
  expandBraces,
  compileScopePattern,
  isInScope,
  run,
};

function isDirectInvocation() {
  if (!process.argv[1]) {
    const noEntry = false;
    return noEntry;
  }

  const currentFile = fileURLToPath(import.meta.url);
  const entryFile = fileSystem.realpathSync(path.resolve(process.argv[1]));

  const isEntry = currentFile === entryFile;
  return isEntry;
}

if (isDirectInvocation()) {
  run();
}
