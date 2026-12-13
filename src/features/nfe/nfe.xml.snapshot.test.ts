import { describe, expect, it } from "vitest";
import { buildNfeDocument } from "./nfe.document.ts";
import { NFE_GOLDEN_CASES, readNfeGoldenCase } from "./nfe.fixture.ts";
import { writeNfeXml } from "./nfe.xml.ts";

// why: the XML goes to a Sefaz validator and to whoever builds on the core; a byte that changes must
// show as a diff of the snapshot in review (testing.md, Golden Snapshots). Update one only when the
// commit says why.
describe("the NF-e XML of each golden case, byte for byte", () => {
  it.each(NFE_GOLDEN_CASES)("matches its snapshot: %s", async (caseName) => {
    const { input } = readNfeGoldenCase(caseName);

    const expectedSnapshotPath = `./__snapshots__/${caseName}.nfe.xml`;
    const actual = writeNfeXml(buildNfeDocument(input));

    await expect(actual).toMatchFileSnapshot(expectedSnapshotPath);
  });
});
