# Vertical Slice Architecture

> Inherits all of `code-style.md`, Security first and the YAGNI ladder (with its never-cut list) included.

## Backend Pipeline

```
Endpoint/Handler → UseCase → Validator → Domain → Repository → Presenter → Response DTO
```

- **Endpoint/Handler**: HTTP entry. Calls UseCase. No business logic.
- **UseCase**: Orchestrates flow: Validator → Domain → Repository.
- **Validator**: Input structure validation. Runs BEFORE Domain.
- **Domain**: Business rules. No infrastructure dependencies.
- **Repository**: Persistence only. No business logic.
- **Presenter**: Maps entity → Response DTO. Filters sensitive data.
- **Response DTO**: External contract. No logic.

## Frontend Pipeline

```
UI → ApiClient → Mapper
```

- **ApiClient**: HTTP calls, headers, base URL. No business logic.
- **Mapper**: Maps API response → UI model (DTO). Isolates UI from API changes.
- **UI**: Receives mapped data only. Never accesses ApiClient directly.

## Directory Structure

Organize by feature (domain), not by technical layer:

```
/features/{feature-name}/
  {feature}.handler.ts       ← HTTP entry
  {feature}.usecase.ts       ← orchestrator
  {feature}.validator.ts     ← input validation
  {feature}.domain.ts        ← business rules
  {feature}.repository.ts    ← persistence
  {feature}.presenter.ts     ← output mapping
  {feature}.dto.ts           ← contracts
```

## Domain Layer

Two valid styles, chosen by complexity:

**Style A: Rich Entity**: Class with invariants. Preferred when entity enforces own state transitions.
**Style B: Pure Functions**: Types + functions in same file. Preferred for simpler domains or functional stacks.

Both styles: zero infrastructure dependencies, fully testable without DB/HTTP mocks.

**Type ownership**:

- Domain entity (`Order`) → `order.domain.ts` (internal, all fields)
- Response DTO (`OrderResponse`) → `order.dto.ts` via Presenter (external contract)
- Input DTO (`CreateOrderRequest`) → `order.dto.ts` or `order.validator.ts`

Presenter maps entity → Response DTO. Sensitive/internal fields never reach client.

## When Slices Grow into Modules (Modular Monolith)

Code that several slices share has become a module. It is still one deployable, so give it the boundary a service would have, without the network:

- **One public interface per module**: other modules call it through that, never through its internals.
- **Own data**: a module reads and writes its own tables only. Another module's data arrives through its interface, never by a join across the boundary.
- **No cycles**: when two modules need each other, the shared part becomes a third module, or, where the project already publishes events, one reacts to an event the other publishes.

This is the step before splitting a service out, not a flavor of its own: a module with a clean boundary is the one that can leave later at the cost of a network call.

## Layer Rules

- **Isolation**: Each layer = single responsibility. No mixing.
- **Data Shielding**: Raw DB entities are not returned to the client; the Presenter filters every response, so a new column never reaches a client by accident.
- **Validate Before Domain**: Reject invalid input at Validator (Fail Fast).
- **Statelessness**: Horizontally scalable, resilient to retries.
- **Dependency Inversion**: Interfaces/abstractions for testable seams.

## DO / DO NOT

**DO**: Validate before Domain · Business rules only in Domain · Output through Presenter · Organize by feature slice.

**DO NOT**: Business logic in Handler · Access Repository from Handler/Domain · Skip Validator · Return DB entities to client.

> When a DO and a DO NOT pull in opposite directions, the DO NOT wins: it names a failure already paid for.
