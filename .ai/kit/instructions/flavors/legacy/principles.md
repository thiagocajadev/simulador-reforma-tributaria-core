# Legacy Architecture Principles

> Inherits all of `code-style.md`, Security first and the YAGNI ladder (with its never-cut list) included.

## Pipeline

```
Request → UI (Event) → Service → Repository → UI (Response)
```

- **UI (Event)**: Entry point: user interaction creates Request.
- **Service (BLL)**: Business orchestration. Receives clean Data/DTOs.
- **Repository (DAL)**: Persistence + raw SQL/PROCS only. Returns entities/DataTables.
- **UI (Response)**: Service delivers pre-mapped DTOs to Passive View.

## Passive View (Presenter Pattern)

UI file (.vb, .cs, .java) = Mute Shell. Displays only what Service provides.

- **No Business Logic in UI**: Never implement calculations in event handlers (`button_Click`).
- **Mapped DTOs**: Service returns DTO/ViewModel pre-formatted. UI only does `grid.DataSource = result.value`.
- **No Raw DataSets**: Never pass `DataSet`/`DataTable` to UI. Map inside Service/BLL.

## Service Responsibility (Anti-God-Object)

- **Narrative**: Read the code like a story. High-level intent at the top, implementation details below. Entry point first, orchestration above implementation. Each method orchestrates OR implements, never both.
- **Delegation**: Specific Service classes per feature area (Vertical Slice approach) to avoid monolithic files.

## SQL Hardening

- **100% Parameterization**: Never string concatenation for SQL. Use DB-specific parameter objects.
- **Encapsulated Repositories**: All SQL/Procs in Repository, never leaked to Service or UI.
- **Vertical Formatting**: Follow the Vertical Style of `sql-style.md`.

## Moving Off Legacy

Leave one route or feature at a time, never in one rewrite:

1. **Name the target flavor first** (`vertical-slice`, `mvc` or `hexagonal`), so each piece that moves lands in the same shape. Record it under `## Decisions` in `context.md`, and load `.ai/kit/instructions/flavors/<target>/principles.md` for the code that moves, since the router loads only this file.
2. **The old system's output is the spec.** Before anything moves, lock what it produces today with characterization or golden tests (`testing.md`, Legacy Approach and Golden Snapshots): the responses, the files, the rows it writes. A difference the tests show is a decision, never a surprise.
3. **Strangler Fig at the entry point.** Put a switch in front of the old path (a route, a feature flag, a proxy rule) that sends one route to the new code and can send it back. The old code is deleted only after the new path has served real traffic, for the period the team named before flipping the switch, with no switch back.
4. **One route per change.** Each move is its own cycle with its own tests green, so a regression points at one route.
5. **Switch the flavor when the last route has moved.** Run `node .ai/kit/tooling/scripts/set-flavor.mjs <target>`, which rewrites the manifest and the router's flavor line, and commit those two files.
