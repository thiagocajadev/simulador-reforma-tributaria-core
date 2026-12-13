/**
 * session-mode: tells a check whether an ai-driven run is in progress.
 *
 * A run is in progress when `.ai/backlog/session.md` holds a line starting
 * with `ai-driven` under `## Mode` and an `[IN_PROGRESS]` task under
 * `## Active`. Both halves are needed: a mode turned on "until turned off"
 * stays in `## Mode` after the run's final report, and the developer's own
 * commits after it, the release bump among them, are not the run's.
 *
 * The file is looked for from the start directory upward, so a hook started
 * in a subfolder reads the project's session. A missing or unreadable file
 * reads as no run, the canon's own default: absent means guided. HTML
 * comments are ignored, since the template's comments name both markers.
 */

import fileSystem from "node:fs";
import path from "node:path";

const SESSION_FILE = path.join(".ai", "backlog", "session.md");
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const LINE_BREAK = /\r?\n/;
const SECTION_HEADING = /^## (.+?)\s*$/;
const MODE_LINE = /^ai-driven\b/;
const ACTIVE_TASK = /\[IN_PROGRESS\]/;

function isAiDrivenRun(startDirectory) {
  const sessionText = readSessionText(startDirectory);

  if (sessionText === null) {
    const noSession = false;
    return noSession;
  }

  const isRun = isRunInText(sessionText);
  return isRun;
}

/**
 * why: a guided cycle holds its task in progress without the mode line, and
 * `check-scope` warns on it; reading it here keeps one reading of the
 * session, comments, line endings and the upward search included.
 */
function isTaskInProgress(startDirectory) {
  const sessionText = readSessionText(startDirectory);

  const hasTask = sessionText !== null && isTaskInText(sessionText);
  return hasTask;
}

function readSessionText(startDirectory) {
  const sessionPath = findSessionPath(path.resolve(startDirectory));

  if (sessionPath === null) {
    const noSessionText = null;
    return noSessionText;
  }

  try {
    const sessionText = fileSystem.readFileSync(sessionPath, "utf8");
    return sessionText;
  } catch {
    const unreadableSession = null;
    return unreadableSession;
  }
}

function findSessionPath(directory) {
  const candidatePath = path.join(directory, SESSION_FILE);

  if (fileSystem.existsSync(candidatePath)) {
    return candidatePath;
  }

  const parentDirectory = path.dirname(directory);
  const isFileSystemRoot = parentDirectory === directory;

  if (isFileSystemRoot) {
    const notFound = null;
    return notFound;
  }

  const sessionPath = findSessionPath(parentDirectory);
  return sessionPath;
}

/**
 * why: pure over the text, so a test reads the same verdict a hook would
 * without writing a session file.
 */
function isRunInText(sessionText) {
  const sections = readSections(sessionText.replace(HTML_COMMENT, ""));
  const modeLines = (sections.get("Mode") ?? []).map((line) => line.trim());

  const hasModeLine = modeLines.some((line) => MODE_LINE.test(line));

  const isRun = hasModeLine && isTaskInText(sessionText);
  return isRun;
}

function isTaskInText(sessionText) {
  const sections = readSections(sessionText.replace(HTML_COMMENT, ""));

  const hasActiveTask = (sections.get("Active") ?? []).some((line) =>
    ACTIVE_TASK.test(line),
  );

  return hasActiveTask;
}

function readSections(text) {
  const sections = new Map();
  let currentLines = null;

  for (const line of text.split(LINE_BREAK)) {
    const heading = line.match(SECTION_HEADING);

    if (heading) {
      currentLines = [];
      sections.set(heading[1], currentLines);
    } else if (currentLines !== null) {
      currentLines.push(line);
    }
  }

  const sectionsByHeading = sections;
  return sectionsByHeading;
}

export const SessionMode = {
  isAiDrivenRun,
  isTaskInProgress,
  isRunInText,
  isTaskInText,
};
