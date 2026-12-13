# Hexagonal Architecture Principles (Ports & Adapters)

> Inherits all of `code-style.md`, Security first and the YAGNI ladder (with its never-cut list) included.
> For a project laid out as Domain, Application and Infrastructure, often a started .NET or Java codebase, or one whose core must outlive its framework and its database.

## The one rule

**Dependencies point inward.** The core (domain and application) owns its ports, the interfaces it needs from the outside world, and imports nothing from the adapters that implement them. Infrastructure depends on the core, never the other way around.

Onion and Clean Architecture state the same rule with other names, so this flavor covers them:

| This flavor | Onion                                      | Clean                          |
| :---------- | :----------------------------------------- | :----------------------------- |
| Domain      | Domain Model                               | Entities                       |
| Application | Application Services                       | Use Cases                      |
| Port        | Interface in the core (no ring of its own) | Input/Output Boundary          |
| Adapter     | Infrastructure                             | Interface Adapters, Frameworks |

## Pipeline

```
Request → Driving Adapter → Input Port (Use Case) → Domain → Output Port → Driven Adapter → Response
```

- **Driving adapter**: HTTP controller, CLI command, queue consumer. Translates the outside request into a use case call, and the result back.
- **Use case**: one application operation. Orchestrates the domain and calls output ports; holds no SQL, no HTTP, no framework type.
- **Domain**: entities, value objects and the rules between them (`domain.md`). No I/O.
- **Output port**: an interface the core declares for what it needs (`OrderRepository`, `PaymentGateway`), named in the core's language.
- **Driven adapter**: the implementation of an output port against a real system (database, API, file system), living in infrastructure.

## Directory Structure

```
/domain          ← entities, value objects, domain errors (imports nothing outside it)
/application     ← use cases and the ports they declare (imports domain only)
/infrastructure  ← driven adapters: persistence, external APIs, messaging
/presentation    ← driving adapters: controllers, CLI, consumers (or /api, /web)
/composition     ← the one place that wires adapters to ports (or the framework's startup)
```

A started project keeps its own folder names when they map one to one; the rule is the direction of the imports, not the names.

## Wiring

- **One composition root** creates the adapters and hands them to the use cases. Nothing else calls `new` on an adapter.
- **Tests** drive a use case through its ports with named fakes (`testing.md`, Test Doubles); the database and the network stay out of the core's tests.
- **Cross-cutting concerns** (logging, transactions, auth) enter as adapters or as decorators around a use case, never as framework calls inside the domain.

## DO / DO NOT

**DO**: Declare a port in the core before writing its adapter · Map external types to core types at the adapter · Keep one use case per application operation · Check the import direction in review: a file under `/domain` or `/application` that imports from `/infrastructure` or `/presentation` is a defect.

**DO NOT**: Framework annotations or ORM types in the domain · A port per class "just in case": a port exists because the core needs something from outside · Business rules in a controller or an adapter · A shared "common" project both sides import to get around the rule.

> When a DO and a DO NOT pull in opposite directions, the DO NOT wins: it names a failure already paid for.

> **Downgrade trigger**: a project with one adapter per port and no second one in sight pays the indirection for nothing. `vertical-slice` or `lite` fits it better.

Source: Herberto Graça, "DDD, Hexagonal, Onion, Clean, CQRS, … How I put it all together" (2017), herbertograca.com/2017/11/16/explicit-architecture-01-ddd-hexagonal-onion-clean-cqrs-how-i-put-it-all-together/
