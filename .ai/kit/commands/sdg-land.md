# Land Cycle: Project Inception

Landing on project: $ARGUMENTS. Runs once before the first `feat:`. It turns raw vision into a grounded backlog and declares the project stack.

Its phases, VISION, SURVEY (only on an existing codebase), SECURITY, STACK, ARCHITECTURE, SCOPE, BACKLOG and STOP, run in that order and stand in for SPEC and PLAN. The Phase Banner and `session.md` name them, as in `SDG · land: · Phase SCOPE`, and Phase STOP is its one approval gate.

> **Load now**: `.ai/kit/instructions/templates/workflow.md`, `.ai/kit/skills/writing-soul.md`, `.ai/kit/skills/checklist-soul.md`

## Outputs

- `## Vision` and `## Security baseline` sections → `.ai/backlog/context.md`
- `.ai/backlog/stack.md` populated with developer-declared languages/versions (SSOT for Phase CODE stack context)
- The flavor, proposed from evidence → `.ai/.sdg-manifest.json` and the router, through `set-flavor.mjs`
- Ordered epics → `.ai/backlog/tasks.md`
- STOP: explicit approval required before any `feat:`

## Allow-list

The only sources `land:` fetches, and the ones `audit:` reads. Never invent a source. Refusal is valid: the developer can skip any fetch, and is not pressured.

**Doc sources**, one per language entry:

- JavaScript / ECMAScript → `tc39.es/ecma262/`
- TypeScript → `typescriptlang.org/docs/`
- Node.js → `nodejs.org/api/`
- React → `react.dev/reference/`
- Astro → `docs.astro.build/`
- Python → `docs.python.org/3/`
- Go → `go.dev/doc/`
- Rust → `doc.rust-lang.org/stable/`
- Kotlin → `kotlinlang.org/docs/`
- Dart / Flutter → `dart.dev/guides`, `docs.flutter.dev/`
- .NET / C# → `learn.microsoft.com/dotnet/`
- Swift → `developer.apple.com/documentation/swift/`

**Security sources**, for any stack, read by Phase SECURITY, Phase STACK and `audit:` when it checks the baseline in `security.md`:

- OWASP Top 10 → `top10.owasp.org/`
- OWASP ASVS → `owasp.org/www-project-application-security-verification-standard/`
- OWASP Cheat Sheets → `cheatsheetseries.owasp.org/`
- Advisory data → `nvd.nist.gov/`
- Advisories per ecosystem (npm, PyPI, Go, crates.io, Maven, NuGet) → `osv.dev/`

## Phase: VISION → MODE: PLANNING

Parse input. Extract only what was explicitly stated:

- **What** is being built
- **For whom**
- **Core problem** (one sentence)
- **Signal**: greenfield (no code) or legacy (existing project)

If too vague → ask one clarifying question.

## Phase: SURVEY → MODE: PLANNING (legacy only, skip if greenfield)

Read silently: the build manifest (`package.json`, `pom.xml`, `*.csproj`, `pyproject.toml`, `go.mod`, `Cargo.toml`, whichever exist), `README.md`, entry points, folder structure, `git log --oneline -10`. Identify stack, architecture pattern, pain points.

## Phase: SECURITY → MODE: PLANNING

Security comes before the stack and the scope: the baseline depends on no language, and it should shape both.

1. **Threat model of the product**: `security.md`, Phase 0, run once for the whole product. Map the attack surfaces and data flows the vision implies (auth, money, personal data, uploads, calls to third parties) and classify them by STRIDE. A product with none says so in one line.
2. **ASVS level**: propose L1 by default, L2 for a product that holds personal data or money or authenticates users for others, L3 only on the developer's word. The developer confirms.
3. **Dated research**: offer to read, from the security sources of the Allow-list only, the OWASP Top 10 edition `security.md` names under `## Baseline` and the ASVS requirements of the chosen level.
4. **Write `## Security baseline`** in `context.md`, the date first, so the next `audit:` knows how old it is:

```md
## Security baseline

**Date:** YYYY-MM-DD · **ASVS level:** L1
**Threat model:** [one line per surface, or "none: no auth, money or personal data"]
**Sources read:** [URL, YYYY-MM-DD] per source, or "not fetched, YYYY-MM-DD" when the developer declined
**Advisories:** [identifier and entry, one per line, from Phase STACK, or "lookup not run"]
```

## Phase: STACK → MODE: PLANNING

Stack discovery is the SSOT for what Phase CODE will load in future cycles. Replace any static idiom catalogs.

### 1. Elicit languages + versions (free-form)

Ask the developer once, open-ended:

> "List every language, runtime, and major framework this project uses, with versions. One line per entry. Example: `Node.js <major> LTS`, `TypeScript <major.minor>`, `Postgres <major>`."

Then classify each entry by role: **Backend**, **Frontend**, **Data**, **Scripts**. Do not add entries the dev did not declare.

### 2. Offer optional WebFetch enrichment

Offer the doc source of each declared entry from the Allow-list, per entry (not per fetch URL). Enrichment adds one-line "what's new / LTS status" notes to each entry. Do not bloat `stack.md` with doc quotes.

### 3. Check advisories

For each entry declared with a version, offer a lookup at `osv.dev` (advisories per ecosystem) and `nvd.nist.gov`. A known vulnerability in the declared version goes into `## Security baseline` in `context.md` as one line with its identifier, and becomes a Foundation task in Phase BACKLOG. Refusal is valid, and the baseline then says the lookup was not run.

### 4. Write `.ai/backlog/stack.md`

Follow the seed shape (roles as headers, one bullet per entry):

```md
# Project Stack

> Declared during `land:`. Update directly when languages/versions change, no regen needed.

## Languages

### Backend

- `Node.js@<major> LTS`: runtime
- `TypeScript@<major.minor>`: typed superset

### Frontend

- `Astro@<major>`: SSG/SSR framework

### Data

- `Postgres@<major>`: relational DB

### Scripts

- _(none)_
```

If a role has no entries, keep the header with `_(none)_` placeholder, because downstream loaders rely on the shape.

### 5. Declare the release mode

Ask once, and write the answer as `release` in `context.md`:

> "Who cuts releases here: a single maintainer on their own machine, or a team through pull requests?"

- **Single maintainer** → `manual`. Record the command that bumps the version as `bump` in `context.md`. The bump runs locally, the release commit carries the version, and `CHANGELOG.md` is maintained by hand under `## [Unreleased]`. Nothing to configure and no CI minutes spent.
- **Team** → `derived`. Offer to wire `.ai/kit/tooling/github-actions/`, following the recipe in `.ai/kit/tooling/README.md`. From then on the agent writes neither the version nor the changelog, because the commits already carry both.

Both modes compute the same bump from the same commit types, and they differ only in where that happens. `versioning.md`, `VersionControl`, holds the table.

Default to `manual` when the answer is unclear: it needs no infrastructure, and moving to `derived` later is copying three files.

### 6. Declare the line endings

Read `.gitattributes` and `.editorconfig` at the project root, and write what they declare as `eol` in `context.md`: `lf`, `crlf`, or `undeclared`.

- **Declared** → record it. From then on the agent writes in that ending and never adds code that converts between endings, because the repository already guarantees them.
- **Undeclared** → say so, and offer the recipe in `.ai/kit/tooling/line-endings/` (README, "Activate line endings"). Without it, a Windows checkout with `core.autocrlf` turns text files into CRLF, and every tool that compares bytes (hooks, linters, manifests, budgets) disagrees with the one that wrote them. Applying it is the developer's call, since it renormalizes every text file in one commit.

## Phase: ARCHITECTURE → MODE: PLANNING

Propose the flavor from evidence, and let the developer decide. The flavors are the folders of `.ai/kit/instructions/flavors/`; each `principles.md` says what it fits.

- **Existing code**, from Phase SURVEY: layers by technical role (controllers, models, views) → `mvc`; folders per feature → `vertical-slice`; Domain, Application and Infrastructure projects (or Onion and Clean layouts) → `hexagonal`; no pattern the tree shows → `legacy`.
- **Greenfield**: `lite`, or `vertical-slice` when the vision names several independent features.
- **No evidence either way**: `lite`.

State the evidence in one line (the folders, how many). When the developer picks a flavor other than `selections.flavor` in `.ai/.sdg-manifest.json`, run `node .ai/kit/tooling/scripts/set-flavor.mjs <flavor>`: it rewrites the manifest and the router's flavor line, with no reinstall.

## Phase: SCOPE → MODE: PLANNING

Define MVP boundary:

- Constrain vision to realistic first release
- Explicitly list **out of scope** (name it, since vague exclusions don't count)
- Legacy: diagnosis before new features
- **Max 7 epics**: merge or defer if more

Present scope boundary before reaching Phase BACKLOG. If overambitious, say so and propose realistic MVP cut.

## Phase: BACKLOG → MODE: PLANNING

### 1. Update `context.md`

Add `## Vision` section (never overwrite existing content):

```md
## Vision

**Product:** [what] · **User:** [whom] · **Problem:** [one sentence]
**MVP Scope:** [in] · **Out of scope:** [deferred]
```

### 2. Write `tasks.md`

**Ordering (non-negotiable)**:

1. Foundation (scaffolding, config, CI, and the security baseline: auth model, secrets handling, input validation at the edges, the advisories Phase STACK found)
2. Data/domain (models, repos, core logic)
3. Integration (APIs, external services)
4. Application (use cases, orchestration)
5. Delivery (UI, CLI, endpoints)
6. Hardening (errors, observability)
7. Polish (docs, migration, release)

Legacy: add diagnosis epic at position 0.

Format, under `## Backlog`: `### Epic N: [Name]` with `- [TODO] feat: [atomic task]` items.

## Phase: STOP → MODE: PLANNING

Present: vision (3 lines), scope (in/out), **stack.md summary** (role counts), the security baseline (ASVS level, surfaces, advisories), the flavor with its evidence, epic list with task counts. Stop completely. No code. Wait for explicit approval. On approval, END closes the cycle (`sdg-end.md`), and its commit stages, beside the backlog files, `.ai/.sdg-manifest.json` and `AGENTS.md` (or the `AGENTS.sdg.md` sidecar) when Phase ARCHITECTURE ran `set-flavor.mjs`, so teammates and `update --auto` see the chosen flavor and a clean tree.
