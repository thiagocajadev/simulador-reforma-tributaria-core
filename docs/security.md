# Security

The checklist this code was hardened against, and what each item found. The threat model is small on
purpose: the API takes no account, no login and no personal data, holds no secret in the code, and
serves public open data. What is left to protect is the availability of a free-plan Worker, the
integrity of what a client reads, and, for whoever builds a front end on it, the visitor's browser.

To report a vulnerability: `SECURITY.md`.

## Checklist

| Item | Result |
| --- | --- |
| Response headers on the API | `src/shared/http/security.headers.ts`, on every `/api/*` answer, 404 and 500 included. No CORS, and `Cross-Origin-Resource-Policy: same-origin`, except `/api/openapi.json`: static, with no D1 read, it answers `Access-Control-Allow-Origin: *` and `cross-origin`, so an OpenAPI reader on another site loads it by URL; `openapi.route.test.ts` pins both sides. A front end on another origin calls the API from its own server, or adds the CORS it needs. Every JSON answer declares `application/json; charset=utf-8` (ASVS 5.0.0 V4.1.1); `worker.test.ts` pins it on a 200 and a 404. |
| Response headers for a front end | `public/_headers` holds the policy a front end served by Workers static assets should ship: a Content Security Policy, HSTS, `nosniff`, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy and COOP. Scripts allow `'self'` and `'wasm-unsafe-eval'` only, which lets the XML validator compile its WebAssembly (libxml2, `xmllint-wasm`) and never lets a script evaluate text as JavaScript. `security.headers.test.ts` keeps the file and the API headers in step. The local playground is not deployed and does not use it. |
| Secrets | No secret in the code. A deploy reads its Cloudflare token from the environment or from `wrangler login` (`docs/deploy.md`). No `.env`, `.dev.vars`, key or certificate file is tracked; `.gitignore` refuses them. |
| Input limits | Every route caps what it reads, below. |
| Rate limiting | Two bindings, 60 a minute per client (`docs/rate-limiting.md`), and the gap they leave, with a WAF rule that closes it on a zone of your own. |
| Logs | One event per `500` and `429`, never the client address or the body (`docs/observability.md`). |
| Unsafe APIs | No `eval`, no `innerHTML` (the playground writes text through `textContent` only). Text typed into a note is escaped in the XML (`xml.write.ts`) and flattened before the PDF (`pdf.text.ts`). |
| Search | Searches quote every word before FTS5 `MATCH` (`search.match.ts`). |
| Personal data | The fixtures and the sample NFS-e hold fictitious parties only: CNPJ `12.345.678/0001-95`, CPF `123.456.789-00`, `exemplo.invalid` addresses, "Rua Fictícia". |
| Workflow | `.github/workflows/check.yml`: `permissions: contents: read`, every action pinned by commit SHA, `persist-credentials: false`, and no secret at all, so a fork's pull request runs the same check. `.github/workflows/kit-audit.yml` audits the committed agent kit on every pull request against the spec-driven-guide release the base branch pins, with no write access and no secret. Dependabot opens weekly update pull requests for npm and the actions, seven days after a release (`cooldown` in `.github/dependabot.yml`); security updates do not wait. One job writes: `dependabot-merge` in `check.yml` runs only on a pull request Dependabot opened, after the check passed; it merges a patch or minor update and leaves a major update for a person. |

The D1 `database_id` in `wrangler.jsonc` is a placeholder here; a real one is not a secret either,
since using it requires an API token of the account.

| Dependencies | Result |
| --- | --- |
| Known advisories | `npm audit`: 0 vulnerabilities on 2026-12-13, after v1.1.1 closed GHSA-37g9-w4hg-h9qr (ws, in the local runtime only). GHSA-hrxw-jjj6-2g2j (dompurify below 3.5.0, through jspdf) never reached the lock, which holds 3.5.0. |
| Updates | Dependabot opens grouped weekly pull requests seven days after a release (Workflow, above); a release adopted by hand waits the same seven days, unless it fixes an advisory that reaches the core. The deadlines for a vulnerable dependency are below. |

## Vulnerable dependencies

How soon a dependency with a known advisory is replaced, counted from the day a fixed release exists
(Dependabot's security update or `npm audit`, whichever reports it first). "Reaches the core" means
the vulnerable code runs in the deployed Worker, or in a browser through the code a front end takes
from `src/`; a development tool, a test runtime or a function the core never calls does not.

| Advisory | Deadline | How |
| --- | --- | --- |
| Critical or high that reaches the core | 2 days | A `fix:` release on its own; the seven-day cooldown is waived. |
| Moderate or low that reaches the core | 14 days | A `fix:` release, the cooldown kept when it fits the deadline. |
| Any severity that does not reach the core | 30 days | The next grouped bump, after the cooldown; the release notes say why it did not reach the core. |
| No fixed release yet | Until one exists | The advisory, why the core is or is not exposed, and any mitigation go into this file; checked again at every `audit:`. |

A dependency past its deadline is a finding of the next `audit:`.

## ASVS level 1

The core is held to OWASP ASVS 5.0.0, level 1 (`.ai/backlog/context.md`, Security baseline). Of its 70
level 1 requirements, read from the official CSV on 2026-12-13, many assume accounts, sessions,
tokens, OAuth, cookies, cryptography of the application's own or WebSockets, and none of those exists
here: V6.2 to V6.4 (passwords and credentials), V7 (sessions), V9 (self-contained tokens), V10 (OAuth),
V11 (nothing is encrypted or hashed; the test signature hashes nothing, below), V3.3.1 (no cookie),
V3.5 (no state-changing or authenticated function, so no CSRF target), V4.4.1 (no WebSocket), V14.3.1
(no authenticated data) and V2.3.1 (no multi-step flow). The rest, checked on 2026-12-13 against the
code (the core deploys nowhere of its own, so a fork checks the transport rows on its deploy):

| Requirement | Result |
| --- | --- |
| V1.2.1 to V1.2.3, V3.2.2 output encoding | The XML writer escapes every value (`xml.write.ts`); PDF text is flattened (`pdf.text.ts`); the playground writes through `textContent`; no `innerHTML`. |
| V1.2.4 database injection | Every D1 statement is a SQL constant with `bind()`; the SQL builders interpolate only module constants (`calculation.queries.ts`). |
| V1.2.5, V1.3.1, V1.3.2 | No OS command, no rich-text HTML, no `eval`; `'wasm-unsafe-eval'` in `public/_headers` compiles WebAssembly only. |
| V1.5.1 XXE | The uploaded XML is read in the browser with DOMParser, which fetches no external entity (`xml.upload.read.ts`); the XSD validator (xmllint-wasm) runs with no network, on the schema files it is given. The Worker parses no XML. |
| V2.1.1, V2.2.1, V2.2.2 input validation | Each route parses and caps its input in the Worker (Input limits, below), and the OpenAPI document states the shapes. |
| V3.2.1 rendering context | `nosniff`, `default-src 'none'` and a declared content type on every API answer. |
| V3.4.1 HSTS of a year or more | The Worker sends `max-age=31536000; includeSubDomains` (`security.headers.ts`). A zone's own HSTS setting replaces it, so a fork that turns HSTS on in its zone sets a year or more there. |
| V3.4.2 CORS | Only `/api/openapi.json` answers `Access-Control-Allow-Origin: *`, a fixed value on a public document with no credentials; no other route sends CORS. |
| V4.1.1 content type with charset | Every JSON answer is `application/json; charset=utf-8` (`security.headers.ts`, since v1.1.1). |
| V5.2.1, V5.2.2, V5.3 files | The core accepts no file: the XML upload reader runs in a front end's browser and parses text as XML only, and the size cap belongs to that front end. Nothing is stored or served. |
| V6.1.1 anti-automation documented | `docs/rate-limiting.md`. |
| V8.1.1 to V8.3.1 authorization | Every route is public and read-only by design; no data belongs to anyone. |
| V12.1.1, V12.2.1, V12.2.2 TLS | Cloudflare terminates TLS with a publicly trusted certificate on `workers.dev` or the fork's zone; the minimum TLS version is the zone's setting. The Worker calls no outside service. |
| V13.4.1 no `.git` exposed | The Worker serves no file: `wrangler.jsonc` declares no static assets, so no path reaches `.git`. |
| V14.2.1 no sensitive data in URLs | The GET searches carry public codes and words only. |
| V15.1.1, V15.2.1 update timeframes | Vulnerable dependencies, above: a deadline per severity and reach. The ws advisory reached no deployed path (30 days); v1.1.1 replaced it 9 days after the first Cloudflare release that carried the fix (@cloudflare/vite-plugin 1.72.1, 2026-12-04). |
| V15.3.1 only the fields needed | Not checked route by route on 2026-12-13. The data is public open data, so a field too many discloses nothing private. |

## Input limits

| Route | Limits |
| --- | --- |
| `POST /api/calculations` | Body at most 32 KB; 1 to 20 items; every field shaped and checked (`docs/calculation.md`, Request). |
| `POST /api/simples-nacional-calculations` | Body at most 32 KB; 1 to 20 items; rates as decimal strings (`docs/simples-nacional.md`). |
| `GET /api/ncm`, `/api/nbs`, `/api/classifications`, `/api/municipalities` | Search text 2 to 60 characters; `limit` 1 to 20; codes and UF by pattern. |
| `GET /api/cst`, `/api/rates`, `/api/simples-nacional-activities`, `/api/operation-indicators`, `/api/classifications/selective-tax` | Date as `YYYY-MM-DD`; codes, UF and municipality by pattern. |
| `GET /api/health` | No input. |

Every visitor value reaches D1 as a bound parameter. The SQL text interpolates only constants and
column names from the code (`calculation.queries.ts`, `validOn`), never a request value.

## Test signature

The simulated NF-e and NFS-e carry a `Signature` (`src/shared/xml/xml.signature.ts`, Epic 11) only so
that the XML passes the XSD, which requires one. **It is a test signature and signs nothing.** It has
the shape the schemas fix (an enveloped XMLDSig with C14N, RSA-SHA1 and SHA-1 over the `Id` of
`infNFe` or `infNFSe`) and fictitious values: the digest, the signature value and the certificate are
Base64 of "RESUMO SIMULADO", "ASSINATURA SIMULADA, SEM VALOR" and "SIMULADA". No key exists, nothing is
hashed, and any real check fails: a Sefaz, the national NFS-e environment (ADN) or an XMLDSig verifier
rejects it.

What a real note needs instead, for whoever takes this code to production:

1. An ICP-Brasil certificate (e-CNPJ, A1 or A3) of the issuer.
2. Real data: the issuer's key, numbering and parties, and `tpAmb` `1` (production).
3. The XMLDSig enveloped signature computed over the canonical (C14N) form of `infNFe` (or the DPS,
   for the NFS-e), with the issuer's private key.
4. Submission over mutual TLS with that certificate: to the Sefaz of the state for the NF-e, to the
   ADN for the NFS-e, which generates and signs the NFS-e itself.
5. The authorization protocol stored with the note (`nfeProc` with `protNFe`), and the DANFE drawn
   from the authorized XML.

## ICP-Brasil certificates

The code never takes, stores or uses a certificate: no field accepts a `.pfx`, and the signature
above is fictitious. These are the rules for whoever runs this code with real notes:

- An A1 certificate (`.pfx`) lives in a secrets manager or an HSM, never in the repository, an image
  or a shared drive; an A3 stays on its token or smart card.
- Sign on the issuer's own server. Never in a browser, and never on a public site.
- The certificate password is kept apart from the file.
- Never upload a certificate to an online validator or converter.
- If a certificate leaks, revoke it at the certificate authority that issued it at once.

The repository ignores `*.pfx`, `*.p12`, `*.pem` and `*.key`, and GitHub push protection refuses a
known secret at the push (Repository settings, below).

## Repository settings

On the public repository: secret scanning with push protection, private vulnerability reporting
(which `SECURITY.md` points to), Dependabot alerts and security updates, and CodeQL default setup for
JavaScript, TypeScript and GitHub Actions. A fork that publishes its own deploy turns on the same.
