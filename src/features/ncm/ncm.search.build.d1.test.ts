// Pins the D1 rows the dump spends building SEARCH_NCM: every reload of the remote D1 pays it
// from the 5 million reads a day (docs/open-data.md, Load cost).

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, inject, it } from "vitest";
import { seedOpenData } from "@/shared/testing/open-data.seed.ts";

const SEARCH_NCM_STATEMENT_PREFIX = "INSERT INTO SEARCH_NCM";
const SEARCH_NCM_RESET_STATEMENTS = [
  "DROP TABLE IF EXISTS SEARCH_NCM;",
  "CREATE VIRTUAL TABLE SEARCH_NCM",
];
// why: 298,652 measured on 2026-11-23; the scan per NCM it replaced read 3,675,147.
const MAX_SEARCH_NCM_ROWS_READ = 400_000;

function findDumpStatement(prefix: string) {
  const statements = inject("openDataStatements");
  const statement = statements.find((candidate) => candidate.startsWith(prefix));

  if (!statement) {
    throw new Error(`The dump has no statement starting with "${prefix}".`);
  }

  return statement;
}

async function rebuildSearchNcm() {
  for (const prefix of SEARCH_NCM_RESET_STATEMENTS) {
    await env.OPEN_DATA.prepare(findDumpStatement(prefix)).run();
  }

  const result = await env.OPEN_DATA.prepare(findDumpStatement(SEARCH_NCM_STATEMENT_PREFIX)).run();
  return result;
}

describe("SEARCH_NCM build in the dump", () => {
  beforeAll(async () => {
    await seedOpenData();
  });

  it("reads each selective tax rate through the index, not once per NCM", async () => {
    const { meta } = await rebuildSearchNcm();

    const expectedMaxRowsRead = MAX_SEARCH_NCM_ROWS_READ;
    const actualRowsRead = meta.rows_read;

    expect(actualRowsRead).toBeLessThan(expectedMaxRowsRead);
  });
});
