import { describe, expect, it } from "vitest";
import { version as PACKAGE_VERSION } from "../../../package.json";
import { OPENAPI_DOCUMENT } from "./openapi.document.ts";

const JSON_INDENT = 2;
// why: the document carries the release version, which every bump changes; it is pinned to a
// placeholder so the snapshot changes only when the document does (testing.md, volatile parts).
const PINNED_VERSION = "<package.json version>";

function pinVersion(_key: string, value: unknown) {
  const pinnedValue = value === PACKAGE_VERSION ? PINNED_VERSION : value;
  return pinnedValue;
}

// why: agents and OpenAPI readers load this document by URL; a changed byte must show as a diff of
// the snapshot in review (testing.md, Golden Snapshots). Indented so the diff reads line by line.
describe("the OpenAPI document, byte for byte", () => {
  it("matches its snapshot", async () => {
    const expectedSnapshotPath = "./__snapshots__/openapi.document.json";
    const actual = `${JSON.stringify(OPENAPI_DOCUMENT, pinVersion, JSON_INDENT)}\n`;

    await expect(actual).toMatchFileSnapshot(expectedSnapshotPath);
  });
});
