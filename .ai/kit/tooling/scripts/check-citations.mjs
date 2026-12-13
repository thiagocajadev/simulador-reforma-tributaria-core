#!/usr/bin/env node
/**
 * check-citations: checks that every `file:line` a text cites exists.
 *
 *   node check-citations.mjs --message <file>   (a git commit-msg hook)
 *   node check-citations.mjs                    (the backlog)
 *
 * A citation is a backticked span shaped `path:line` or `path:line-line`
 * whose file name ends in an extension a tracked file uses, so `12:30`,
 * `localhost:3000` and an unbackticked name never fire. The path resolves
 * from the project root, or as the one tracked file whose path ends with it
 * (`sdg-end.md:18`, `hooks/git-guard.mjs:100`), then as the one file of the
 * installed kit under `.ai/kit/`, whether the project commits the kit or keeps
 * it out of git; a project file wins over a kit file of the same name. A file that does
 * not resolve, a name two files end with, and a line past the end each fail,
 * named by where the citation sits.
 *
 * The backlog is `.ai/backlog/*.md` without `session.md` and `impact-map.md`,
 * which are this developer's working state. A commit message is read without
 * git's comment lines and what follows its scissors line.
 *
 * why: the Evidence rule asks a claim about the repository to carry its
 * `file:line`, and nothing checked that the line exists. This proves a
 * citation resolves, not that the line says what the claim says.
 */

import fileSystem from "node:fs";
import path from "node:path";
import process from "node:process";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const BACKLOG_DIRECTORY = path.join(".ai", "backlog");
const KIT_DIRECTORY = path.join(".ai", "kit");
const WORKING_STATE_FILES = new Set(["session.md", "impact-map.md"]);
// why: an editor's `path:line:column` is a citation of its line too.
const CITATION = /`([^`\s]+?):(\d+)(?:-(\d+)|:\d+)?`/g;
const FILE_EXTENSION = /\.([A-Za-z0-9]+)$/;
const LINE_BREAK = /\r?\n/;
const DEFAULT_COMMENT_CHARACTER = "#";
const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;
const MESSAGE_FLAG = "--message";
const RESOLVED_EXIT = 0;
const REFUSED_EXIT = 1;
const LIST_BUFFER_BYTES = 512 * 1024 * 1024;
// why: dependencies, virtual environments and build output are not the
// project's files, and walking them is the slow part of a project without git.
const SKIPPED_FOLDERS = new Set([
  "node_modules",
  ".git",
  ".venv",
  "venv",
  "vendor",
  "target",
  "dist",
  "build",
  "coverage",
]);
// why: under a commit-msg hook a missing message file is a hook wired wrong,
// and a check that read nothing has not passed.
const UNREADABLE_MESSAGE_VERDICT = {
  exitCode: REFUSED_EXIT,
  message:
    "check-citations: refused. --message needs the commit message file git passes the hook.\n",
};

function run() {
  reportCitations(process.cwd());
}

function reportCitations(workingDirectory) {
  const commandArguments = process.argv.slice(2);
  const projectRoot = readProjectRoot(workingDirectory);
  const fileIndex = buildFileIndex(projectRoot);
  const sources = readSources(projectRoot, commandArguments);
  const verdict =
    sources === null
      ? UNREADABLE_MESSAGE_VERDICT
      : judgeSources(sources, fileIndex);

  const outputStream =
    verdict.exitCode === RESOLVED_EXIT ? process.stdout : process.stderr;

  outputStream.write(verdict.message);
  process.exitCode = verdict.exitCode;
}

function readProjectRoot(workingDirectory) {
  try {
    const topLevel = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: workingDirectory,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();

    const projectRoot = path.resolve(topLevel);
    return projectRoot;
  } catch {
    const projectRoot = workingDirectory;
    return projectRoot;
  }
}

/**
 * why: a file name resolves against what the repository holds, so the index
 * is git's list plus the installed kit, which a project may commit or keep out
 * of git with its own `.gitignore` line. The kit is indexed only through
 * `listKitFiles`, so a committed kit stays the second tier: otherwise a name
 * the project shares with a kit file (`context.md`, `learned.md`) matches two
 * files. Without git, the files on disk take git's place.
 */
function buildFileIndex(projectRoot) {
  const fileIndex = {
    projectRoot,
    trackedFiles: listTrackedFiles(projectRoot).filter(
      (relativePath) => !isKitPath(relativePath),
    ),
    kitFiles: listKitFiles(projectRoot),
  };

  return fileIndex;
}

function isKitPath(relativePath) {
  const kitPrefix = `${KIT_DIRECTORY.split(path.sep).join("/")}/`;

  const isKitFile = relativePath.startsWith(kitPrefix);
  return isKitFile;
}

function listTrackedFiles(projectRoot) {
  try {
    const listing = execFileSync("git", ["ls-files", "-z"], {
      cwd: projectRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: LIST_BUFFER_BYTES,
    });

    const trackedFiles = listing.split("\0").filter(Boolean);
    return trackedFiles;
  } catch (error) {
    // why: inside a repository a failed listing is not "no git"; a walk
    // would read ignored build output as the project, so the error stands.
    if (isGitRepository(projectRoot)) {
      throw error;
    }

    const projectFiles = listProjectFiles(projectRoot, "");
    return projectFiles;
  }
}

function isGitRepository(projectRoot) {
  const gitDirectory = readGitText(projectRoot, ["rev-parse", "--git-dir"]);

  const isRepository = gitDirectory !== null;
  return isRepository;
}

function readGitText(projectRoot, gitArguments) {
  try {
    const output = execFileSync("git", gitArguments, {
      cwd: projectRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();

    return output;
  } catch {
    const noOutput = null;
    return noOutput;
  }
}

/**
 * why: without git, the files on disk stand in for git's list, so a project
 * that is not a repository still has its citations read rather than none.
 * Dependencies and git's own folder are not the project's files.
 */
function listProjectFiles(projectRoot, relativeFolder) {
  const entries = fileSystem.readdirSync(
    path.join(projectRoot, relativeFolder),
    {
      withFileTypes: true,
    },
  );

  const projectFiles = entries
    .filter((entry) => !SKIPPED_FOLDERS.has(entry.name))
    .flatMap((entry) => {
      const relativePath = relativeFolder
        ? `${relativeFolder}/${entry.name}`
        : entry.name;

      const entryFiles = entry.isDirectory()
        ? listProjectFiles(projectRoot, relativePath)
        : [relativePath];

      return entryFiles;
    });

  return projectFiles;
}

function listKitFiles(projectRoot) {
  const kitRoot = path.join(projectRoot, KIT_DIRECTORY);

  if (!fileSystem.existsSync(kitRoot)) {
    const noKitFiles = [];
    return noKitFiles;
  }

  const kitFiles = fileSystem
    .readdirSync(kitRoot, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path
        .relative(projectRoot, path.join(entry.parentPath, entry.name))
        .split(path.sep)
        .join("/"),
    );

  return kitFiles;
}

function readSources(projectRoot, commandArguments) {
  const messageIndex = commandArguments.indexOf(MESSAGE_FLAG);

  if (messageIndex === -1) {
    const backlogSources = readBacklogSources(projectRoot);
    return backlogSources;
  }

  const messagePath = commandArguments[messageIndex + 1];
  const isReadable =
    typeof messagePath === "string" && fileSystem.existsSync(messagePath);

  if (!isReadable) {
    const unreadableSources = null;
    return unreadableSources;
  }

  const messageSources = [
    {
      label: "commit message",
      text: readMessageText(
        fileSystem.readFileSync(messagePath, "utf8"),
        readCommentCharacter(projectRoot),
      ),
    },
  ];

  return messageSources;
}

function readBacklogSources(projectRoot) {
  const backlogRoot = path.join(projectRoot, BACKLOG_DIRECTORY);

  if (!fileSystem.existsSync(backlogRoot)) {
    const noSources = [];
    return noSources;
  }

  const backlogSources = fileSystem
    .readdirSync(backlogRoot)
    .filter((name) => name.endsWith(".md") && !WORKING_STATE_FILES.has(name))
    .sort()
    .map((name) => ({
      label: `${BACKLOG_DIRECTORY.split(path.sep).join("/")}/${name}`,
      text: fileSystem.readFileSync(path.join(backlogRoot, name), "utf8"),
    }));

  return backlogSources;
}

/**
 * why: git drops its comment lines from the message and, under
 * `commit --verbose`, the diff below the scissors line; a citation there is
 * not part of the commit. Blanked, not removed, so line numbers hold.
 */
function readMessageText(
  rawText,
  commentCharacter = DEFAULT_COMMENT_CHARACTER,
) {
  const comment = commentCharacter.replace(REGEX_SPECIAL, "\\$&");
  const commentLine = new RegExp(`^${comment}`);
  const scissorsLine = new RegExp(`^${comment} -+ >8 -+$`);
  const lines = rawText.split(LINE_BREAK);
  const scissorsIndex = lines.findIndex((line) => scissorsLine.test(line));
  const keptLines =
    scissorsIndex === -1 ? lines : lines.slice(0, scissorsIndex);

  const messageText = keptLines
    .map((line) => (commentLine.test(line) ? "" : line))
    .join("\n");

  return messageText;
}

/**
 * why: git strips the lines that start with `core.commentChar`, `#` unless
 * set; `auto` picks a character per message, which only the scissors line
 * would show, so it reads as `#`.
 */
function readCommentCharacter(projectRoot) {
  const configured = readGitText(projectRoot, ["config", "core.commentChar"]);
  const isSingleCharacter =
    typeof configured === "string" && [...configured].length === 1;

  const commentCharacter = isSingleCharacter
    ? configured
    : DEFAULT_COMMENT_CHARACTER;

  return commentCharacter;
}

/**
 * why: pure over the texts and the index, so a test reads the verdict a
 * commit or the audit would meet.
 */
function judgeSources(sources, fileIndex) {
  const citationExtensions = readExtensions(fileIndex);
  const citations = sources.flatMap((source) =>
    readCitations(source, citationExtensions),
  );

  const problems = citations
    .map((citation) => ({
      citation,
      problem: judgeCitation(citation, fileIndex),
    }))
    .filter(({ problem }) => problem !== null)
    .map(
      ({ citation, problem }) =>
        `  ${citation.where}: \`${citation.text}\` ${problem}\n`,
    );

  const verdict =
    problems.length === 0
      ? {
          exitCode: RESOLVED_EXIT,
          citationCount: citations.length,
          problems,
          message: `check-citations: ${citations.length} citation(s) in ${sources.length} text(s) resolve.\n`,
        }
      : {
          exitCode: REFUSED_EXIT,
          citationCount: citations.length,
          problems,
          message: `check-citations: refused. A cited file:line does not resolve; fix the path or the line, or drop the backticks if it is not a citation (a file this commit deletes no longer resolves).\n${problems.join("")}`,
        };

  return verdict;
}

function readExtensions(fileIndex) {
  const extensions = new Set(
    [...fileIndex.trackedFiles, ...fileIndex.kitFiles]
      .map((file) => file.match(FILE_EXTENSION)?.[1]?.toLowerCase())
      .filter(Boolean),
  );

  return extensions;
}

function readCitations(source, citationExtensions) {
  const lines = source.text.split(LINE_BREAK);

  const citations = lines.flatMap((line, index) =>
    [...line.matchAll(CITATION)]
      .filter((match) =>
        citationExtensions.has(
          match[1].match(FILE_EXTENSION)?.[1]?.toLowerCase(),
        ),
      )
      .map((match) => ({
        where: `${source.label}:${index + 1}`,
        text: match[0].slice(1, -1),
        citedPath: match[1],
        startLine: Number(match[2]),
        endLine: Number(match[3] ?? match[2]),
      })),
  );

  return citations;
}

function judgeCitation(citation, fileIndex) {
  const candidates = findCandidates(citation.citedPath, fileIndex);

  if (candidates.length === 0) {
    const missingProblem = "names a file that does not exist";
    return missingProblem;
  }

  if (candidates.length > 1) {
    const ambiguousProblem = `matches ${candidates.length} files (${candidates.slice(0, 3).join(", ")}); cite the path`;
    return ambiguousProblem;
  }

  const lineCount = countLines(path.join(fileIndex.projectRoot, candidates[0]));
  const isInside =
    citation.startLine >= 1 &&
    citation.endLine >= citation.startLine &&
    citation.endLine <= lineCount;

  const lineProblem = isInside
    ? null
    : `is past the end of ${candidates[0]}, which has ${lineCount} line(s)`;

  return lineProblem;
}

/**
 * why: a path from the root wins; otherwise git's files, then the kit's, so
 * a name the kit shares with its source in this repository is not ambiguous.
 */
function findCandidates(citedPath, fileIndex) {
  const relativePath = citedPath.replaceAll("\\", "/").replace(/^\.\//, "");
  const rootPath = path.resolve(fileIndex.projectRoot, relativePath);
  const rootRelative = path.relative(fileIndex.projectRoot, rootPath);
  const isInsideProject =
    rootRelative !== "" &&
    !path.isAbsolute(rootRelative) &&
    rootRelative !== ".." &&
    !rootRelative.startsWith(`..${path.sep}`);

  const isRootFile =
    isInsideProject &&
    fileSystem.existsSync(rootPath) &&
    fileSystem.statSync(rootPath).isFile();

  if (isRootFile) {
    const rootCandidates = [rootRelative.split(path.sep).join("/")];
    return rootCandidates;
  }

  const endsWithCited = (file) =>
    file === relativePath || file.endsWith(`/${relativePath}`);

  const trackedCandidates = fileIndex.trackedFiles.filter(endsWithCited);
  const candidates =
    trackedCandidates.length > 0
      ? trackedCandidates
      : fileIndex.kitFiles.filter(endsWithCited);

  return candidates;
}

function countLines(filePath) {
  const lines = fileSystem.readFileSync(filePath, "utf8").split(LINE_BREAK);
  const lineCount = lines.at(-1) === "" ? lines.length - 1 : lines.length;
  return lineCount;
}

export const CheckCitations = {
  buildFileIndex,
  readBacklogSources,
  readMessageText,
  judgeSources,
  readCitations,
  judgeCitation,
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
