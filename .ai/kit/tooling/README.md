# Tooling (optional, inert)

Pre-made scripts and hooks. **Nothing is wired by default**. `spec-driven-guide init` copies
these files into `.ai/kit/tooling/` and wires none of them: no devDep is added,
`package.json` gains only the `bump` script described below, and the one hook
it writes is a `.husky/pre-push` line that runs `npm test`, only where `.husky/`
already exists (`--no-bump` skips both). Activate on demand with agent assistance or manually.

The kit carries what runs and leaves out the tests: no `*.test.mjs` and no
`hooks/fixtures/` reach `.ai/kit/`, and the published package leaves them out
too. Where this file names a test, it names the one in the spec-driven-guide
repository, where `npm test` runs it.

## Inventory

### `scripts/prune-backlog.mjs`

Trims a `## Done` section in `.ai/backlog/tasks.md` to the N most recent entries.
END no longer writes that section: a closed cycle is recorded in CHANGELOG and
git log. The script is for a `## Done` an older release left behind, which no
install rewrites; deleting the section by hand does the same job.

```
node .ai/kit/tooling/scripts/prune-backlog.mjs [--keep N]
```

- Default `N = 3`.
- Idempotent: running twice with the same `--keep` is a no-op.
- A `tasks.md` with no `## Done` prunes clean: nothing to do.

### `scripts/recall-backlog.mjs`

Prints the `learned.md` and `troubleshoot.md` entries that name the files a
request touches, so Phase SPEC reads those instead of the whole files.

```
node .ai/kit/tooling/scripts/recall-backlog.mjs <path> [<path>...]
```

- An entry matches on the same path, a directory that holds it, a file inside
  a directory given as the path, or its bare file name. An absolute path is
  read relative to the project.
- No match prints nothing and exits 0. No usable path prints the usage and
  exits 1.
- The output stays under 2 KB: whole entries first, then the first line of
  each entry that did not fit, then the count of any left out.
- Run by `workflow.md`, Phase SPEC, step 5.

### `scripts/check-scope.mjs`

Holds an ai-driven run's commits to its impact map, and warns on a guided
cycle's. Run from a git `pre-commit` hook at the project root:

```
node .ai/kit/tooling/scripts/check-scope.mjs
```

- During an ai-driven run, every staged path, deletions included, must match
  `## Changed` of `.ai/backlog/impact-map.md`, or be `CHANGELOG.md` or under
  `.ai/backlog/`. Any other path is named and the commit refused, since a file
  outside the impact map is an impediment of the run (`ai-driven.md`, Obstacle or impediment).
- `## Changed` is read as its backticked spans: braces expand
  (`{a,b}.mjs`), a span ending in `/` covers a directory, `*` and `**` are
  globs, a span with no `/` matches by file name, and `./README.md` names the
  root file only.
- During a run with no map, or a map that names no path, it refuses: the
  run's package requires the map.
- Outside a run, in a guided cycle (an `[IN_PROGRESS]` task under `## Active`
  of `session.md`) whose map names paths, each staged path outside the map
  is printed to stderr as a warning and the commit goes on: the developer
  approves a guided commit and reads the warning there. With no task in
  progress or an idle map it says it skipped and exits 0.
- It cannot tell an approved map from one edited later; it holds the commit to
  the map as written. With `--message <file>`, run from the `commit-msg` hook,
  it records which map that was: during a run it adds
  `Scope-Map: sha256:<12 hex>`, a digest of `## Changed`, to the message's
  trailers. Two values across a run's commits mean the map changed mid-run; a
  run commit without the trailer was made with the hooks off. Outside a run it
  writes nothing.

### `scripts/check-secrets.mjs`

Refuses a commit whose staged added lines hold a credential. The shipped
`husky/pre-commit` runs it first, before the opt-in review:

```
node .ai/kit/tooling/scripts/check-secrets.mjs
```

- It reads `git diff --cached -U0` and matches each added line against token
  shapes with a fixed prefix: a private key header, AWS access key ids, GitHub,
  npm and Slack tokens, Anthropic, OpenAI and Google API keys, Stripe live
  keys. A hit names the file, the line and the kind; of the token it prints
  only the first four characters, which every shape fixes, and its length.
- A line that must keep such a shape (a test fixture, a documented example)
  ends with `secret-scan: allow <reason>`. An allow without a reason in words
  is refused on any line, so the exception stays readable in the diff.
- It is the local half, and a narrow one: no entropy heuristic, no history
  scan. For both, run Gitleaks (`gitleaks git --staged` in the same hook) or
  another scanner the team trusts. The server half is GitHub push protection,
  a repository setting under Code security, which blocks a push that carries a
  secret of a type it recognizes, even when the hooks were skipped.

### `scripts/check-dependencies.mjs`

Refuses a dependency the registry does not know. The shipped `husky/pre-commit`
runs it after the secret scan:

```
node .ai/kit/tooling/scripts/check-dependencies.mjs
node .ai/kit/tooling/scripts/check-dependencies.mjs --base origin/main --strict
```

- It lists the names a staged `package.json`, at any depth, adds to `dependencies`,
  `devDependencies`, `optionalDependencies` or `peerDependencies`, and asks
  `npm view` about each. A staged `requirements*.txt`, a file of a
  `requirements/` folder, or a `pyproject.toml` is read the same way, and PyPI is asked over HTTPS; a staged
  `Cargo.toml` asks crates.io, a `go.mod` the Go module proxy, a `pom.xml`
  Maven Central, and a `*.csproj` nuget.org. A name the registry does
  not know is refused: an agent can write one, and anyone can register it
  later. A package first
  published less than 30 days ago warns. A private registry that refuses the
  question warns that it could not verify.
- `npm` answers, so the project's `.npmrc` registry and auth apply, and only
  names already in the manifest leave the machine. An npm alias is read by its
  target; a path, git or workspace spec is named and not looked up.
- Offline, it reports skipped and exits 0, so the network never blocks a
  commit. `--strict` fails instead, as it does on a `--base` ref git does not
  know; with `--base <ref>` it compares the working tree with a ref, which is
  how CI runs it after checkout, and a file reached through a link outside
  the repository is not read. A manifest that does not parse is refused in
  every mode.
- A name kept with a new target (`foo` moved to `npm:other@1` or to a git URL)
  is looked up as added: the name is old, the code is not.
- Each finding names its manifest, and its line where the format keeps one. A
  manifest the change deletes adds nothing. A registry that does not answer
  is asked once per run, not once per name.
- Python: a requirements line is read as pip reads it, an `-r` include
  inside the repository is followed and its lines named by their own file, and
  a URL, VCS, path or editable requirement is named and not looked up.
  `pyproject.toml` is read in `[project]`, `[dependency-groups]` and
  Poetry's dependency tables, and uv's `dev-dependencies`. Names are compared
  as PEP 503 says. An include with another name is read when the file that
  names it changes, not on its own.
- A manifest that routes its names to a private source is skipped with its
  reason, and none of its names leaves the machine: a requirements file with
  `--index-url`, `--extra-index-url`, `--find-links` or `--no-index` (its
  includes too, and a file staged alone that such a file includes), a
  `pyproject.toml` that declares a Poetry, uv or PDM index, a `Cargo.toml`
  under a `.cargo/config.toml` (or `.cargo/config`) that replaces crates.io,
  in its folder, any folder above it, or `CARGO_HOME`, a `go.mod` read while
  `GOPROXY` names another proxy first (its value is never printed), a
  `pom.xml` that declares `<repositories>` or `<pluginRepositories>`, or sits
  under a Maven settings file (`~/.m2/settings.xml`,
  `$MAVEN_HOME/conf/settings.xml`) that mirrors Maven Central or adds a
  repository, a `*.csproj` that names a source in `<RestoreSources>` or
  `<RestoreAdditionalProjectSources>`, or sits under a `nuget.config` that
  names a source other than nuget.org, in its folder, any folder above it, or
  the user's own. A config in the repository counts whether git tracks it or
  ignores it. A Go module that `GOPRIVATE` or `GONOPROXY`
  matches is skipped on its own; each Go setting is read as `go` reads it,
  the environment first, then the file `go env -w` writes.
  npm never needs this: it answers through the project's `.npmrc`.
- Rust: `Cargo.toml` is read in `[dependencies]`, `[dev-dependencies]`,
  `[build-dependencies]`, their `[target.<cfg>.*]` forms and
  `[workspace.dependencies]`. A crate renamed with `package` is asked by its
  real name; a `path`, `git` or `workspace = true` dependency is named and not
  looked up, and one with `registry` names the project's own registry, so its
  name never reaches crates.io. crates.io is asked with a `User-Agent` that
  names the tool, at most once a second, as its policy asks.
- Go: every `require` of a `go.mod`, single or in a block, is asked of the
  public proxy, `proxy.golang.org`, with each capital letter escaped as the
  proxy wants. A `replace` to a folder keeps the module off the proxy; one to
  another module asks that module, the one `go` fetches. A module the proxy
  does not know warns and never refuses: a private module looks the same, and
  belongs in `GOPRIVATE`. No age warning: the proxy gives no first-publish
  time.
- Maven: every `<dependency>` of a `pom.xml`, in `<dependencies>`,
  `<dependencyManagement>` or a plugin's list, is asked of Maven Central as
  `groupId:artifactId`. A `${property}` is resolved from the same file
  (`${project.groupId}` and `${project.version}` included); one it does not
  define is named, not verified. A `system` dependency is a file on disk, and
  a module of this repository (another `pom.xml` here declares it) is built
  here, so neither is asked. Nor is an artifact in the project's own group or
  below it: a company's parent or settings may serve it, and Maven Central
  verifies who owns a group, so no one else can squat a name there.
- NuGet: every `<PackageReference Include="...">` of a `*.csproj` is asked of
  nuget.org, its version an attribute or a child; `Update` adds no reference,
  and an `Include` built from an MSBuild property or a wildcard is named, not
  verified.
- Maven Central and NuGet give no first-publish time, so neither warns on
  age.
- A new dependency in an ai-driven run stays an impediment whatever this
  says (`ai-driven.md`): the check informs, the developer decides.

### `scripts/check-citations.mjs`

Checks that every `file:line` a text cites exists. The shipped
`husky/commit-msg` runs it on the commit message, and the audit's
"Citations" check runs it on `.ai/backlog/`, in every project:

```
node .ai/kit/tooling/scripts/check-citations.mjs --message "$1"
node .ai/kit/tooling/scripts/check-citations.mjs
```

- A citation is a backticked span shaped `path:line` or `path:line-line`
  whose extension a file of the project uses, so a time, `localhost:3000` or
  a name without backticks never fires.
- The path resolves from the project root, or as the one tracked file whose
  path ends with it (`sdg-end.md:18` resolves), then as the one file of the
  installed kit, only when no project file matches (a project file wins, and
  the kit is never a second candidate for the same name). A file that does not resolve, a
  name two files end with, and a line past the end are refused, each named by
  where the citation sits.
- The backlog read is every `.ai/backlog/*.md` but `session.md` and
  `impact-map.md`; a commit message is read without git's comment lines.
- It proves the citation resolves, not that the line says what the claim
  says. A refused message names the fix: correct the path or the line, or
  drop the backticks when the span is not a citation.

### `scripts/session-mode.mjs`

Tells a check whether an ai-driven run is in progress: `.ai/backlog/session.md`,
found from the start directory upward, holds a line starting with `ai-driven`
under `## Mode` and an `[IN_PROGRESS]` task under `## Active`. Both are needed,
because a mode turned on until turned off stays in `## Mode` after the run, and
the commits after the final report are the developer's. A missing or unreadable
file reads as no run. `git-guard` and `check-scope` import it.

### `scripts/set-flavor.mjs`

Switches the project's architectural flavor without a reinstall:

```bash
node .ai/kit/tooling/scripts/set-flavor.mjs vertical-slice
```

The kit carries every flavor under `instructions/flavors/<name>/`, so the
switch rewrites two records only: `selections.flavor` in
`.ai/.sdg-manifest.json` and the flavor line of `AGENTS.md` (or the
`AGENTS.sdg.md` sidecar). The audit rebuilds the router from the manifest's
selections, so the two change together. It exits 1 and writes nothing on an
unknown flavor (it lists the valid ones), a missing manifest, or a router
with no flavor line; it exits 0 and writes nothing when the project is
already on that flavor. `land:`, Phase ARCHITECTURE, runs it when the
developer picks a flavor other than the installed one.

### `scripts/check-update.mjs` and `scripts/auto-update-policy.mjs`

The kit's auto-update, on by default. The router's Session Start runs the
check before any task:

```
node .ai/kit/tooling/scripts/check-update.mjs          # at most two lines
node .ai/kit/tooling/scripts/check-update.mjs --json   # one object
```

- It finds the project from the folder it runs in, upward, by
  `.ai/.sdg-manifest.json`, and asks the npm registry at most once a day:
  the answer is kept in `tmp/sdg/update-check.json`, which the managed
  `.gitignore` block already ignores, and judged again every session, so a
  release that leaves its cooldown applies with no new request.
- `auto-update-policy.mjs` gives the verdict, the same rules `update --auto`
  applies to itself: `skipped` (`disabled`, `ci`, `offline`, `oversized`,
  `no-manifest`), `current`, `notify` with the reason the release waits
  (`cooldown` with its date, `major`, `opted-out`, `in-cycle`,
  `dirty-tree`), or `apply` with the pinned
  `npx spec-driven-guide@<version> update --auto`. Only the newest release
  of the installed major that is past `COOLDOWN_DAYS` and not deprecated
  can apply.
- A registry that does not answer is `skipped: offline`, never `current`;
  a failure nobody foresaw is `skipped: error` with its cause. The exit code
  is always 0: the check never blocks a session.
- `SDG_AUTO_UPDATE=off` (or `0`, `false`) turns the check off before any
  request; a non-empty `CI` other than `0` or `false` skips it.
  `selections.autoUpdate: false` in the manifest keeps the reports and stops
  the apply.
- `sdg-update.md`, At session start, says what the agent does with each line.

**Threat model** (STRIDE, approved with the feature on 2026-12-13). Assets:
the governance of every project that installs the kit, the developer's
machine, where `npx` runs the package's code, and the commit gate.

| STRIDE | Threat                                                                                                                                                    | Mitigation                                                                                                                                                                                                                                       | Residual risk                                                                                                                                                                                                                                                                                                                                                                       |
| :----- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S      | A fake registry or a man in the middle serves a malicious version                                                                                         | Fixed host, HTTPS only, no redirect; no host taken from an environment variable or a file                                                                                                                                                        | A compromise of registry.npmjs.org itself                                                                                                                                                                                                                                                                                                                                           |
| T      | A compromised release (a hijacked maintainer account, an npm worm)                                                                                        | The cooldown, checked again by `update --auto` against the registry; deprecated releases skipped; a major never applies alone; only between cycles; the manifest diff goes through the commit gate; rollback when the audit gets worse           | A malicious release undetected through the cooldown runs code under `npx`. The cooldown is the one control before execution, and releases carry no provenance: publishing is manual and local                                                                                                                                                                                       |
| T      | Someone writes the cache to force an `apply`                                                                                                              | Every cached version passes the plain `x.y.z` rule; `update --auto` checks every condition against the registry again                                                                                                                            | At most a false report, or the apply of a release that would already be eligible                                                                                                                                                                                                                                                                                                    |
| T      | A pull request flips `autoUpdate: false` to `true`                                                                                                        | `true` equals the CLI's default, so the file only narrows (Persistence Policy), and the change shows in the versioned manifest's diff                                                                                                            | None beyond pull request review                                                                                                                                                                                                                                                                                                                                                     |
| R      | Who updated the kit, and when                                                                                                                             | The version in the versioned manifest; the `chore:` commit the developer approved; `update --auto` prints its plan                                                                                                                               | None                                                                                                                                                                                                                                                                                                                                                                                |
| I      | The check leaks project data                                                                                                                              | The request carries the package name and a fixed User-Agent only: no path, e-mail or hash. `SDG_AUTO_UPDATE=off` removes the request                                                                                                             | npm sees the IP once a day, as with any `npx`                                                                                                                                                                                                                                                                                                                                       |
| D      | A slow or absent registry holds the session                                                                                                               | Three-second timeout, five-MiB cap, `skipped`, exit 0                                                                                                                                                                                            | None                                                                                                                                                                                                                                                                                                                                                                                |
| D      | An update breaks the project                                                                                                                              | Snapshot, audit before and after, byte-for-byte rollback                                                                                                                                                                                         | A break the audit cannot see: the commit gate is the last barrier                                                                                                                                                                                                                                                                                                                   |
| E      | Command injection through a registry string                                                                                                               | A version is checked before it becomes a command; the agent runs the printed command as is                                                                                                                                                       | None                                                                                                                                                                                                                                                                                                                                                                                |
| E      | Prompt injection through the CHANGELOG or a deprecation message                                                                                           | A deprecation message is never printed; `sdg-update.md` treats the output and the plan as data; the decision comes from the verdict, not the text                                                                                                | The agent still reads the CHANGELOG of a release past its cooldown                                                                                                                                                                                                                                                                                                                  |
| E      | A pull request edits `scripts/check-update.mjs` in the committed kit, the script Session Start runs and whose `Apply:` line the agent executes as printed | The audit compares every kit file with the pinned release, and `kit-audit.yml` reads the pin from the pull request's base branch and requires the check. A `CODEOWNERS` entry for `.ai/kit/` and the manifest puts the diff in front of an owner | A pull request that moves the pin forward to a real release from v12 on, with that release's kit, passes, as an update must; the owner's review of the manifest diff is what stops an unwanted one. A pull request that edits `.github/workflows/kit-audit.yml` runs its own copy, so the workflow needs the same `CODEOWNERS` entry. A repository that has not copied the workflow |
| E      | An auto-update inside an ai-driven run or a CI job                                                                                                        | Blocked by `[IN_PROGRESS]` and by `CI`, in the check and again in `update --auto`                                                                                                                                                                | A CI runner that does not set `CI`                                                                                                                                                                                                                                                                                                                                                  |

### `scripts/bump.mjs`

The release bump of the `manual` mode, in one file: picks the next version,
writes it to `package.json` (and to each lockfile present,
`npm-shrinkwrap.json` and `package-lock.json`), and
promotes `## [Unreleased]` in `CHANGELOG.md` to that version, dated today.

```
node .ai/kit/tooling/scripts/bump.mjs <feat|fix|refactor|docs|land|audit|major|patch|minor|auto>
```

- A cycle type maps to a level by the table in `versioning.md`: `feat` to
  MINOR, `fix`, `refactor`, `docs`, `land` and `audit` to PATCH, `major` to MAJOR. `patch`
  and `minor` pass through.
- `auto` reads the commits since the last tag and applies the table
  `release-please` runs in CI, so a project that starts on a local bump and
  later wires the action keeps producing the same numbers.
- It refuses an `[Unreleased]` block with no narrative, since an empty block
  promoted on schedule mints a version header with no notes behind it. Section
  headings with nothing under them do not count as narrative.
- It refuses a version the changelog already carries, since stacking two
  headings on one version puts the notes under the wrong number.
- Every refusal is decided before the first write, names its reason on stderr
  and exits non-zero, so a refused bump leaves every file as it was.
- Without a `CHANGELOG.md` it bumps the version alone.
- Git is only read, never written. Staging, committing and tagging stay where
  the approval is, which is with the person running it.

On a Node project `init` installs this same file as `scripts/bump.mjs` and adds
`"bump": "node scripts/bump.mjs"` to `package.json`, unless `--no-bump` is
passed or the project already has a `bump`, `release` or `version` script.

### `husky/pre-commit`

Runs `check-secrets.mjs` and `check-dependencies.mjs` first (above), then the
SDG gate against staged changes, blocking commit on BLOCK violations. The gate chains the stages
below, each feeding the next:

```
git diff --staged  →  spec-driven-guide gate --prompt  →  <llm-cli>  →  spec-driven-guide gate --check
```

**The review is opt-in.** `SDG_GATE_LLM` ships empty, and an empty value makes
the hook exit 0 without reviewing anything, so the file stays as inert as the
rest of this directory until someone wires it. Two ways to turn it on:

- uncomment one of the example lines at the top of the hook, where `claude`,
  `codex` and `ollama` sit as examples
- export `SDG_GATE_LLM` in the environment, which enables the review in CI
  without editing a copied file

An uncommented line in the file wins over the environment. Any CLI works: the
gate only requires that the review JSON reaches stdout. An agent CLI that wraps
its output in an envelope (`{"type":"result","result":"…"}`) is unwrapped
automatically.

**Written for `sh -e`.** Husky runs every hook through `sh -e`, where a command
substitution that exits non-zero aborts the script on the spot. Both external
calls carry `|| VAR=$?` for that reason: without it, the fallback written three
lines below each call is unreachable, and a missing CLI ends the commit with
exit 127 and no message. Running a hook by hand with plain `sh` hides this,
because an interactive shell rarely carries errexit.

Failure modes are deliberately split. An unavailable LLM is infrastructure, not
a verdict: the hook warns and lets the commit through. A verdict the gate cannot
read is reported loudly and still exits 0 by default; add `--strict` to the
`--check` stage to turn that into a hard failure, recommended in CI, where a
silent pass is worse than a false alarm.

### `husky/commit-msg`

Validates conventional-commit prefix:
`feat|fix|docs|audit|land|chore|refactor|test|perf`. Where the kit holds
`scripts/check-citations.mjs`, it refuses a message that cites a `file:line`
that does not exist; where it holds `scripts/check-scope.mjs`, it then runs it
with `--message`, which stamps an ai-driven run's commits with the impact map
they were checked against.

Sources no shim. The `. "$(dirname -- "$0")/_/husky.sh"` line that husky 8 hooks
carried prints a deprecation banner on husky 9.1 and exits 2 on v10, which no
longer ships the file, so under `sh -e` it would block every commit.

An unreadable message file is reported by name and blocks the commit. Blocking
is the right answer there; saying so is the part `sh -e` would otherwise take
away, since a failing `head` ends the hook before any `echo` runs.

### `husky/husky-hooks.test.mjs`

Stays in the spec-driven-guide repository, not in the kit. Characterization test for both hooks. It runs the real files through `sh -e`,
the way husky invokes them, inside a throwaway git repository with one staged
file, and asserts the exit code.

A `PATH` shim stands in for `npx` and for the review command, so the suite needs
no network, no API key, and no LLM CLI installed. What it locks down is errexit
resilience: review disabled exits 0 in silence, a failing prompt stage or an
absent review command exits 0 with a warning, and a BLOCK verdict still exits 1.

### `github-actions/release-please.yml`

Derives the version from the commits, so nobody writes it by hand. On every push
to `main` (edit `branches` for another default branch) it reads the commits since the last tag, computes the next
version, and opens or updates a **release PR** carrying the version bump and the
generated `CHANGELOG.md`. Merging that PR tags the release.

The merge is the human gate, which is why this is the action SDG ships. The
alternative, `semantic-release`, publishes on every push and automates away the
approval that `versioning.md`, `VersionControl`, treats as non-negotiable.

`release-please-config.json` maps the SDG commit types onto changelog sections,
`audit` and `land` included, which no stock configuration knows about. Without
that mapping those cycles ship invisibly.

Publishing to a registry ships commented out, since a registry push is the one
step that cannot be taken back.

Each action is pinned by commit, with its tag in a comment, and write access
is granted to the release job alone: a tag can be moved to other code, a commit
cannot, and a step added later starts with a read-only token. Dependabot and
Renovate read the comment to propose the next pin. OpenSSF Scorecard checks both.

### `biome/biome.json`

Opt-in Biome config: fast baseline formatter plus the ES style rules listed under
"Activate Biome".

Biome does not cover visual density. Blank-line rhythm, named const before call,
explaining returns and assertion spacing have no equivalent rule in Biome, and
its formatter preserves an existing blank line but never requires one. Those
stay with the ESLint rules in `eslint-rules/`. Run Biome alongside ESLint, not
instead of it.

### `hooks/writing-lint.mjs`

Advisory PostToolUse hook. Scans Markdown writes (Write / Edit / MultiEdit)
against the lexicons that ship beside the writing soul.

The rules live in `skills/writing-soul.md`, in English. The instances live in
`skills/lexicon/<language>.md`, one file per language, and the hook loads every
lexicon it finds. Adding a term is a text edit, never a code change, and a
document written in any language with a lexicon gets the same gate. The hook
resolves the lexicon from the project root, trying `.ai/kit/skills/lexicon/` and
then `src/assets/skills/lexicon/`.

Scope: `src/assets/skills/*.md`, `src/content/**.md` and `.mdx`, `docs/**.md`,
`README*.md`, `CHANGELOG.md`. Working-state files (`tasks.md`, `context.md`,
`impact-map.md`, `stack.md`, `troubleshoot.md`, `learned.md`) are excluded, and
so are `writing-soul.md`, `checklist-soul.md`, `CHANGELOG-archive.md` and the
lexicon tree, which quote banned instances by design.

Always exits 0; reports go to stderr. When no lexicon resolves, the hook says so
and names every path it tried, because a run that loaded no list proves nothing.

What the lexicon catches is measured, in the spec-driven-guide repository: `hooks/fixtures/padded-text.en.md` and
`padded-text.pt-BR.md` hold at least thirty padded sentences each, and a test in
`writing-lint.test.mjs` asserts that each one is flagged by its language's
entries, or that the fixture excludes it as `exclude: <sentence> | <reason>`
when an entry would fire on accurate prose. A sentence the lexicon misses
becomes an entry, or an exclusion with its reason.

### `hooks/git-guard.mjs`

Blocking PreToolUse hook for shell commands. It reads the `command` of any tool
that carries one, `Bash`, `PowerShell` or another shell tool, and refuses two
sets of commands.

| Refused                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | When                    |
| :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------- |
| `git push`, `git merge` (but an ai-driven run's closing `git merge --ff-only ai-driven/<slug>`), `npm`/`pnpm`/`yarn` `publish` and `unpublish`, `gh pr merge`, `gh release create\|edit\|delete\|upload`                                                                                                                                                                                                                                                                     | always                  |
| `git reset --hard`, `git clean -f`: no undo                                                                                                                                                                                                                                                                                                                                                                                                                                  | always                  |
| `git commit --no-verify` or `-n`, `git -c core.hooksPath=...`, `HUSKY=0` or `GIT_CONFIG_*` set in the environment: they skip the commit hooks                                                                                                                                                                                                                                                                                                                                | always                  |
| `git checkout` or `git restore` of the whole tree (`.`, `:/`, `*`), `git checkout -f`, `git switch --discard-changes`, `git stash drop` and `clear`: no undo                                                                                                                                                                                                                                                                                                                 | always                  |
| `gh api` with a method other than `GET`, or a field or input that makes it write; an `npm run` script whose body, or its `pre` or `post` script, read from `package.json`, runs a refused command                                                                                                                                                                                                                                                                            | always                  |
| A recursive delete (`rm -r`, `Remove-Item -Recurse`, `rd /s`) whose target is outside the project's git top-level, the project itself, its `.git`, the root, the home folder, or a path the guard cannot resolve (a variable, a substitution, a folder an earlier `cd` left unknown); every recursive delete when the project's root (or, outside git, the folder the agent stands in) is the home folder or a file system root, which leaves no boundary to measure against | always                  |
| A download (`curl`, `wget`, `Invoke-WebRequest`, `iwr`, `irm`) piped into an interpreter (`sh`, `bash`, `iex`, `python`, `node`), also through `sudo`, or handed to one as an argument (`sh -c "$(curl ...)"`, `bash <(curl ...)`, `iex (iwr ...)`): it runs code nobody read                                                                                                                                                                                                | always                  |
| `git rebase`, `git commit --amend`, a `git reset` that moves the branch (to a revision `git rev-parse` resolves, or `~N`, `^`, a hash), `git branch -D`, `git filter-branch` and `filter-repo`: history rewrites; `git pull`, which a run never needs                                                                                                                                                                                                                        | during an ai-driven run |

Push, publish and release belong to the developer in every mode, and so does
a merge outside an ai-driven run; a run ends with its own fast-forward
(`ai-driven.md`, Obstacle or impediment), and the hook refuses any other merge.
Work with no undo needs the developer's word in every mode. A history rewrite
can still be restored from the reflog, so a guided session may do it at the
developer's request; during an ai-driven run it is an impediment, and the hook
reads the run from `session.md` through `scripts/session-mode.mjs`. The
neighbours stay allowed: `git merge-base`, `git merge --abort`,
`git rebase --abort`, `git branch -d`, `git clean -n`, `gh release view`,
`npm run publish-docs`, `git checkout -- <file>`, `git restore <file>`,
`git stash list`, `gh api` reads, and outside a run `git pull`. A recursive
delete inside the project passes (`rm -rf node_modules`, `rm -rf ./dist`,
`rm -rf *` at its root, but not PowerShell's `Remove-Item *` or a `-Force`
delete of `*`, whose star matches `.git`), measured against the git
top-level, not the folder the agent stands in, at the real path a link
points to, and so does a download saved to a file (`curl -o`,
`Invoke-WebRequest -OutFile`). Any other command a machine wants kept from
the agent (`sudo`, `mkfs`, `dd`, `chmod -R`) belongs in the harness's `deny`
permissions, which differ per machine. A `-n` or
`--no-verify` inside a quoted `-m` message is text, not a flag.

It finds them inside a chain (`npm test && git push`, `cd ..; git push`),
behind environment variables, after git's global options (`git -C dir push`),
and through PowerShell's call operator or a path to `git.exe` or `npm.cmd`. A
form it cannot parse, such as `bash -c '...'`, `iex` or
`Start-Process`, is refused when it names a blocked command: a false refusal
costs a retry, a false pass costs a push. A search tool (`grep`, `rg`,
`Select-String`) may still mention them, unless a shell evaluates its output in
the same line. Quoted text is blanked before the check, so a message that only names
`git push` passes, but quotes are not parsed further: a quoted separator, as in
`git commit -m "a; git push"`, is refused; pass such a message with
`git commit -F <file>`.

It is the enforced half of the commit gate in `workflow.md`: the text asks the
agent to stop before the work leaves its hands, and this hook refuses when the
agent does not. A refusal exits 2 with the reason on stderr, which Claude Code
hands back to the agent. Every other command exits 0, and so does a payload the
hook cannot parse, with a warning on stderr: a guard that breaks the session on
a malformed payload costs more than the one command it might miss.

### `line-endings/sdg.gitattributes` and `line-endings/sdg.editorconfig`

One line-ending policy for git and for the editor: every text file is LF,
except `.bat` and `.cmd`, which `cmd.exe` reads as CRLF, and binaries, which
are never touched. A test keeps the two samples on the same policy.

### `agents/reviewer.<harness>.*`

The fresh-context reviewer of `skills/review.md`, defined once per harness so
its limits travel with every review: read-only access, a turn cap where the
harness has one, and a model one tier below the author's where it can name one.
Six adapters carry the same instructions, and a test keeps them identical and
read-only: Claude Code, Cursor, GitHub Copilot, Gemini CLI, OpenCode and Codex.

The files are named `reviewer.<harness>`, never after the harness, because a
case-insensitive filesystem reads `claude.md` as `CLAUDE.md` and loads it as
instructions for whoever works in that directory.

## Activation recipes

### Activate ESLint rules

Requires ESLint v9+ with flat config (`eslint.config.mjs`).

1. Install ESLint and Prettier (if not already present):

```
npm install --save-dev eslint @eslint/js prettier eslint-plugin-prettier eslint-config-prettier
```

2. Import `sdgEslintConfig` and `sdgTestConfig` (the test-file rules) from the snippet and add them **after** `prettierRecommended` in your flat config:

```js
import js from "@eslint/js";
import prettierRecommended from "eslint-plugin-prettier/recommended";
import {
  sdgEslintConfig,
  sdgTestConfig,
} from ".ai/kit/tooling/eslint-config/snippet.mjs";

export default [
  js.configs.recommended,
  prettierRecommended,
  sdgEslintConfig,
  sdgTestConfig,
];
```

3. Copy `.ai/kit/tooling/eslint-config/.prettierrc` to your project root (or merge with your existing config).

4. Wire auto-fix on save in VSCode (`.vscode/settings.json`):

```json
{
  "editor.formatOnSave": true,
  "editor.codeActionsOnSave": {
    "source.fixAll.eslint": true
  }
}
```

**Rules included:**

| Rule                                    | Coverage                                                                   |
| :-------------------------------------- | :------------------------------------------------------------------------- |
| `curly: all`                            | Every `if`/`else`/`for`/`while` body must use `{ }`                        |
| `local/semantic-spacing`                | Blank line required after multiline statement in non-trivial functions     |
| `local/no-boolean-comparison`           | `value === true/false` → `value` / `!value`                                |
| `local/no-inline-assert`                | Named `actual*` / `expected*` identifiers on both sides of every assertion |
| `local/blank-before-assertion`          | Blank line before the first assertion in a block (test files only)         |
| `local/duplicate-consecutive-statement` | Two adjacent statements with identical source text                         |
| `no-nested-ternary`                     | A ternary inside a ternary                                                 |
| `multiline-ternary`                     | A ternary that spans lines puts each branch on its own line                |
| `operator-linebreak`                    | Operators end the line, except `?` and `:`, which start it                 |
| `padding-line-between-statements`       | Blank line required before/after function declarations                     |
| `prettier`                              | Formatting, through `eslint-plugin-prettier` and the `.prettierrc`         |

Or ask your agent: "wire the SDG ESLint rules into my eslint.config.mjs."

### Activate husky hooks

```
npm install --save-dev husky
npx husky init
cp .ai/kit/tooling/husky/pre-commit .husky/pre-commit
cp .ai/kit/tooling/husky/commit-msg .husky/commit-msg
chmod +x .husky/pre-commit .husky/commit-msg
```

Copy the two hooks. Their test, `husky-hooks.test.mjs`, stays in the
spec-driven-guide repository, whose `npm test` runs it against these files.

Both hooks run unchanged on husky 9 and on v10. `pre-commit` reviews nothing
until `SDG_GATE_LLM` carries a command, so a fresh install validates commit
messages and otherwise stays out of the way.

### Activate derived versioning (GitHub Actions)

Turns `release` in `context.md` from `manual` into `derived`. After this the
agent stops writing version numbers and stops writing `CHANGELOG.md`, because
the action generates both from the commits.

1. Copy the files below, giving the two JSON files the leading dot they carry at
   the project root:

```
mkdir -p .github/workflows
cp .ai/kit/tooling/github-actions/release-please.yml .github/workflows/release.yml
cp .ai/kit/tooling/github-actions/release-please-config.json .release-please-config.json
cp .ai/kit/tooling/github-actions/release-please-manifest.json .release-please-manifest.json
```

2. Set the manifest to the version already published, so the first run computes
   the next one instead of starting over:

```json
{ ".": "1.4.2" }
```

3. Let the action open pull requests: **Settings → Actions → General → Workflow
   permissions**, then tick _Allow GitHub Actions to create and approve pull
   requests_. Without it the first run fails with a permission error that reads
   like a bad token and is not one.

4. Declare the mode in `.ai/backlog/context.md`:

```
release: derived
```

**The everyday loop**, which is the part worth reading before wiring anything:

| You do                      | It does                                                                                |
| :-------------------------- | :------------------------------------------------------------------------------------- |
| Commit `feat: ...` and push | Opens or updates the release PR. Nothing is tagged yet                                 |
| Commit three more times     | Updates that same PR, recomputing the version on each push                             |
| Merge the release PR        | Tags `vX.Y.Z`, writes `CHANGELOG.md` and `package.json` on `main`, creates the release |
| `git pull`                  | Your working copy catches up with the version the action wrote                         |

The pull happens once per release, at the merge, never once per commit. Between
releases the local `package.json` holds the previous version, which is the
accurate state: the new version does not exist until the release does.

Or ask your agent: "wire derived versioning."

### Wire scripts as npm commands

Edit `package.json`:

```json
{
  "scripts": {
    "prune:backlog": "node .ai/kit/tooling/scripts/prune-backlog.mjs",
    "release:auto": "node .ai/kit/tooling/scripts/bump.mjs auto"
  }
}
```

`release:auto` is the `manual` release mode with the guesswork removed: the type
comes from the commits instead of from whoever is running the command, and the
working tree is left ready for a commit that nobody has approved yet. The plain
`bump` script is the one `init` already adds.

Or ask your agent: "wire the tooling scripts into package.json."

### Activate SQLFluff

Requires SQLFluff 2.x.

1. Install SQLFluff:

```
pip install sqlfluff
```

2. Copy the standard config to your project root:

```
cp .ai/kit/tooling/sqlfluff/.sqlfluff .sqlfluff
```

3. Wire format-on-save in VSCode (`.vscode/settings.json`):

```json
{
  "editor.formatOnSave": true,
  "[sql]": {
    "editor.defaultFormatter": "dorzey.vscode-sqlfluff"
  }
}
```

4. For PostgreSQL projects, change in `.sqlfluff`:

```ini
dialect = postgres
[sqlfluff:rules:capitalisation.identifiers]
capitalisation_policy = lower
```

**Rules included:**

| Rule                         | Coverage                                    |
| :--------------------------- | :------------------------------------------ |
| `capitalisation.keywords`    | Keywords uppercase                          |
| `capitalisation.identifiers` | Identifiers PascalCase (SQL Server default) |
| `layout.comma`               | Trailing commas                             |
| `layout.operators`           | Trailing `AND` / `OR` (after operator)      |
| `references.qualification`   | Requires `Table.Column` qualification       |

Or ask your agent: "wire SQLFluff into my project."

### Activate Biome

A fast formatter and baseline linter that runs beside ESLint. It covers
formatting and common ES style; the visual-density rules stay in ESLint.

Two things the config already handles, both of which abort Biome otherwise:
it excludes `.ai/`, because Biome 2.x reads the template copy still sitting in
`.ai/kit/tooling/biome/` as a second root config; and it sets `vcs.useIgnoreFile`,
which needs a git repository with a `.gitignore` present.

1. Install Biome:

```
npm install --save-dev --save-exact @biomejs/biome
```

2. Copy the config to your project root:

```
cp .ai/kit/tooling/biome/biome.json biome.json
```

3. Add an opt-in script to `package.json` (does NOT replace `lint`):

```json
{
  "scripts": {
    "lint:biome": "biome check .",
    "lint:biome:fix": "biome check --write ."
  }
}
```

4. Optional VSCode format-on-save (`.vscode/settings.json`):

```json
{
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "biomejs.biome",
  "[javascript]": { "editor.defaultFormatter": "biomejs.biome" },
  "[json]": { "editor.defaultFormatter": "biomejs.biome" }
}
```

**Rules included:**

| Biome rule               | Coverage                                       |
| :----------------------- | :--------------------------------------------- |
| `formatter.lineWidth`    | 100 columns                                    |
| `useConst`               | No `let` for never-reassigned bindings         |
| `useTemplate`            | Template literals over string concatenation    |
| `useSingleVarDeclarator` | One declaration per `const` / `let` statement  |
| `noVar`                  | Forbid `var`                                   |
| `noUselessElse`          | Remove `else` after a guarded `return`         |
| `useArrowFunction`       | Prefer arrow functions for anonymous callbacks |
| `useConsistentArrayType` | `T[]` over `Array<T>` (TS)                     |

**Not covered: keep ESLint for these.** Checked against the Biome version the config's
`$schema` pins, with `preset: "all"`, the full catalog: none of the rules in the table above produce a diagnostic.

| SDG rule                                | Gap in Biome                                                                                |
| :-------------------------------------- | :------------------------------------------------------------------------------------------ |
| `local/semantic-spacing`                | No blank-line rhythm rule; the formatter keeps an existing blank line but never demands one |
| `local/blank-before-assertion`          | Same gap, applied to test bodies                                                            |
| `local/no-inline-assert`                | No rule for naming both sides of an assertion                                               |
| `local/no-boolean-comparison`           | `value === true` goes unreported                                                            |
| `local/duplicate-consecutive-statement` | A statement repeated verbatim on the next line goes unreported                              |

Or ask your agent: "wire Biome into my project."

### Activate line endings

Without a declaration in the repository, each machine's git config decides the
line endings, and a Windows checkout with `core.autocrlf` turns every text file
into CRLF. Hooks, linters, manifest hashes and byte budgets then disagree with
the files they read, and agents spend turns normalizing what the repository
should have settled.

1. Copy the samples to the project root, merging with any file already there:

```bash
cp .ai/kit/tooling/line-endings/sdg.gitattributes .gitattributes
cp .ai/kit/tooling/line-endings/sdg.editorconfig .editorconfig
```

2. Renormalize once, so the files already in git follow the new rule, and
   commit that change alone:

```bash
git add --renormalize .
git commit -m "chore: one line ending, declared in the repository"
```

3. Record `eol: lf` in `.ai/backlog/context.md`, which is where the agent reads
   it at session start.

Projects that must stay on CRLF (some Windows-only .NET solutions) write
`eol=crlf` instead and record `eol: crlf`; the point is that the repository
declares it, not which ending it picks.

### Audit the committed kit in CI

`.ai/kit/` is committed, so a pull request can change it. The `audit` compares
the kit and the manifest with the release the manifest pins, but only when the
CLI that runs it is that release; another version compares the kit with the
manifest alone and reports the release comparison as skipped. CI therefore
runs the pinned version, chosen so the pull request under audit cannot choose
its own auditor: `github-actions/kit-audit.yml` reads the pin from the base
branch, refuses a pin that is not a plain `x.y.z`, and installs that release
outside the checkout, where a package the pull request commits under
`node_modules/`, or its `.npmrc`, cannot stand in for it (`npx` run inside the
checkout would let them). It then runs
`audit --skip-hygiene --require kit,router`: `--require` turns a skipped Kit
Sync or Router Sync into a failure, and `--skip-hygiene` leaves out the
project's own `lint` and `test`, which its CI already runs. Copy it:

```
mkdir -p .github/workflows
cp .ai/kit/tooling/github-actions/kit-audit.yml .github/workflows/kit-audit.yml
```

A pull request that edits a kit file and its hash in the manifest together
fails here, naming the file. A kit with no manifest, or one the audit cannot
parse, fails too. A pull request that moves the pin forward, as an
update does, to a release from v12 on, is audited with that release, so every
kit file must match it, and the workflow announces the move. One that moves the
pin back, or to a release before v12, whose audit compares the kit with its own
manifest only, fails. The pin change shows in the manifest's diff, which the
`CODEOWNERS` recipe of the git-guard section puts in front of an owner.

### Merge `learned.md` by union (teams)

Two branches that each close a cycle with a lesson both add a line at the end
of `## Success Patterns` in `.ai/backlog/learned.md`, and git stops the merge on
that line every time. Git's `union` merge driver keeps both sides instead,
without conflict markers. Add one line to `.gitattributes` at the project root:

```
.ai/backlog/learned.md merge=union
```

- It is safe here only because each lesson is one line: union keeps every line
  of both sides, in order, so two one-line entries come out as two entries.
- Never on `troubleshoot.md`: its records span several nested lines, and union
  interleaves the lines of two records into one that belongs to neither.
- A line one branch deleted and the other kept comes back without a word. Read
  `learned.md` after the merge when either branch pruned it.
- The attribute is read by the git that runs the merge. A hosting service's
  merge button may not run it, and then the conflict shows up there as before.

Or ask your agent: "merge learned.md by union."

### Activate git-guard hook

The commit gate in `workflow.md` and the limits of an ai-driven run in
`ai-driven.md` are advisory until a check outside the model holds them. These
pieces make them enforced on Claude Code; take any of them.

1. Register the hook and the `ask` permission in `.claude/settings.json`
   (shared with the team) or `~/.claude/settings.json` (yours alone):

```json
{
  "permissions": {
    "ask": ["Bash(git commit:*)", "PowerShell(git commit:*)"]
  },
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|PowerShell",
        "hooks": [
          {
            "type": "command",
            "command": "node .ai/kit/tooling/hooks/git-guard.mjs"
          }
        ]
      }
    ]
  }
}
```

- The `PreToolUse` hook refuses the commands in the table under
  `hooks/git-guard.mjs` above, the history rewrites only during an ai-driven
  run. A harness or MCP server with another shell tool adds its name to the
  matcher; the hook reads the `command` of whatever tool it is given.
- The `ask` permission makes the harness ask you before every `git commit`,
  whatever the agent decided.

The `ask` permission also prompts on each local commit of an ai-driven run,
which the run's approved package already signs off, so the run stops once per
epic until you answer. Either answer each prompt, or keep the `ask` rule in
`.claude/settings.local.json` (yours, unversioned) instead of the shared file
and take it out for the length of the run. The hook stays in place either way:
no package covers a push, a hard reset, or a merge other than the run's
closing fast-forward.

2. Optional: a `Stop` hook that runs the test suite each time the agent ends a
   turn, so a turn that broke the build says so before you read it. It costs
   one suite run per turn; skip it where the suite is slow.

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [{ "type": "command", "command": "npm test --silent" }]
      }
    ]
  }
}
```

3. Optional, for ai-driven runs: `check-scope` in the git `pre-commit` hook,
   so a run's commit stages only what its impact map names. With husky, add
   the line to `.husky/pre-commit`:

```
node .ai/kit/tooling/scripts/check-scope.mjs || exit 1
```

Outside a run it warns on a guided cycle's path outside its map, or says it
skipped. `git-guard` refuses
`--no-verify` and `HUSKY=0`, so the agent cannot commit around it. The
shipped `husky/commit-msg` adds the `Scope-Map` trailer to each run commit.

4. Test without running a blocked command: pipe a payload into the hook. It
   exits 2 with `git-guard: blocked.` and the reason.

```
echo '{"tool_input":{"command":"git push"}}' | node .ai/kit/tooling/hooks/git-guard.mjs
```

5. Optional, on GitHub: a `.github/CODEOWNERS` that names an owner for the
   hooks, CI, the tooling, the tests, the kit and its manifest, so a pull
   request that changes a gate, or the text an agent obeys, waits for that
   owner's review. It binds only once branch protection, or a ruleset, turns
   on "Require review from Code Owners", a repository setting the developer
   turns on; without it the file is a list of names. A starting point, with
   your own owner and paths:

```
.ai/kit/                @your-team/governance
.ai/.sdg-manifest.json  @your-team/governance
AGENTS.md               @your-team/governance
.husky/                 @your-team/governance
.github/workflows/      @your-team/governance
```

`init` never writes these files. Harness configuration is the developer's, and
the hook runs from where the install already put it.

### Activate writing-lint hook

Advisory hook that scans Markdown writes against the lexicons in
`.ai/kit/skills/lexicon/`. Reports to stderr; never blocks the tool call.

It reads the harness hook payload from stdin, so it is registered rather than
copied. Nothing is written into a vendor directory: the script runs from where
the install already put it.

1. Register it as a `PostToolUse` hook in your **user-level** harness settings,
   `~/.claude/settings.json` for Claude Code, so no configuration file lands in
   the repository:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Write|Edit|MultiEdit",
        "hooks": [
          {
            "type": "command",
            "command": "node .ai/kit/tooling/hooks/writing-lint.mjs"
          }
        ]
      }
    ]
  }
}
```

2. A project-level `.claude/settings.json` works the same way and is your call.
   SDG takes no position on that directory: the managed `.gitignore` block
   leaves it alone, so a team that shares its settings commits them like any
   other file.

3. Test by editing a scoped file (e.g. `docs/test.md`) with a banned term.
   Stderr should show `<file>:<line> <class> (<language>): "<term>"`, plus
   `→ "<replacement>"` when the lexicon records one.

**Scope** (positive match): `src/assets/skills/*.md`, `src/content/**.md` and
`.mdx`, `docs/**.md`, `README*.md`, `CHANGELOG.md`.
**Excluded** (working state): `tasks.md`, `context.md`, `impact-map.md`,
`stack.md`, `troubleshoot.md`, `learned.md`, plus `writing-soul.md`,
`checklist-soul.md`, `CHANGELOG-archive.md` and the lexicon tree, which quote
banned instances by design.

**Adding a language**: drop `lexicon/<language>.md` next to the existing ones,
using the same `## Class` headings the soul declares. No code change.

Or ask your agent: "wire the writing-lint hook."

### Activate reviewer agent

Copy the adapter of the harness you use to the path it reads, renamed. Copy
it rather than linking it: a harness may not follow links, and the copy is
yours to tune.

| Harness        | Copy                        | To                                 |
| :------------- | :-------------------------- | :--------------------------------- |
| Claude Code    | `reviewer.claude-code.md`   | `.claude/agents/reviewer.md`       |
| Cursor         | `reviewer.cursor.md`        | `.cursor/agents/reviewer.md`       |
| GitHub Copilot | `reviewer.copilot.agent.md` | `.github/agents/reviewer.agent.md` |
| Gemini CLI     | `reviewer.gemini-cli.md`    | `.gemini/agents/reviewer.md`       |
| OpenCode       | `reviewer.opencode.md`      | `.opencode/agents/reviewer.md`     |
| Codex          | `reviewer.codex.toml`       | `.codex/agents/reviewer.toml`      |

1. Set the model. Only the Claude Code adapter names one, `sonnet`, because
   only Claude Code has a stable alias for it. The others ship on the parent's
   model, with a comment where the model goes: an ID the harness does not
   recognize falls back to the parent in silence, and the review then costs
   what it cost before.
2. Read-only is enforced by the harness everywhere except Codex. A Codex custom
   agent cannot narrow the parent's sandbox, so there the instructions ask for
   it and the sandbox you run Codex in is what holds it. The OpenCode
   adapter uses the V2 `permissions` list; OpenCode V1 reads a `permission` map
   instead (`edit: deny`, `bash: deny`).
3. Harnesses without agent files take one line of configuration instead.
   Hermes Agent sets the model of every subagent it delegates to, the reviewer
   included, in `~/.hermes/config.yaml`:

```yaml
delegation:
  model: "<a model one tier below the author's>"
```

4. The Claude Code adapter starts without the `CLAUDE.md` files
   (`omitClaudeMd`), and the instructions of every adapter tell the reviewer to
   skip the Session Start of `AGENTS.md` and `.ai/backlog/`: what the author
   wrote down about the change is the reading the review exists to check.
5. A harness with no subagents at all runs the review in a new session, with
   the same payload: the SPEC, `tmp/review.diff` and the new files.
6. Test by asking for the Review Gate on an [M] change: the agent writes
   `tmp/review.diff`, hands it to `reviewer`, and the report comes back as
   findings on two axes.

`init` never writes these paths, for the same reason it never writes the hook
configuration: harness directories are the developer's. When an upgrade changes
the template, compare your copy with it and carry over what you did not tune.

Or ask your agent: "activate the reviewer agent."
