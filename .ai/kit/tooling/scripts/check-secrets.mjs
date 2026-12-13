#!/usr/bin/env node
/**
 * check-secrets: refuses a commit whose staged added lines hold a credential.
 *
 *   node check-secrets.mjs
 *
 * Reads `git diff --cached -U0` and checks every added line against a fixed
 * list of token shapes that carry a known prefix (a private key header, AWS,
 * GitHub, npm, Slack, Anthropic, OpenAI, Google, Stripe live keys). A hit
 * refuses the commit and names the file, the line and the kind of token, with
 * the token masked: only its first four characters, which every shape fixes,
 * and its length are printed.
 *
 * A line that must carry such a shape (a test fixture, a documented example)
 * ends with `secret-scan: allow <reason>`; an allow without a reason in words
 * is refused, on any line, so the exception stays readable in the diff.
 *
 * why: a credential that reaches a commit stays in the history after it is
 * removed, and an agent writes configuration as readily as code. GitHub push
 * protection is the server half; Gitleaks is the fuller local scanner
 * (tooling/README.md). This one needs nothing installed, so it can ship wired.
 */

import fileSystem from "node:fs";
import path from "node:path";
import process from "node:process";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// why: --no-ext-diff and --no-color keep a configured diff tool or colour
// codes out of the text this parser reads; -U0 lists added lines alone.
// --no-renames lists a renamed file as added, so an edit made with the rename
// is read too; with rename detection on, its `R` status escaped the filter.
const DIFF_ARGUMENTS = [
  "diff",
  "--cached",
  "-U0",
  "--no-color",
  "--no-ext-diff",
  "--no-renames",
  "--diff-filter=AM",
];
const GIT_DIRECTORY_ARGUMENTS = ["rev-parse", "--git-dir"];
const DIFF_BUFFER_BYTES = 512 * 1024 * 1024;

const FILE_HEADER = /^\+\+\+ (?:b\/)?(.+?)\t?$/;
const HUNK_HEADER = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
const ALLOW_PRAGMA = /secret-scan:\s*allow\b(.*)$/;
// why: a comment closer is not a reason; a reason names something in words.
const COMMENT_CLOSER = /\s*(?:\*\/|-->)\s*$/;
const HAS_WORD = /[A-Za-z]{2,}/;
// why: a token glued after a letter or digit is part of a longer word; one
// after `_`, a quote or a space is a token.
const START = "(?<![A-Za-z0-9])";
const VISIBLE_PREFIX_LENGTH = 4;
const NO_SECRET_EXIT = 0;
const REFUSED_EXIT = 1;

// why: only shapes with a fixed prefix; an entropy heuristic fires on hashes
// and ids, and a scanner that cries wolf gets bypassed. Anthropic comes before
// OpenAI, whose `sk-` prefix would otherwise claim it.
const shape = (kind, source) => ({
  kind,
  pattern: new RegExp(START + source),
});

const TOKEN_SHAPES = [
  shape("private key", "-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----"),
  shape("AWS access key id", "(?:AKIA|ASIA)[0-9A-Z]{16}"),
  shape(
    "GitHub token",
    "(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})",
  ),
  shape("npm token", "npm_[A-Za-z0-9]{36}"),
  shape("Slack token", "xox[abposr]-[A-Za-z0-9-]{10,}"),
  shape("Anthropic API key", "sk-ant-[A-Za-z0-9_-]{20,}"),
  // why: a bare `sk-` prefix also starts slugs and CSS classes; the project,
  // service and admin keys carry a kind, and a legacy key carries T3BlbkFJ.
  shape(
    "OpenAI API key",
    "sk-(?:(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}|[A-Za-z0-9]{20}T3BlbkFJ[A-Za-z0-9]{20})",
  ),
  shape("Google API key", "AIza[0-9A-Za-z_-]{35}"),
  shape("Stripe live key", "(?:sk|rk)_live_[0-9A-Za-z]{24,}"),
];

function run() {
  reportStagedSecrets(process.cwd());
}

function reportStagedSecrets(projectDirectory) {
  if (!isGitRepository(projectDirectory)) {
    process.stdout.write("check-secrets: not a git repository, skipped.\n");
    return;
  }

  const diffText = readStagedDiff(projectDirectory);

  if (diffText === null) {
    process.stderr.write(
      "check-secrets: refused. The staged diff could not be read, so nothing was checked.\n",
    );

    process.exitCode = REFUSED_EXIT;
    return;
  }

  const verdict = judgeDiff(diffText);
  const outputStream =
    verdict.exitCode === NO_SECRET_EXIT ? process.stdout : process.stderr;

  outputStream.write(verdict.message);
  process.exitCode = verdict.exitCode;
}

function isGitRepository(projectDirectory) {
  try {
    execFileSync("git", GIT_DIRECTORY_ARGUMENTS, {
      cwd: projectDirectory,
      stdio: "ignore",
    });

    const isRepository = true;
    return isRepository;
  } catch {
    const isOutside = false;
    return isOutside;
  }
}

/**
 * why: inside a repository a diff that cannot be read (one past the buffer,
 * a git error) refuses: a scan that did not run must not read as a pass.
 */
function readStagedDiff(projectDirectory) {
  try {
    const diffText = execFileSync("git", DIFF_ARGUMENTS, {
      cwd: projectDirectory,
      encoding: "utf8",
      maxBuffer: DIFF_BUFFER_BYTES,
      stdio: ["ignore", "pipe", "ignore"],
    });

    return diffText;
  } catch {
    const noDiff = null;
    return noDiff;
  }
}

/**
 * why: pure over the diff text, so a test reads the same verdict a commit
 * would meet without staging a real credential anywhere.
 */
function judgeDiff(diffText) {
  const addedLines = readAddedLines(diffText);
  const findings = addedLines.flatMap(findLineSecrets);

  if (findings.length === 0) {
    const cleanVerdict = {
      exitCode: NO_SECRET_EXIT,
      message: `check-secrets: ${addedLines.length} added line(s) read, no credential found.\n`,
    };

    return cleanVerdict;
  }

  const findingLines = findings.map(
    ({ file, line, kind, shown }) => `  ${file}:${line}  ${kind} (${shown})`,
  );

  const refusedVerdict = {
    exitCode: REFUSED_EXIT,
    message: [
      "check-secrets: refused. A staged line holds what reads as a credential:",
      ...findingLines,
      "Remove it and rotate it if it was ever real. A line that must keep the shape ends with `secret-scan: allow <reason>`.",
      "",
    ].join("\n"),
  };

  return refusedVerdict;
}

/**
 * why: a `+++` header names the file and a `@@` header the first new line
 * and how many old and new lines the hunk holds. Inside a hunk every line is
 * content, so an added line whose text starts with `++ ` or `@@` cannot pass
 * for a header and hide itself. Removed lines never reach the commit's text.
 */
function readAddedLines(diffText) {
  const initialState = {
    file: null,
    nextLine: 0,
    oldLeft: 0,
    newLeft: 0,
    addedLines: [],
  };

  const finalState = diffText.split(/\r?\n/).reduce(readDiffLine, initialState);

  const addedLines = finalState.addedLines;
  return addedLines;
}

// why: the list is appended in place, so a large diff costs one pass, not a
// copy per line.
function readDiffLine(state, rawLine) {
  const isInsideHunk = state.oldLeft > 0 || state.newLeft > 0;

  if (!isInsideHunk) {
    const headerState = readHeaderLine(state, rawLine);
    return headerState;
  }

  if (rawLine.startsWith("-")) {
    const removedState = { ...state, oldLeft: state.oldLeft - 1 };
    return removedState;
  }

  if (!rawLine.startsWith("+")) {
    return state;
  }

  state.addedLines.push({
    file: state.file,
    line: state.nextLine,
    text: rawLine.slice(1),
  });

  const addedState = {
    ...state,
    nextLine: state.nextLine + 1,
    newLeft: state.newLeft - 1,
  };

  return addedState;
}

function readHeaderLine(state, rawLine) {
  const fileMatch = rawLine.match(FILE_HEADER);

  if (fileMatch) {
    const fileState = { ...state, file: fileMatch[1] };
    return fileState;
  }

  const hunkMatch = rawLine.match(HUNK_HEADER);

  if (!hunkMatch) {
    return state;
  }

  const hunkState = {
    ...state,
    oldLeft: Number(hunkMatch[1] ?? 1),
    nextLine: Number(hunkMatch[2]),
    newLeft: Number(hunkMatch[3] ?? 1),
  };

  return hunkState;
}

function findLineSecrets({ file, line, text }) {
  const allowMatch = text.match(ALLOW_PRAGMA);
  const allowReason = allowMatch
    ? allowMatch[1].replace(COMMENT_CLOSER, "").trim()
    : "";

  const hasReason = HAS_WORD.test(allowReason);

  if (allowMatch && !hasReason) {
    const bareAllow = [
      { file, line, kind: "secret-scan allow without a reason", shown: "-" },
    ];

    return bareAllow;
  }

  if (hasReason) {
    const allowedLine = [];
    return allowedLine;
  }

  const shapeFindings = TOKEN_SHAPES.map(({ kind, pattern }) => ({
    kind,
    match: text.match(pattern),
  }))
    .filter(({ match }) => match !== null)
    .slice(0, 1)
    .map(({ kind, match }) => ({
      file,
      line,
      kind,
      shown: maskToken(match[0]),
    }));

  return shapeFindings;
}

function maskToken(token) {
  const maskedToken = `${token.slice(0, VISIBLE_PREFIX_LENGTH)}… ${token.length} chars`;
  return maskedToken;
}

export const CheckSecrets = {
  judgeDiff,
  readAddedLines,
  findLineSecrets,
  maskToken,
  TOKEN_SHAPES,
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
