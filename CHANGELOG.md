# Changelog

## [Unreleased]

### Added

- A Dependabot patch or minor update merges by itself once the check passes (`dependabot-merge` in
  `.github/workflows/check.yml`). A major update still waits for review.

## [1.1.1] - 2026-12-13

### Security

- ws 8.23.1, past GHSA-37g9-w4hg-h9qr (CVE-2026-140009, memory exhaustion through automatic pong
  replies), high, in the local runtime only: @cloudflare/vite-plugin 1.72.1,
  @cloudflare/vitest-plugin 1.10.3 and wrangler 4.171.0, which share miniflare 5.20261201.0-beta.
  Each was out seven days or more (Dependabot's cooldown). The deployed Worker never loads ws.
  dompurify, through jspdf, is already 3.5.0, which `npm audit` does not flag. `npm audit`
  (2026-12-13): 0 vulnerabilities.

### Fixed

- Every API answer in JSON declares `application/json; charset=utf-8`, as ASVS 5.0.0 V4.1.1
  asks; Hono's `json()` sent the media type bare (`security.headers.ts`).

### Changed

- The demo operations moved from `calculations/` to their own slice, `src/features/simulator/`:
  they import the Simples Nacional, which imports `calculations`, so the two slices imported each
  other. `features.boundaries.test.ts` now fails on any import cycle between slices.
- Byte-for-byte snapshots of the NF-e XML of every golden case, the NFS-e XML of the DANFSe
  sample and the OpenAPI document (`__snapshots__/`): a changed byte shows as a diff in review.
- The security baseline at OWASP ASVS 5.0.0 level 1, with its sources read on 2026-12-13
  (`.ai/backlog/context.md`), each level 1 requirement checked against the code and the deadline
  for replacing a vulnerable dependency, by severity and reach (`docs/security.md`).
- Agents work through the spec-driven-guide 12.0.0 cycle, flavor `vertical-slice`: the kit is
  committed in `.ai/kit/`, `AGENTS.md` is its router, and the hand-written agent brief moved to
  `.ai/backlog/context.md` (`docs/decisions.md`, The spec-driven-guide 12 kit, committed).
- `.github/workflows/kit-audit.yml` audits the committed kit on every pull request, and Dependabot
  waits seven days after a release before opening its pull request (`cooldown`); security updates
  do not wait.

## [1.1.0] - 2026-11-29

### Changed

- The regular regime calculator 1.7.3, database `V0074`: the NBS operation indicators keep their
  four codes through 2026-12-06 and change meaning on 2026-12-07, a week later than `V0073` had
  them. The Flyway parity is recaptured (`fixtures/open-data/flyway-parity.json`) and
  `operation-indicators.route.test.ts` checks both sides of the new date. Run
  `npm run data:load:local` again after pulling, and `npm run data:load:remote` on your own D1.
- The legal status as checked on 2026-11-29 (`reform.status.ts`): the Senate's deadline of
  2026-12-15 for the 2027 CBS rate and the joint commission of MP 1.399/2026 called for 2026-12-01.
  New official sources, and the Receita's reform page at its new address (`official.sources.ts`).
- The Sefaz-RS recheck of 2026-11-29: the schema passes and rule 866 did not fire on the 2027
  examples whose payment exceeds the note total (`sefaz.rejections.ts`, `docs/nfe.md`).

### Fixed

- A data load read 3,749,146 D1 rows, 75% of the Free plan's daily 5 million. The `SELECTIVE_TAX`
  column of `SEARCH_NCM` tested each Imposto Seletivo rate row with
  `code = substr(NCM_CD, 1, length(code))`, which no index serves. It now lists the eight prefixes
  of the code: 298,652 rows, the same search rows. `ncm.search.build.d1.test.ts` fails above 400,000
  (`docs/open-data.md`, Load cost).
- One address could calculate 60 items a minute without end. The calculations and the indicators
  lookup now share a budget of 10 requests per address in a fixed window of 10 minutes, kept in the
  Cache API after the per-minute binding; past it, `429` with the seconds left in `Retry-After`
  (`src/shared/http/request.budget.ts`, `docs/rate-limiting.md`). Searches keep their 60 a minute.

## [1.0.0] - 2026-11-22

The first version: the regular regime, the Imposto Seletivo and the Simples Nacional engines, the
read-only API, the open data ETL, the NF-e and NFS-e XML with the DANFE, the DANFSe and the XSD
validation, the golden fixtures and the playground.
