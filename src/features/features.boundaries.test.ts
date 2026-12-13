import fileSystem from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The boundaries between slices (vertical-slice flavor, When Slices Grow into Modules): no import
// cycle between two slices, and the slices others build on are reached through their public files
// only. A list, not a barrel file: one module re-exporting both the Worker's SQL and the browser's
// drafts would carry the SQL into the client bundle.

const FEATURES_DIRECTORY = import.meta.dirname;
// why: `from "x"` covers imports and re-exports; `import "x"` and `import("x")` load a module too.
const IMPORT_SPECIFIER = /(?:\bfrom\s+|\bimport\s*\(?\s*)["']([^"']+)["']/g;
const PRODUCTION_FILE = /\.ts$/;
const NON_PRODUCTION_FILE = /\.test\.|\.fixture\./;

const PUBLIC_FILES: Record<string, string[]> = {
  calculations: [
    "calculation.dto.ts",
    "calculation.facts.ts",
    "calculation.queries.ts",
    "calculation.request.ts",
    "calculation.service.ts",
    "calculation.view.ts",
    "operation.draft.ts",
    "selective.tax.draft.ts",
  ],
  rates: ["rates.compose.ts", "rates.dto.ts", "rates.repository.ts"],
};

interface SliceImport {
  fromSlice: string;
  fromFile: string;
  toSlice: string;
  toFile: string;
}

function listSlices() {
  const slices = fileSystem
    .readdirSync(FEATURES_DIRECTORY, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  return slices;
}

function readSliceImports(slice: string) {
  const sliceDirectory = path.join(FEATURES_DIRECTORY, slice);
  const productionFiles = fileSystem
    .readdirSync(sliceDirectory)
    .filter((name) => PRODUCTION_FILE.test(name) && !NON_PRODUCTION_FILE.test(name));
  const sliceImports = productionFiles.flatMap((fromFile) => {
    const text = fileSystem.readFileSync(path.join(sliceDirectory, fromFile), "utf8");
    const specifiers = [...text.matchAll(IMPORT_SPECIFIER)].map((match) => match[1] ?? "");
    return specifiers.flatMap((specifier) => toSliceImport({ slice, fromFile, specifier }));
  });
  return sliceImports;
}

function toSliceImport(input: { slice: string; fromFile: string; specifier: string }) {
  const { slice, fromFile, specifier } = input;
  // why: a slice name never starts with a dot, so "../../../package.json" is not read as a slice.
  const featurePath = specifier.match(/^(?:@\/features|\.\.)\/([^./][^/]*)\/(.+)$/);
  const isOtherSlice = featurePath !== null && featurePath[1] !== slice;
  const sliceImports: SliceImport[] = isOtherSlice
    ? [{ fromSlice: slice, fromFile, toSlice: featurePath[1] ?? "", toFile: featurePath[2] ?? "" }]
    : [];
  return sliceImports;
}

function findCycles(sliceImports: SliceImport[]) {
  const edges = new Set(
    sliceImports.map((sliceImport) => `${sliceImport.fromSlice}>${sliceImport.toSlice}`),
  );
  const cycles = [...edges]
    .map((edge) => edge.split(">"))
    .filter(
      ([fromSlice, toSlice]) =>
        edges.has(`${toSlice}>${fromSlice}`) || reaches(edges, toSlice ?? "", fromSlice ?? ""),
    )
    .map(([fromSlice, toSlice]) => `${fromSlice} -> ${toSlice}`);
  return cycles;
}

function reaches(edges: Set<string>, start: string, goal: string) {
  const visited = new Set<string>();
  const pending = [start];

  while (pending.length > 0) {
    const slice = pending.pop() ?? "";
    if (slice === goal) {
      return true;
    }
    if (!visited.has(slice)) {
      visited.add(slice);
      const nextSlices = [...edges]
        .filter((edge) => edge.startsWith(`${slice}>`))
        .map((edge) => edge.split(">")[1] ?? "");
      pending.push(...nextSlices);
    }
  }

  return false;
}

describe("the boundaries between slices", () => {
  it("leave no import cycle between two slices", () => {
    const sliceImports = listSlices().flatMap(readSliceImports);

    const expectedCycles: string[] = [];
    const actualCycles = findCycles(sliceImports);

    expect(actualCycles).toStrictEqual(expectedCycles);
  });

  it("declare as public only files that exist", () => {
    const expectedMissing: string[] = [];
    const actualMissing = Object.entries(PUBLIC_FILES).flatMap(([slice, publicFiles]) =>
      publicFiles
        .filter(
          (publicFile) => !fileSystem.existsSync(path.join(FEATURES_DIRECTORY, slice, publicFile)),
        )
        .map((publicFile) => `${slice}/${publicFile}`),
    );

    expect(actualMissing).toStrictEqual(expectedMissing);
  });

  it("reach calculations and rates through their public files only", () => {
    const sliceImports = listSlices().flatMap(readSliceImports);

    const expectedReachingInside: string[] = [];
    const actualReachingInside = sliceImports
      .filter((sliceImport) => {
        const publicFiles = PUBLIC_FILES[sliceImport.toSlice];
        const isGuarded = publicFiles !== undefined;
        return isGuarded && !publicFiles.includes(sliceImport.toFile);
      })
      .map(
        (sliceImport) =>
          `${sliceImport.fromSlice}/${sliceImport.fromFile} -> ${sliceImport.toSlice}/${sliceImport.toFile}`,
      );

    expect(actualReachingInside).toStrictEqual(expectedReachingInside);
  });
});
