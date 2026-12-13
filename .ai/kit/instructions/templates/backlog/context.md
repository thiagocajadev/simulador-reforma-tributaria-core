# {{PROJECT_NAME}}: [what this project does in one sentence]

stack: {{STACK}}
pattern: [architecture pattern]
entry: [main entry point file]

## Commands

> Phase TEST runs these by name. Without them the agent rediscovers the build on every cycle.

test: [command that runs the full suite]
lint: [command that lints and auto-fixes]
build: [command that produces the artifact, or `none`]
gate: [the full CI gate, if the project has one, or `none`]
release: [`derived` if CI computes the version from the commits, `manual` if a maintainer runs the bump locally. See `versioning.md`, `VersionControl`.]
bump: [on `manual`, the command that bumps the version, such as `npm run bump <type>`; otherwise `none`]
eol: [`lf` or `crlf` as `.gitattributes` / `.editorconfig` declare it, or `undeclared`. Write in that ending and never add code that converts between endings.]

## Decisions

- [decision]: [rationale]

## Tooling (optional)

Pre-made scripts live in `.ai/kit/tooling/`. Not wired by default.
Ask the agent: "set up husky hooks", "wire the bump script".
See `.ai/kit/tooling/README.md` for inventory.

## Partner

{{PARTNER}}
