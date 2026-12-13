/**
 * auto-update-policy: decides whether the installed kit may update itself.
 *
 * Three readings feed one decision, and each is injected so the suite never
 * reaches the network or a real repository:
 * - `readSettings(env)`: `SDG_AUTO_UPDATE=off` turns the whole check off, and
 *   `CI` keeps it from running in a pipeline;
 * - `readReleases({ fetchUrl })`: the package's releases from the npm
 *   registry, each with its publish time and whether it is deprecated;
 * - `readDirtyInstallFiles({ projectRoot, runGit })`: the files an install
 *   writes that hold uncommitted changes.
 *
 * `selectCandidate` picks the newest release of the installed major that has
 * aged past the cooldown (none when the installed version is not plain
 * `x.y.z`), and `decide` turns it into one verdict: `skipped`,
 * `current`, `notify` with its reason, or `apply` with the command to run.
 *
 * why: the session-start check and `update --auto` both read this module, so
 * the release the check offers and the one the update accepts are judged by
 * the same rules. It lives in the kit because the check runs in projects that
 * have no copy of the CLI's source.
 */

import { spawnSync } from "node:child_process";

const PACKAGE_NAME = "spec-driven-guide";
const REGISTRY_URL = `https://registry.npmjs.org/${PACKAGE_NAME}`;
const REGISTRY_HOST = "registry.npmjs.org";
const REGISTRY_TIMEOUT_MS = 3000;
const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const COOLDOWN_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
// why: the name is the tool's, never the user's or the project's.
const REGISTRY_HEADERS = {
  Accept: "application/json",
  "User-Agent": `${PACKAGE_NAME} check-update (https://specdrivenguide.org)`,
};
// why: a version reaches a command line, so only plain `x.y.z` passes; a
// pre-release suffix is left out on purpose, since only releases auto-apply.
const RELEASE_VERSION = /^\d{1,9}\.\d{1,9}\.\d{1,9}$/;
const OFF_VALUES = new Set(["off", "0", "false"]);
const FALSE_VALUES = new Set(["", "0", "false"]);
// why: every path an install may write. The kit is committed from v12 on, so a
// local edit waiting in it, or in any other of them, would be overwritten or
// mixed into the update's own diff.
const INSTALL_WRITTEN_PATHS = [
  ".ai/kit",
  ".ai/.sdg-manifest.json",
  "AGENTS.md",
  "AGENTS.sdg.md",
  "CLAUDE.md",
  ".gitignore",
  "package.json",
  "scripts/bump.mjs",
  ".husky/pre-push",
];

function readSettings(env) {
  const switchValue = String(env.SDG_AUTO_UPDATE ?? "")
    .trim()
    .toLowerCase();

  const ciValue = String(env.CI ?? "")
    .trim()
    .toLowerCase();

  const settings = {
    isDisabled: OFF_VALUES.has(switchValue),
    isCi: !FALSE_VALUES.has(ciValue),
  };

  return settings;
}

/**
 * why: no answer is reported as `unreachable` and never as "up to date", so a
 * check that could not look says so instead of passing.
 */
async function readReleases({ fetchUrl }) {
  try {
    const response = await fetchUrl(REGISTRY_URL, {
      method: "GET",
      headers: REGISTRY_HEADERS,
      // why: a redirect would already have reached another host before any
      // check could refuse it, so the registry is asked once, where it is.
      redirect: "error",
      signal: AbortSignal.timeout(REGISTRY_TIMEOUT_MS),
    });

    const answer = await classifyRegistryResponse(response);
    return answer;
  } catch (error) {
    const unreachableAnswer = {
      outcome: "unreachable",
      detail: error?.cause?.code ?? error?.name ?? "no answer",
    };

    return unreachableAnswer;
  }
}

async function classifyRegistryResponse(response) {
  const refusal = refuseResponse(response);
  if (refusal) {
    return refusal;
  }

  const documentText = await readCappedText(response.body);

  if (documentText === null) {
    const oversizedAnswer = { outcome: "oversized", detail: "over 5 MiB" };
    return oversizedAnswer;
  }

  const answer = parsePackageDocument(documentText);
  return answer;
}

/**
 * why: a body with no declared size is read chunk by chunk and dropped at the
 * cap, so a registry answer never grows past it in memory. Null when it does.
 */
async function readCappedText(body) {
  const reader = body.getReader();
  const chunks = [];
  let readBytes = 0;

  for (;;) {
    const { done: isDone, value: chunk } = await reader.read();
    if (isDone) {
      break;
    }

    readBytes += chunk.byteLength;
    if (readBytes > MAX_DOCUMENT_BYTES) {
      await reader.cancel();
      return null;
    }

    chunks.push(chunk);
  }

  const documentText = Buffer.concat(chunks).toString("utf8");
  return documentText;
}

/**
 * why: the host and the scheme are fixed here; a redirect elsewhere, an error
 * status or a declared size over the cap is no answer the check trusts.
 */
function refuseResponse(response) {
  const finalUrl = response.url ? new URL(response.url) : null;
  const isOffRegistry =
    finalUrl !== null &&
    (finalUrl.protocol !== "https:" || finalUrl.host !== REGISTRY_HOST);

  const declaredBytes = Number(response.headers?.get?.("content-length") ?? 0);

  const refusals = [
    [isOffRegistry, "unreachable", "redirected off the npm registry"],
    [!response.ok, "unreachable", `status ${response.status}`],
    [declaredBytes > MAX_DOCUMENT_BYTES, "oversized", "over 5 MiB"],
  ];

  const firstRefusal = refusals.find(([isRefused]) => isRefused);
  const refusal = firstRefusal
    ? { outcome: firstRefusal[1], detail: firstRefusal[2] }
    : null;

  return refusal;
}

function parsePackageDocument(documentText) {
  let packageDocument;

  try {
    packageDocument = JSON.parse(documentText);
  } catch {
    const unreadableAnswer = { outcome: "invalid", detail: "not JSON" };
    return unreadableAnswer;
  }

  const isOurPackage =
    packageDocument?.name === PACKAGE_NAME &&
    typeof packageDocument.versions === "object" &&
    typeof packageDocument.time === "object";

  if (!isOurPackage) {
    const foreignAnswer = { outcome: "invalid", detail: "unexpected document" };
    return foreignAnswer;
  }

  const releases = Object.keys(packageDocument.versions)
    .map((version) => toRelease(version, packageDocument))
    .filter((release) => release !== null);

  const foundAnswer = { outcome: "found", releases };
  return foundAnswer;
}

function toRelease(version, packageDocument) {
  const publishedAt = Date.parse(packageDocument.time[version] ?? "");
  const isReadable =
    RELEASE_VERSION.test(version) && Number.isFinite(publishedAt);

  if (!isReadable) {
    const skippedRelease = null;
    return skippedRelease;
  }

  const deprecation = packageDocument.versions[version]?.deprecated;

  const release = {
    version,
    publishedAt: new Date(publishedAt).toISOString(),
    isDeprecated: typeof deprecation === "string" && deprecation !== "",
  };

  return release;
}

/**
 * Returns the newest release of the installed major past the cooldown
 * (`eligible`), the newest of that major still inside it (`cooling`), and the
 * newest release of a later major (`newerMajor`). Deprecated releases count
 * for none of the three.
 */
function selectCandidate({ releases, installedVersion, now }) {
  if (!RELEASE_VERSION.test(String(installedVersion))) {
    const unreadableInstall = {
      eligible: null,
      cooling: null,
      newerMajor: null,
    };

    return unreadableInstall;
  }

  const [installedMajor] = parseVersion(installedVersion);
  const cooldownEdge = now - COOLDOWN_DAYS * DAY_MS;

  const newerReleases = releases
    .filter((release) => !release.isDeprecated)
    .filter((release) => compareVersions(release.version, installedVersion) > 0)
    .sort((left, right) => compareVersions(right.version, left.version));

  const sameMajor = newerReleases.filter(
    (release) => parseVersion(release.version)[0] === installedMajor,
  );

  const isAged = (release) => Date.parse(release.publishedAt) <= cooldownEdge;

  const eligible = sameMajor.find(isAged) ?? null;
  // why: a backport published after a newer release is not news once that newer one applies.
  const isNewerThanEligible = (release) =>
    eligible === null || compareVersions(release.version, eligible.version) > 0;

  const selection = {
    eligible,
    cooling:
      sameMajor.find(
        (release) => !isAged(release) && isNewerThanEligible(release),
      ) ?? null,
    newerMajor:
      newerReleases.find(
        (release) => parseVersion(release.version)[0] > installedMajor,
      ) ?? null,
  };

  return selection;
}

/**
 * The verdict, in the order the checks run: the switch and CI first, then a
 * release the kit may apply, then the reasons it only reports one.
 */
function decide({ settings, selection, project }) {
  const skipReason = findSkipReason(settings);
  if (skipReason) {
    const skippedVerdict = { verdict: "skipped", reason: skipReason };
    return skippedVerdict;
  }

  const { eligible, cooling, newerMajor } = selection;
  const newerMajorVersion = newerMajor?.version ?? null;

  if (eligible) {
    const eligibleVerdict = decideEligible(
      eligible,
      project,
      newerMajorVersion,
    );

    return eligibleVerdict;
  }

  const reportVerdict = decideReport(cooling, newerMajorVersion);
  return reportVerdict;
}

function findSkipReason(settings) {
  const reasons = [
    [settings.isDisabled, "disabled"],
    [settings.isCi, "ci"],
  ];

  const skipReason = reasons.find(([isSkipped]) => isSkipped)?.[1] ?? null;
  return skipReason;
}

function decideEligible(eligible, project, newerMajorVersion) {
  const blockers = [
    [hasOptedOut(project.autoUpdate), "opted-out"],
    [project.isTaskInProgress, "in-cycle"],
    [project.isTreeDirty, "dirty-tree"],
  ];

  const blocker = blockers.find(([isBlocked]) => isBlocked)?.[1] ?? null;

  if (blocker) {
    const notifyVerdict = {
      verdict: "notify",
      reason: blocker,
      version: eligible.version,
      newerMajor: newerMajorVersion,
    };

    return notifyVerdict;
  }

  const applyVerdict = {
    verdict: "apply",
    version: eligible.version,
    command: `npx ${PACKAGE_NAME}@${eligible.version} update --auto`,
    newerMajor: newerMajorVersion,
  };

  return applyVerdict;
}

// why: only a recorded "no" opts out; a manifest that predates the setting reads as yes.
function hasOptedOut(autoUpdate) {
  const isOptedOut = typeof autoUpdate === "boolean" && !autoUpdate;
  return isOptedOut;
}

function decideReport(cooling, newerMajorVersion) {
  if (cooling) {
    const coolingVerdict = {
      verdict: "notify",
      reason: "cooldown",
      version: cooling.version,
      eligibleOn: new Date(
        Date.parse(cooling.publishedAt) + COOLDOWN_DAYS * DAY_MS,
      )
        .toISOString()
        .split("T")
        .at(0),
      newerMajor: newerMajorVersion,
    };

    return coolingVerdict;
  }

  if (newerMajorVersion) {
    const majorVerdict = {
      verdict: "notify",
      reason: "major",
      version: newerMajorVersion,
      newerMajor: newerMajorVersion,
    };

    return majorVerdict;
  }

  const currentVerdict = { verdict: "current" };
  return currentVerdict;
}

/**
 * why: a folder git cannot read is not proven clean, so it reads as dirty and
 * the kit only reports; the detail says which of the two it was.
 */
function readDirtyInstallFiles({ projectRoot, runGit = runGitCommand }) {
  const statusOutput = runGit(
    ["status", "--porcelain", "--", ...INSTALL_WRITTEN_PATHS],
    projectRoot,
  );

  if (statusOutput === null) {
    const unreadableTree = {
      isTreeDirty: true,
      detail: "not a git repository",
      dirtyFiles: [],
    };

    return unreadableTree;
  }

  const dirtyFiles = statusOutput
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "")
    .map((line) => line.slice(3).split(" -> ").at(-1));

  const treeState = {
    isTreeDirty: dirtyFiles.length > 0,
    detail: dirtyFiles.join(", "),
    dirtyFiles,
  };

  return treeState;
}

function runGitCommand(gitArguments, projectRoot) {
  const result = spawnSync("git", gitArguments, {
    cwd: projectRoot,
    encoding: "utf8",
  });

  const output = result.status === 0 ? result.stdout : null;
  return output;
}

/**
 * why: pure, and reads only `x.y.z`; the sign of `left - right`, compared
 * part by part from the major down.
 */
function compareVersions(left, right) {
  const leftParts = parseVersion(left);
  const rightParts = parseVersion(right);

  const firstDifference = leftParts
    .map((part, index) => Math.sign(part - rightParts[index]))
    .find((sign) => sign !== 0);

  const comparison = firstDifference ?? 0;
  return comparison;
}

function parseVersion(version) {
  const parts = String(version ?? "0.0.0")
    .split("-")[0]
    .split(".")
    .map((part) => Number(part) || 0);

  const versionParts = [0, 1, 2].map((index) => parts[index] ?? 0);
  return versionParts;
}

export const AutoUpdatePolicy = {
  COOLDOWN_DAYS,
  INSTALL_WRITTEN_PATHS,
  readSettings,
  readReleases,
  selectCandidate,
  decide,
  readDirtyInstallFiles,
  compareVersions,
};
