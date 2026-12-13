# Technical Documentation

Executing documentation for: $ARGUMENTS.

> **Load now**: `.ai/kit/instructions/templates/workflow.md`, `.ai/kit/skills/writing-soul.md`, `.ai/kit/skills/checklist-soul.md`
> **Load also**, when the cycle touches a README: `.ai/kit/skills/writing-readme.md`. It governs the banner above the first paragraph; the soul governs every line below it.

## Phase: SPEC → MODE: PLANNING

Follow Phase SPEC from Working Protocol. Drafting templates:

**CHANGELOG** (Keep a Changelog): `## [X.Y.Z] - YYYY-MM-DD`, the heading the bump writes, with Added/Changed/Fixed/Removed sections.

**FEAT** (Feature Spec): `# FEAT-[NNN]: [Name]` with Status, Goal, Context, Solution, Verification.

**ADR** (Architecture Decision Record): `# ADR-[NNN]: [Title]` with Context (Why), Decision (What), Consequences (Impact).

## Phase: END → MODE: PLANNING

Follow Phase END from Working Protocol. Documentation must mirror code state. Sync backlog and WAIT for authorization before any commit/push, except for the one exception Phase END grants an active ai-driven run's local commits.

**Promotion (before the backlog sync).** Every voice defect the developer corrected this cycle gets distilled and promoted, or the canon and the project's notes become two sources that drift apart:

| What was learned                                 | Where it goes                                                                        |
| :----------------------------------------------- | :----------------------------------------------------------------------------------- |
| A defect class not yet named                     | `## Decisions` in `.ai/backlog/context.md`, as a class plus the test that detects it |
| A concrete instance in one language              | `## Decisions` in `.ai/backlog/context.md`, under that class name                    |
| A one-off preference with no class behind it yet | stays in `learned.md` until it recurs                                                |

A class or instance that belongs to every project is also proposed upstream, to the spec-driven-guide repository. In that repository itself the target is the source, `src/assets/skills/writing-soul.md` and `src/assets/skills/lexicon/`, not `## Decisions`. The installed kit is rewritten on every install, so the project's copy is never the place for it. The `writing-lint` hook reads only the shipped lexicon, so an instance under `## Decisions` binds the agent, not the hook, until it ships upstream. `learned.md` keeps the evidence and the history. It never keeps the canon.

> No CODE phase, so nothing is delegated. Every phase runs under the Planning mindset.
