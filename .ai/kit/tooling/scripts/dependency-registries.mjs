/**
 * dependency-registries: asks a package registry whether a name exists.
 *
 * Each ecosystem has one adapter, `lookUp(name) → answer`, where the answer's
 * `outcome` is one of:
 * - `found`, with `createdAt` when the registry gives a first-publish time;
 * - `missing`: the registry answered that it does not know the name;
 * - `unverifiable`: the registry refused the question (401, 403), with `detail`;
 * - `unreachable`: no answer, or one nobody can read, with `detail`.
 *
 * npm is asked through `npm view`, so the project's `.npmrc` registry and
 * auth apply. Every other registry is asked over HTTPS with Node's own
 * `fetch`, injected, so the suite never reaches the network. The hosts are
 * fixed here and never read from a manifest, every request is a read-only
 * GET with a timeout, and none carries anything from the project but the name.
 *
 * why: `check-dependencies.mjs` judges; this module only asks, so the
 * orchestrator stays small and each adapter is tested on its own.
 */

import fileSystem from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";

const FOUND = "found";
const MISSING = "missing";
const UNVERIFIABLE = "unverifiable";
const UNREACHABLE = "unreachable";

const REGISTRY_TIMEOUT_MS = 15000;
const HTTP_OK = 200;
// why: 410 is how the Go module proxy says a module is gone or never was.
const MISSING_STATUSES = new Set([404, 410]);
const REFUSED_STATUSES = new Set([401, 403]);
// why: npm's own naming rule, with no leading dash, so a name can never be
// read as an option; the name also follows `--` on npm's command line.
const NPM_PACKAGE_NAME =
  /^(?:@[a-z0-9~][a-z0-9-._~]*\/)?[a-z0-9~][a-z0-9-._~]*$/;
// why: a name after PEP 503 normalization, which the manifest reader applies.
const PYPI_PACKAGE_NAME = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
// why: crates.io's naming rule; it folds case and `-`/`_` when it answers.
const CRATES_PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
// why: crates.io's data access policy asks each client to name itself and to
// send at most one request a second. The name is the tool's, never the user's.
const CRATES_IO_HEADERS = {
  "User-Agent":
    "spec-driven-guide check-dependencies (https://specdrivenguide.org)",
};

const CRATES_IO_INTERVAL_MS = 1000;
// why: a module path `go` downloads: a first element with a dot, then the
// characters Go allows, never a `.` or `..` element.
// why: Maven's `groupId:artifactId`, never a `..` that would climb the
// repository's folders, nor an element that starts with a dot.
const MAVEN_COORDINATES =
  /^(?!.*\.\.)[A-Za-z0-9_-][A-Za-z0-9_.-]*:[A-Za-z0-9_-][A-Za-z0-9_.-]*$/;
// why: NuGet's package id: letters, digits, `.`, `_` and `-`, up to 100.
const NUGET_PACKAGE_ID = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/;
const GO_MODULE_PATH =
  /^(?!-)[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/(?!\.{1,2}(?:\/|$))[A-Za-z0-9._~-]+)*$/;

function readNpmRegistry(registryName) {
  const npmCommand = resolveNpmCommand();
  const outcome = spawnSync(
    npmCommand.executable,
    [
      ...npmCommand.prefix,
      "view",
      "--json",
      "--",
      registryName,
      "name",
      "time.created",
    ],
    { encoding: "utf8", timeout: REGISTRY_TIMEOUT_MS },
  );

  const answer = classifyNpmAnswer(outcome);
  return answer;
}

/**
 * why: Windows runs `npm.cmd` only through a shell, which concatenates the
 * arguments unescaped. Node runs npm's own script instead: the path npm sets
 * for its scripts, or the copy installed beside `node`; `npm` on the PATH
 * is the last resort, and on Windows it fails and reads as unreachable.
 */
function resolveNpmCommand() {
  const besideNode = path.join(
    path.dirname(process.execPath),
    "node_modules",
    "npm",
    "bin",
    "npm-cli.js",
  );

  const npmScript = [process.env.npm_execpath, besideNode].find(
    (candidate) =>
      path.basename(candidate ?? "") === "npm-cli.js" &&
      fileSystem.existsSync(candidate),
  );

  const npmCommand = npmScript
    ? { executable: process.execPath, prefix: [npmScript] }
    : { executable: "npm", prefix: [] };

  return npmCommand;
}

function classifyNpmAnswer({ status, stdout, stderr, error }) {
  const errorText = `${stdout ?? ""}\n${stderr ?? ""}`;

  const parsed = status === 0 ? parseJson(stdout) : null;

  if (parsed !== null) {
    const foundAnswer = { outcome: FOUND, createdAt: parsed["time.created"] };
    return foundAnswer;
  }

  if (/\bE404\b/.test(errorText)) {
    const missingAnswer = { outcome: MISSING };
    return missingAnswer;
  }

  const authCode = errorText.match(/\b(E401|E403|ENEEDAUTH)\b/);

  const otherAnswer = authCode
    ? { outcome: UNVERIFIABLE, detail: authCode[1] }
    : { outcome: UNREACHABLE, detail: error?.code ?? "no answer" };

  return otherAnswer;
}

/**
 * why: one request shape for every HTTPS registry. A 404 or 410 is the
 * registry's own word that the name is unknown; a refusal warns; anything
 * else, a body that does not parse included, is no answer, never a pass.
 * `readBody` turns the parsed body into the answer's extra fields.
 */
async function askHttpRegistry({ url, fetchUrl, headers = {}, readBody }) {
  try {
    const response = await fetchUrl(url, {
      method: "GET",
      headers,
      redirect: "follow",
      signal: AbortSignal.timeout(REGISTRY_TIMEOUT_MS),
    });

    const answer = await classifyHttpResponse(response, readBody);
    return answer;
  } catch (error) {
    const unreachableAnswer = {
      outcome: UNREACHABLE,
      detail: error?.cause?.code ?? error?.name ?? "no answer",
    };

    return unreachableAnswer;
  }
}

async function classifyHttpResponse(response, readBody) {
  // why: the host and the scheme are fixed in the code; a redirect off HTTPS
  // is no answer the check trusts.
  const isOffHttps =
    typeof response.url === "string" &&
    response.url !== "" &&
    new URL(response.url).protocol !== "https:";

  if (isOffHttps) {
    const insecureAnswer = {
      outcome: UNREACHABLE,
      detail: "redirected off HTTPS",
    };

    return insecureAnswer;
  }

  if (MISSING_STATUSES.has(response.status)) {
    const missingAnswer = { outcome: MISSING };
    return missingAnswer;
  }

  if (REFUSED_STATUSES.has(response.status)) {
    const refusedAnswer = {
      outcome: UNVERIFIABLE,
      detail: `HTTP ${response.status}`,
    };

    return refusedAnswer;
  }

  const bodyFields =
    response.status === HTTP_OK ? readBody(await response.text()) : null;

  const answer =
    bodyFields === null
      ? { outcome: UNREACHABLE, detail: `HTTP ${response.status}` }
      : { outcome: FOUND, ...bodyFields };

  return answer;
}

// why: an answer printed but unreadable is no answer, not a pass.
function parseJson(text) {
  try {
    const parsed = JSON.parse(text);
    return parsed;
  } catch {
    const unreadable = null;
    return unreadable;
  }
}

/**
 * why: PyPI answers a known project with its releases; the oldest upload is
 * its first publish. A body without the project's `info` is no answer.
 */
function readPypiBody(bodyText) {
  const body = parseJson(bodyText);

  if (typeof body?.info !== "object" || body.info === null) {
    const unreadable = null;
    return unreadable;
  }

  const uploadTimes = Object.values(body.releases ?? {})
    .flat()
    .map((file) => file?.upload_time_iso_8601)
    .filter((uploadTime) => typeof uploadTime === "string")
    .sort();

  const fields = uploadTimes.length > 0 ? { createdAt: uploadTimes[0] } : {};
  return fields;
}

/**
 * why: crates.io answers a known crate with `crate`, whose `created_at` is
 * its first publish; a body without it is no answer.
 */
function readCratesBody(bodyText) {
  const crate = parseJson(bodyText)?.crate;
  const isCrate = typeof crate === "object" && crate !== null;

  const fields = isCrate ? { createdAt: crate.created_at } : null;
  return fields;
}

// why: the proxy's escaping: a capital letter is `!` and the letter in lower
// case, so a path never depends on a case-insensitive file system.
function escapeGoModulePath(modulePath) {
  const escapedPath = modulePath.replace(
    /[A-Z]/g,
    (letter) => `!${letter.toLowerCase()}`,
  );

  return escapedPath;
}

/**
 * why: a registry that asks for a pause between requests gets it: each
 * lookup starts at least `intervalMs` after the one before. `wait` and
 * `now` are injected, so the suite measures the pause without sleeping.
 */
function paceLookUp(intervalMs, lookUp) {
  let nextStart = 0;

  const pacedLookUp = async (name, options) => {
    const startTime = (options.now ?? Date.now)();
    const delay = Math.max(0, nextStart - startTime);
    nextStart = startTime + delay + intervalMs;

    await (options.wait ?? waitFor)(delay);

    const answer = await lookUp(name, options);
    return answer;
  };

  return pacedLookUp;
}

function waitFor(delayMs) {
  const waited = new Promise((resolve) => setTimeout(resolve, delayMs));
  return waited;
}

/**
 * why: one entry per ecosystem: the label a finding names, the naming rule
 * checked before any request (a name that breaks it is refused unasked), and
 * the lookup. `lookUp(name, { fetchUrl })` takes the injected `fetch`.
 */
const ADAPTERS = {
  npm: {
    label: "npm",
    isValidName: (name) => NPM_PACKAGE_NAME.test(name),
    lookUp: (name) => readNpmRegistry(name),
  },
  pypi: {
    label: "PyPI",
    isValidName: (name) => PYPI_PACKAGE_NAME.test(name),
    lookUp: (name, { fetchUrl }) =>
      askHttpRegistry({
        url: `https://pypi.org/pypi/${encodeURIComponent(name)}/json`,
        fetchUrl,
        readBody: readPypiBody,
      }),
  },
  crates: {
    label: "crates.io",
    isValidName: (name) => CRATES_PACKAGE_NAME.test(name),
    lookUp: paceLookUp(CRATES_IO_INTERVAL_MS, (name, { fetchUrl }) =>
      askHttpRegistry({
        url: `https://crates.io/api/v1/crates/${encodeURIComponent(name)}`,
        fetchUrl,
        headers: CRATES_IO_HEADERS,
        readBody: readCratesBody,
      }),
    ),
  },
  // why: the proxy answers 200 for a module it knows, with an empty list
  // when it has no tagged version; it gives no first-publish time (Q4: a
  // missing module warns, since a private one looks the same).
  go: {
    label: "Go",
    isValidName: (name) => GO_MODULE_PATH.test(name),
    isMissingWarned: true,
    lookUp: (name, { fetchUrl }) =>
      askHttpRegistry({
        url: `https://proxy.golang.org/${escapeGoModulePath(name)}/@v/list`,
        fetchUrl,
        readBody: () => ({}),
      }),
  },
  // why: Maven Central keeps a `maven-metadata.xml` for each artifact it
  // knows, and gives no first-publish time there.
  maven: {
    label: "Maven Central",
    isValidName: (name) => MAVEN_COORDINATES.test(name),
    lookUp: (name, { fetchUrl }) => {
      const [groupId, artifactId] = name.split(":");

      const answer = askHttpRegistry({
        url: `https://repo1.maven.org/maven2/${groupId.replaceAll(".", "/")}/${artifactId}/maven-metadata.xml`,
        fetchUrl,
        readBody: (bodyText) => (/<metadata[\s>]/.test(bodyText) ? {} : null),
      });

      return answer;
    },
  },
  // why: NuGet's flat container lists a package's versions under its id in
  // lower case; it gives no first-publish time there.
  nuget: {
    label: "NuGet",
    isValidName: (name) => NUGET_PACKAGE_ID.test(name),
    lookUp: (name, { fetchUrl }) =>
      askHttpRegistry({
        url: `https://api.nuget.org/v3-flatcontainer/${name.toLowerCase()}/index.json`,
        fetchUrl,
        readBody: (bodyText) =>
          Array.isArray(parseJson(bodyText)?.versions) ? {} : null,
      }),
  },
};

export const DependencyRegistries = {
  ADAPTERS,
  readNpmRegistry,
  classifyNpmAnswer,
  askHttpRegistry,
  readPypiBody,
  readCratesBody,
  paceLookUp,
  escapeGoModulePath,
  parseJson,
  FOUND,
  MISSING,
  UNVERIFIABLE,
  UNREACHABLE,
};
