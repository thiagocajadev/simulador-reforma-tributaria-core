#!/usr/bin/env node
/**
 * check-dependencies: refuses a dependency the registry does not know.
 *
 *   node check-dependencies.mjs            # staged manifests against HEAD
 *   node check-dependencies.mjs --base <ref> [--strict]
 *
 * Reads every dependency manifest the change stages, at any depth (the kinds
 * `dependency-manifests.mjs` knows), lists the names each adds, and asks the
 * ecosystem's registry about each (`dependency-registries.mjs`):
 * - a name the registry answers with 404 is refused: an agent can write a
 *   package that does not exist, and an attacker can register it later; the
 *   Go proxy's 404 warns instead, since a private module looks the same there;
 * - a package first published less than 30 days ago warns;
 * - a private registry that refuses the question (401, 403) warns that it
 *   could not verify;
 * - a manifest that routes its names to a private source is skipped with
 *   its reason, so none of its names leaves the machine;
 * - an unreachable registry reports skipped and exits 0, or exits 1 under
 *   `--strict`, which CI runs: a check that could not run never reads as passed.
 *
 * A spec that is not a registry version (a path, a git URL, a workspace) is
 * named and left alone. Each finding names its manifest. No package manager
 * installs anything, and lock files are not read.
 *
 * why: OWASP LLM05 and LLM09 both describe a hallucinated package name an
 * attacker registers (docs/research/ANTI-SLOP-SURVEY.md). A new dependency in
 * an ai-driven run stays an impediment whatever this says; it informs.
 */

import fileSystem from "node:fs";
import path from "node:path";
import process from "node:process";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { DependencyManifests } from "./dependency-manifests.mjs";
import { DependencyRegistries } from "./dependency-registries.mjs";

const { FOUND, MISSING, UNVERIFIABLE, UNREACHABLE } = DependencyRegistries;

const STRICT_FLAG = "--strict";
const BASE_FLAG = "--base";
const YOUNG_PACKAGE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const SKIPPED = "skipped";
const UNCHANGED = "unchanged";
const UNREADABLE = "unreadable";
const READ = "read";
// why: a missing answer from a registry that cannot tell a private name from
// an unknown one (the Go proxy) warns instead of refusing.
const UNKNOWN = "unknown";

async function run() {
  await orchestrateCheck();
}

// why: a failure nobody caught still refuses, with one line instead of a trace.
async function orchestrateCheck() {
  try {
    await reportDependencies(process.cwd());
  } catch (error) {
    process.stderr.write(`check-dependencies: refused. ${error.message}\n`);
    process.exitCode = 1;
  }
}

function readOptions(argumentsList) {
  const baseIndex = argumentsList.indexOf(BASE_FLAG);
  const baseValue = baseIndex === -1 ? null : argumentsList[baseIndex + 1];
  const options = {
    isStrict: argumentsList.includes(STRICT_FLAG),
    isBaseMode: baseIndex !== -1,
    baseRef: baseValue && !baseValue.startsWith("-") ? baseValue : null,
  };

  return options;
}

/**
 * why: a check that could not read what it judges says so. A broken manifest
 * refuses; a missing or unknown `--base` ref, or a folder outside git, skips
 * with its reason, and under `--strict` fails, so CI never passes on a typo.
 */
async function reportDependencies(projectDirectory) {
  const options = readOptions(process.argv.slice(2));
  const reading = readManifests(projectDirectory, options);

  if (reading.kind === UNCHANGED) {
    process.stdout.write(
      "check-dependencies: no dependency manifest changed (package.json unchanged, skipped).\n",
    );

    return;
  }

  if (reading.kind === UNREADABLE) {
    const isFailure = reading.isFatal || options.isStrict;
    const outputStream = isFailure ? process.stderr : process.stdout;

    outputStream.write(`check-dependencies: ${reading.reason}\n`);
    process.exitCode = isFailure ? 1 : 0;
    return;
  }

  const verdict = await judgeManifests({
    manifests: reading.manifests,
    now: Date.now(),
    isStrict: options.isStrict,
  });

  const outputStream = verdict.exitCode === 0 ? process.stdout : process.stderr;

  outputStream.write(verdict.message);
  process.exitCode = verdict.exitCode;
}

/**
 * why: staged mode compares the index with HEAD, so the pre-commit judges
 * what this commit adds; base mode compares the working tree with a ref, which
 * is what CI holds after checkout. A deleted manifest adds nothing, so the
 * diff leaves it out.
 */
function readManifests(projectDirectory, options) {
  const problem = findReadingProblem(projectDirectory, options);

  if (problem !== null) {
    return problem;
  }

  const diffArguments = options.isBaseMode
    ? ["diff", "-z", "--name-only", "--diff-filter=d", options.baseRef]
    : ["diff", "-z", "--cached", "--name-only", "--diff-filter=d"];

  const changedText = readGit(projectDirectory, [
    ...diffArguments,
    "--",
    ...DependencyManifests.listManifestPathspecs(),
  ]);

  if (changedText === null) {
    const diffFailure = {
      kind: UNREADABLE,
      reason: "git could not list the changed files; not verified.",
      isFatal: false,
    };

    return diffFailure;
  }

  // why: `-z` keeps a path with a space or a non-ASCII name as written;
  // without it git quotes such a path, and the quoted name reads nothing.
  const changedPaths = changedText.split("\0").filter(Boolean);

  if (changedPaths.length === 0) {
    const unchanged = { kind: UNCHANGED };
    return unchanged;
  }

  // why: git names each path from the repository's root, not from the folder
  // the check runs in.
  const rootDirectory =
    readGit(projectDirectory, ["rev-parse", "--show-toplevel"])?.trim() ||
    projectDirectory;

  const manifests = changedPaths.map((manifestPath) =>
    readManifestChange(rootDirectory, options, manifestPath),
  );

  const unreadable = manifests.find((manifest) => manifest.after === null);
  const reading = unreadable
    ? {
        kind: UNREADABLE,
        reason: `refused. ${unreadable.path} is missing or does not parse.`,
        isFatal: true,
      }
    : { kind: READ, manifests };

  return reading;
}

/**
 * why: a manifest absent before the change reads as empty, so every name in
 * it counts as added; one that does not parse after the change reads as null,
 * which refuses.
 */
function readManifestChange(projectDirectory, options, manifestPath) {
  const kind = DependencyManifests.findManifestKind(manifestPath);
  const beforeRef = options.isBaseMode ? options.baseRef : "HEAD";

  // why: a file the manifest names (an include) is read on the same side of
  // the change as the manifest, so what it adds counts as added.
  // why: `cat-file blob` reads a file and refuses a folder, which `show` would list.
  const readBefore = (filePath) =>
    readGit(projectDirectory, ["cat-file", "blob", `${beforeRef}:${filePath}`]);

  const readAfter = (filePath) =>
    options.isBaseMode
      ? readTreeFile(projectDirectory, filePath)
      : readGit(projectDirectory, ["cat-file", "blob", `:${filePath}`]);

  // why: the files on each side, listed only when a reader asks (a parent
  // that includes the manifest).
  const listBefore = () =>
    splitPaths(
      readGit(projectDirectory, [
        "ls-tree",
        "-r",
        "-z",
        "--name-only",
        beforeRef,
      ]),
    );

  const listAfter = () =>
    splitPaths(readGit(projectDirectory, ["ls-files", "-z"]));

  const makeContext = (readSibling, listFiles) => ({
    manifestPath,
    readSibling,
    listFiles,
    environment: process.env,
    rootDirectory: projectDirectory,
    readLocalFile,
    platform: process.platform,
  });

  const beforeText = readBefore(manifestPath);
  const afterText = readAfter(manifestPath);
  const before = beforeText
    ? kind.read(beforeText, makeContext(readBefore, listBefore))
    : null;

  const after =
    afterText === null
      ? null
      : kind.read(afterText, makeContext(readAfter, listAfter));

  const manifest = {
    path: manifestPath,
    ecosystem: kind.ecosystem,
    after,
    added:
      after === null
        ? []
        : DependencyManifests.listAddedEntries(
            before?.entries ?? [],
            after.entries,
          ),
    privateSource: after?.privateSource ?? null,
  };

  return manifest;
}

function findReadingProblem(projectDirectory, options) {
  const isRepository =
    readGit(projectDirectory, ["rev-parse", "--git-dir"]) !== null;

  if (!isRepository) {
    const outsideGit = {
      kind: UNREADABLE,
      reason: "not a git repository, skipped.",
      isFatal: false,
    };

    return outsideGit;
  }

  const isBaseKnown =
    !options.isBaseMode ||
    (options.baseRef !== null &&
      readGit(projectDirectory, [
        "rev-parse",
        "--verify",
        "--quiet",
        "--end-of-options",
        `${options.baseRef}^{commit}`,
      ]) !== null);

  const problem = isBaseKnown
    ? null
    : {
        kind: UNREADABLE,
        reason: `--base needs a commit git knows (${options.baseRef ?? "none given"}); skipped, not verified.`,
        isFatal: false,
      };

  return problem;
}

function readGit(projectDirectory, gitArguments) {
  try {
    const gitOutput = execFileSync("git", gitArguments, {
      cwd: projectDirectory,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });

    return gitOutput;
  } catch {
    const noOutput = null;
    return noOutput;
  }
}

function splitPaths(gitOutput) {
  const paths = (gitOutput ?? "").split("\0").filter(Boolean);
  return paths;
}

/**
 * why: base mode reads the working tree, where a link can lead outside the
 * repository; such a file, or anything but a file, is not read, so no line
 * of it is sent to a registry.
 */
function readTreeFile(rootDirectory, filePath) {
  try {
    const realRoot = fileSystem.realpathSync(rootDirectory);
    const realPath = fileSystem.realpathSync(
      path.join(rootDirectory, filePath),
    );

    const relativePath = path.relative(realRoot, realPath);
    const isInside =
      relativePath !== "" &&
      relativePath.split(path.sep)[0] !== ".." &&
      !path.isAbsolute(relativePath);

    const fileText =
      isInside && fileSystem.statSync(realPath).isFile()
        ? fileSystem.readFileSync(realPath, "utf8")
        : null;

    return fileText;
  } catch {
    const noText = null;
    return noText;
  }
}

// why: a tool's own settings outside the repository (a Cargo or Go config);
// read only when it is a file, and never sent anywhere.
function readLocalFile(filePath) {
  try {
    const fileText = fileSystem.statSync(filePath).isFile()
      ? fileSystem.readFileSync(filePath, "utf8")
      : null;

    return fileText;
  } catch {
    const noText = null;
    return noText;
  }
}

/**
 * why: the npm path as before: pure over two parsed `package.json` objects
 * and an injected registry reader.
 */
async function judgeDependencies({
  before,
  after,
  readRegistry,
  now,
  isStrict,
}) {
  const verdict = await judgeManifests({
    manifests: [
      {
        path: "package.json",
        ecosystem: DependencyManifests.NPM,
        added: listAddedDependencies(before, after),
        privateSource: null,
      },
    ],
    lookUps: { [DependencyManifests.NPM]: readRegistry },
    now,
    isStrict,
  });

  return verdict;
}

function listAddedDependencies(before, after) {
  const addedDependencies = DependencyManifests.listAddedEntries(
    DependencyManifests.readPackageEntries(before),
    DependencyManifests.readPackageEntries(after),
  );

  return addedDependencies;
}

/**
 * why: pure over the manifests' added entries and injected lookups, so the
 * suite judges every outcome without the network. Once a registry is out of
 * reach the remaining names of its ecosystem are not asked, so a hung host
 * costs one timeout, not one per name.
 */
async function judgeManifests({
  manifests,
  lookUps = {},
  fetchUrl = globalThis.fetch,
  now,
  isStrict,
}) {
  const unreachableEcosystems = new Set();
  const judgedFindings = new Set();
  const lines = [];

  for (const manifest of manifests) {
    if (manifest.privateSource !== null) {
      lines.push({
        outcome: SKIPPED,
        text: `${manifest.path}: ${manifest.privateSource}; skipped, no name looked up`,
      });

      continue;
    }

    const adapter = DependencyRegistries.ADAPTERS[manifest.ecosystem];
    const lookUp =
      lookUps[manifest.ecosystem] ??
      ((name) => adapter.lookUp(name, { fetchUrl }));

    for (const entry of manifest.added) {
      const location = entry.line
        ? `${entry.origin ?? manifest.path}:${entry.line}`
        : manifest.path;

      // why: an include staged on its own and read through its parent
      // names the same line twice; one finding is enough.
      const finding = `${location}\0${entry.name}`;

      if (judgedFindings.has(finding)) {
        continue;
      }

      judgedFindings.add(finding);

      const answer = await judgeEntry({
        entry,
        adapter,
        lookUp: (name) =>
          unreachableEcosystems.has(manifest.ecosystem)
            ? { outcome: UNREACHABLE }
            : lookUp(name),
      });

      if (answer.outcome === UNREACHABLE) {
        unreachableEcosystems.add(manifest.ecosystem);
      }

      const judgedAnswer =
        answer.outcome === MISSING && adapter.isMissingWarned
          ? { ...answer, outcome: UNKNOWN }
          : answer;

      lines.push({
        outcome: judgedAnswer.outcome,
        text: `${location}: ${describeAnswer(entry, judgedAnswer, now)}`,
      });
    }
  }

  const verdict = buildVerdict(lines, isStrict);
  return verdict;
}

async function judgeEntry({ entry, adapter, lookUp }) {
  if (entry.target === null) {
    const localAnswer = { outcome: FOUND, isLocal: true };
    return localAnswer;
  }

  if (!adapter.isValidName(entry.target)) {
    const invalidAnswer = {
      outcome: MISSING,
      detail: `not a valid ${adapter.label} package name`,
    };

    return invalidAnswer;
  }

  const answer = await lookUp(entry.target);
  return answer;
}

function describeAnswer(entry, answer, now) {
  const name = entry.target ?? entry.name;
  const ageDays = answer.createdAt
    ? Math.floor((now - Date.parse(answer.createdAt)) / DAY_MS)
    : null;

  const foundText =
    ageDays !== null && ageDays < YOUNG_PACKAGE_DAYS
      ? `${name}: first published ${ageDays} day(s) ago. Warning: a new name can be a squatted one`
      : `${name}: on the registry`;

  const texts = {
    [MISSING]: `${name}: ${answer.detail ?? "not on the registry. Check the name before installing it"}`,
    [UNVERIFIABLE]: `${name}: the registry refused the question (${answer.detail}); not verified`,
    [UNREACHABLE]: `${name}: the registry could not be reached; skipped, not verified`,
    [UNKNOWN]: `${name}: ${answer.detail ?? "unknown to the public proxy"}. A warning, not a refusal: a private module belongs in GOPRIVATE`,
    [FOUND]: answer.isLocal
      ? `${entry.name}: ${entry.skipReason}, not looked up`
      : foundText,
  };

  const answerText = texts[answer.outcome];
  return answerText;
}

function buildVerdict(lines, isStrict) {
  const isRefused = lines.some(({ outcome }) => outcome === MISSING);
  const isUnreached = lines.some(({ outcome }) => outcome === UNREACHABLE);
  const exitCode = isRefused || (isStrict && isUnreached) ? 1 : 0;
  const addedCount = lines.filter(({ outcome }) => outcome !== SKIPPED).length;

  const heading = isRefused
    ? "check-dependencies: refused. The registry does not know a package this change adds:"
    : `check-dependencies: ${addedCount} added package(s) read.`;

  const verdict = {
    exitCode,
    message: [heading, ...lines.map(({ text }) => `  ${text}`), ""].join("\n"),
  };

  return verdict;
}

export const CheckDependencies = {
  judgeDependencies,
  judgeManifests,
  readManifests,
  listAddedDependencies,
  readRegistryName: DependencyManifests.readRegistryName,
  classifyNpmAnswer: DependencyRegistries.classifyNpmAnswer,
  readOptions,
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
