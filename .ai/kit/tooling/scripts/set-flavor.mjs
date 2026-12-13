#!/usr/bin/env node
/**
 * set-flavor: switches the project's architectural flavor without a reinstall.
 *
 *   node .ai/kit/tooling/scripts/set-flavor.mjs <flavor>
 *
 * The kit carries every flavor under `.ai/kit/instructions/flavors/<name>/`,
 * so a switch only rewrites two records: `selections.flavor` in
 * `.ai/.sdg-manifest.json` and the flavor line of the router (`AGENTS.md`, or
 * the `AGENTS.sdg.md` sidecar). The audit rebuilds the router from the
 * manifest's selections, so both change together or neither does.
 *
 * Exit 0: switched, or already on that flavor (nothing written).
 * Exit 1: unknown flavor (the valid ones are listed), no manifest, or no
 * flavor line in the router. Nothing is written on any failure.
 */

import fileSystem from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// why: the installer renders the same names through `displayName`, which reads
// this table, so the line written here is the line the audit expects.
const FLAVOR_DISPLAY_NAMES = {
  lite: "Lite",
  "vertical-slice": "Vertical Slice",
  mvc: "MVC",
  legacy: "Legacy Pipeline",
  hexagonal: "Hexagonal (Ports & Adapters)",
};

const SWITCHED_EXIT = 0;
const REFUSED_EXIT = 1;
const MANIFEST_FILE = path.join(".ai", ".sdg-manifest.json");
const FLAVORS_FOLDER = path.join(".ai", "kit", "instructions", "flavors");
const ROUTER_FILES = ["AGENTS.md", "AGENTS.sdg.md"];
const FLAVOR_LINE =
  /^- `\.ai\/kit\/instructions\/flavors\/[^/`]+\/principles\.md`, Flavor: .*$/m;

function run() {
  switchFlavorFromProcess();
}

function switchFlavorFromProcess() {
  const exitCode = switchFromCommandLine(process.argv.slice(2), process.cwd());

  process.exitCode = exitCode;
}

function switchFromCommandLine(args, projectRoot) {
  const requestedFlavor = args[0];
  const projectFiles = readProjectFiles(projectRoot);

  const outcome = planFlavorSwitch({ requestedFlavor, ...projectFiles });

  if (outcome.isFailure) {
    console.error(`❌ set-flavor: ${outcome.reason}`);
    return REFUSED_EXIT;
  }

  if (outcome.isUnchanged) {
    console.log(
      `ℹ️  set-flavor: already on ${requestedFlavor}; nothing written.`,
    );

    return SWITCHED_EXIT;
  }

  writeProjectFiles(projectRoot, projectFiles.routerName, outcome);

  console.log(
    `✅ set-flavor: ${outcome.previousFlavor} → ${requestedFlavor}, in the manifest and ${projectFiles.routerName}.`,
  );

  return SWITCHED_EXIT;
}

function readProjectFiles(projectRoot) {
  const manifestPath = path.join(projectRoot, MANIFEST_FILE);
  const flavorsPath = path.join(projectRoot, FLAVORS_FOLDER);

  const manifestText = fileSystem.existsSync(manifestPath)
    ? fileSystem.readFileSync(manifestPath, "utf8")
    : null;

  const availableFlavors = fileSystem.existsSync(flavorsPath)
    ? fileSystem
        .readdirSync(flavorsPath, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
    : [];

  const routerName =
    ROUTER_FILES.find((name) => {
      const routerPath = path.join(projectRoot, name);

      const hasFlavorLine =
        fileSystem.existsSync(routerPath) &&
        FLAVOR_LINE.test(fileSystem.readFileSync(routerPath, "utf8"));

      return hasFlavorLine;
    }) ?? null;

  const routerText = routerName
    ? fileSystem.readFileSync(path.join(projectRoot, routerName), "utf8")
    : null;

  const projectFiles = {
    manifestText,
    availableFlavors,
    routerName,
    routerText,
  };

  return projectFiles;
}

/**
 * why: pure over the file contents, so the tests check every verdict, and the
 * router the switch produces, without writing a project to disk.
 */
function planFlavorSwitch({
  requestedFlavor,
  manifestText,
  availableFlavors,
  routerText,
}) {
  if (!requestedFlavor) {
    const noFlavor = failure(
      `name a flavor: ${availableFlavors.join(", ") || "none found in .ai/kit/instructions/flavors/"}`,
    );

    return noFlavor;
  }

  if (!availableFlavors.includes(requestedFlavor)) {
    const unknownFlavor = failure(
      `unknown flavor "${requestedFlavor}"; available: ${availableFlavors.join(", ") || "none found in .ai/kit/instructions/flavors/"}`,
    );

    return unknownFlavor;
  }

  const manifest = parseManifest(manifestText);

  if (!manifest?.selections) {
    const noManifest = failure(
      "no readable .ai/.sdg-manifest.json with selections; run init first",
    );

    return noManifest;
  }

  if (routerText === null) {
    const noRouter = failure(
      "no flavor line in AGENTS.md or AGENTS.sdg.md; run init to regenerate the router",
    );

    return noRouter;
  }

  const previousFlavor = manifest.selections.flavor;
  const routerLine = composeFlavorLine(requestedFlavor);

  const isUnchanged =
    previousFlavor === requestedFlavor &&
    routerText.match(FLAVOR_LINE)[0] === routerLine;

  if (isUnchanged) {
    const unchanged = { isFailure: false, isUnchanged: true };
    return unchanged;
  }

  const nextManifest = {
    ...manifest,
    selections: { ...manifest.selections, flavor: requestedFlavor },
  };

  const switched = {
    isFailure: false,
    isUnchanged: false,
    previousFlavor,
    manifestText: `${JSON.stringify(nextManifest, null, 2)}\n`,
    routerText: routerText.replace(FLAVOR_LINE, routerLine),
  };

  return switched;
}

function parseManifest(manifestText) {
  if (manifestText === null) {
    const absentManifest = null;
    return absentManifest;
  }

  try {
    const manifest = JSON.parse(manifestText);
    return manifest;
  } catch {
    const unreadableManifest = null;
    return unreadableManifest;
  }
}

function composeFlavorLine(flavor) {
  const flavorName = FLAVOR_DISPLAY_NAMES[flavor] ?? flavor;

  const flavorLine = `- \`.ai/kit/instructions/flavors/${flavor}/principles.md\`, Flavor: ${flavorName}`;
  return flavorLine;
}

function failure(reason) {
  const failedOutcome = { isFailure: true, reason };
  return failedOutcome;
}

function writeProjectFiles(projectRoot, routerName, outcome) {
  fileSystem.writeFileSync(
    path.join(projectRoot, MANIFEST_FILE),
    outcome.manifestText,
  );

  fileSystem.writeFileSync(
    path.join(projectRoot, routerName),
    outcome.routerText,
  );
}

function isDirectRun() {
  if (!process.argv[1]) {
    return false;
  }

  const currentFile = fileURLToPath(import.meta.url);
  const entryFile = fileSystem.realpathSync(path.resolve(process.argv[1]));

  const isEntry = currentFile === entryFile;
  return isEntry;
}

// why: Node resolves the entry module through junctions and symlinks but
// leaves `process.argv[1]` as typed, so the comparison resolves it too;
// otherwise a project reached through a link prints nothing and exits 0.
if (isDirectRun()) {
  run();
}

export const SetFlavor = {
  FLAVOR_DISPLAY_NAMES,
  planFlavorSwitch,
  switchFromCommandLine,
};
