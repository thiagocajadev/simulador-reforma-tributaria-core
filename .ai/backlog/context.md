# simulador-reforma-tributaria-core: the public core of a simulator for Brazil's consumption tax reform

The project brief for an AI agent working in this repository; `AGENTS.md` (the spec-driven-guide
router) sends every session here first. People read `README.md` first; this file is the same
project, for you.

## What this is

The core of a simulator for Brazil's consumption tax reform (CBS, IBS and IS, LC 214/2025): the
calculation engines ported from the Receita Federal's open source calculators, a read-only API on a
Cloudflare Worker (Hono, D1), the ETL that builds the open data, the NF-e and NFS-e XML with their
PDFs and XSD validation, and the golden fixtures that prove the port. There is no site; `playground/`
is a local development page.

## Read first

1. `docs/decisions.md`: the conventions and every decision, with its reason. Do not undo one without
   saying so.
2. `docs/porting.md`: what the project is made of (rules, data, safety net) and in what order to
   change it.
3. The doc of the area you touch: `docs/calculation.md`, `docs/simples-nacional.md`, `docs/nfe.md`,
   `docs/nfse.md`, `docs/open-data.md`, `docs/upstream.md`.

## Commands

| Command | When |
| --- | --- |
| `npm ci` | After cloning with `--recurse-submodules` |
| `npm run data:load:local` | Once, and after an upstream update: builds the open data and loads the local D1 |
| `npm run dev` | The Worker and the playground at `http://localhost:5173` |
| `npm run check` | Before every commit: typecheck, Biome, the names audit and the three test projects |
| `npm run lint:fix` | Biome fixes what it can |
| `npm run build` | Typecheck and the Worker bundle, without deploying |

## Where things live

| Path | What |
| --- | --- |
| `src/worker/index.ts` | The Worker: routes, rate limiting, security headers, errors |
| `src/features/<feature>/` | One slice per feature: `*.route.ts`, `*.service.ts`, `*.repository.ts`, `*.dto.ts`, the domain, and the tests beside them |
| `src/features/calculations/` | The regular regime and the Imposto Seletivo |
| `src/features/simples-nacional/` | The Simples Nacional |
| `src/features/simulator/` | The demo operations a front end loads in one click (the playground does) |
| `src/features/nfe/`, `src/features/nfse/` | The XML, the DANFE and the DANFSe |
| `src/features/openapi/` | The OpenAPI 3.1 document, by hand |
| `src/shared/` | Decimal math, formatting, HTTP envelope, XML writing and XSD validation, PDF text, registries |
| `scripts/open-data/` | The ETL from the upstream Flyway SQL to the D1 dump |
| `fixtures/` | The golden fixtures captured from the official calculators |
| `upstream/` | The Receita Federal calculators, as git submodules: reference only |
| `playground/`, `index.html` | The local development page |

## Rules

- Never hard-code a rate, a code table or a formula: the engine runs what the open data holds.
- Never compute money with JavaScript numbers: decimals are strings, through `src/shared/math/`,
  rounded HALF_EVEN as the upstream does.
- Never edit a golden fixture by hand to make a test pass. A fixture changes only by capturing it
  again from the official calculator (`docs/upstream.md`).
- Never change the submodules in `upstream/`, and never run them in production.
- Every request value reaches D1 as a bound parameter; every route validates its input at the edge.
- A new or changed route updates `openapi.document.ts`; the route coverage test fails otherwise.
- A fact the code states goes into its registry with a test (`docs/decisions.md`, Registries); a link
  enters only after it was opened.
- Names follow `docs/decisions.md`, Naming; `npm run audit:names` checks them.
- No secret, certificate or `.env` file in the repository.
- Do not claim a behaviour of this code from memory: read the file, and cite it.

## How to work

1. Say what you will change and why before changing it; for a rule, name the upstream code
   (`REG-004`, `VSN-019`) and the source.
2. Make the smallest change that does it, with its test: happy path, edge, failure.
3. Run `npm run check`; fix what fails instead of skipping it.
4. Update the docs the change touches, and `docs/decisions.md` when it is a decision.

## Security baseline

**Date:** 2026-12-13 · **ASVS level:** L1 (no login, no money, no personal data; developer, audit: spec-driven-guide 12, 2026-12-13)
**Threat model:** STRIDE per surface; mitigations and the L1 check in `docs/security.md`, ASVS level 1.
- Public API `/api/*` (searches, calculations, OpenAPI): denial of service against the Free plan quota (per-minute rate limiting bindings, the calculation budget, input caps); tampering through injection (D1 statements bound, FTS5 terms quoted); information disclosure (no personal data held, logs without the client address). No spoofing or repudiation surface: no account exists.
- Work done in the browser of a front end built on the core (the XML writers, the PDFs, the XSD validator, the uploaded XML reader): script injection (XML escaped, PDF text flattened, text rendered through `textContent`), XXE (DOMParser fetches no external entity; xmllint-wasm runs with no network). The core deploys no page; `public/_headers` is the policy a front end should ship.
- Supply chain and delivery: a malicious or vulnerable package (Dependabot weekly with a 7-day cooldown, `npm audit`), the workflows (actions pinned by SHA, no secret), the kit (`kit-audit.yml`).
**Sources read:**
- OWASP Top 10:2025, https://top10.owasp.org/2025/, 2026-12-13
- OWASP ASVS 5.0.0 (2025-05-30), https://asvs.owasp.org/ and its CSV, https://raw.githubusercontent.com/OWASP/ASVS/v5.0.0/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.csv, 2026-12-13 (70 level 1 requirements)
- OWASP HTTP Headers Cheat Sheet, https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html, 2026-12-13
- Cloudflare Workers security model, https://developers.cloudflare.com/workers/reference/security-model/, 2026-12-13
- Cloudflare D1 prepared statements, https://developers.cloudflare.com/d1/worker-api/prepared-statements/, 2026-12-13
- Cloudflare rate limiting binding, https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/, 2026-12-13
- Dependabot options, cooldown, https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference, 2026-12-13
**Advisories:**
- GHSA-37g9-w4hg-h9qr (CVE-2026-140009), https://github.com/advisories/GHSA-37g9-w4hg-h9qr, ws 8.21.0 and 8.22.0 in the local runtime: fixed in v1.1.1 (ws 8.23.1).
- GHSA-hrxw-jjj6-2g2j (CVE-2026-144292), https://github.com/advisories/GHSA-hrxw-jjj6-2g2j, dompurify below 3.5.0 through jspdf: not present, the lock holds 3.5.0.

## Partner

Dev Partner is the Founder/Dev. Say "Hello Dev". Communication in English.
