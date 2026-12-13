---
name: refactoring
description: Code smells mapped to their treatment, and the three checks every refactor passes. Load in Phase CODE when the task is a refactor, and in an `audit:` that proposes one.
---

# Refactoring: Smells and Their Treatment

<ruleset name="Refactoring">

> A refactor changes the shape of the code and nothing it does. The smell groups and the checks below follow the catalog at refactoring.guru, summarized in our words; each group links to its page, where the individual smells and techniques live.

## The three checks

<rule name="RefactorChecks">

A refactor is done only when all three hold:

1. **The code is cleaner**: the smell that justified the change is gone, and no new one took its place. A refactor that leaves the code as hard to read as before was churn.
2. **No new behavior**: a refactor adds no feature and fixes no bug. Behavior that changes goes in its own commit (`feat:` or `fix:`), before or after, so a reviewer can tell which diff moved the code and which changed what it does.
3. **Every existing test passes, unchanged**: a test that needed editing tested the implementation, not the behavior. Rewrite that test first, in its own `test:` commit, then refactor against it. A mechanical edit the refactor forces, such as a renamed function or a moved import, is the exception: it changes no assertion.

Code with no tests gets them before it moves: characterization tests that lock what it does today (`testing.md`, Legacy Approach).

</rule>

## When

- **Duplication, the third time** you meet the same shape (`code-style.md`, No duplication), not the first. The other smell groups are fixed when they get in the way, not on a count.
- **Before a feature** the current shape makes hard to add, as a separate step that ships first.
- **Before fixing a bug that is hard to find** because the code is hard to read: the refactor ships as its own step, and the `fix:` follows it.
- **In review**, as a finding that names the smell, not as a rewrite the author did not ask for.

Not inside a `fix:` that has to ship now, and not on code about to be deleted.

## Smell groups

<rule name="SmellGroups">

| Group                                                                                | What it looks like                                                                                                                                                                               | Usual treatment                                                                                                                                   |
| :----------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Bloaters](https://refactoring.guru/refactoring/smells/bloaters)                     | A method, class or parameter list that grew until nobody can hold it in their head: long methods, large classes, primitives standing in for concepts, the same group of values passed everywhere | Extract a method or a class; replace a primitive or a recurring group of values with an object                                                    |
| [Object-Orientation Abusers](https://refactoring.guru/refactoring/smells/oo-abusers) | Object-oriented features used half-way or against their grain: a switch on a type code, a field set only in some cases, a subclass that refuses what it inherits                                 | Replace the conditional with polymorphism; extract the occasional field into its own class; prefer delegation to an inheritance that does not fit |
| [Change Preventers](https://refactoring.guru/refactoring/smells/change-preventers)   | One change forces edits in many places, or one class changes for many unrelated reasons                                                                                                          | Move methods and fields so each reason to change lives in one place; split the class that changes for several                                     |
| [Dispensables](https://refactoring.guru/refactoring/smells/dispensables)             | Code that earns nothing and costs a read: duplicate code, dead code, a class that does too little, generality nobody uses, a comment explaining code that should explain itself                  | Extract the duplicate once; delete the dead and the speculative; inline the class that earns nothing                                              |
| [Couplers](https://refactoring.guru/refactoring/smells/couplers)                     | Classes that know too much about each other: a method more interested in another class's data, long call chains, a class that only delegates                                                     | Move the method to the data it uses; hide the chain behind one call; remove the middle man                                                        |

The full catalog of smells is at [refactoring.guru/refactoring/smells](https://refactoring.guru/refactoring/smells), and the techniques at [refactoring.guru/refactoring/techniques](https://refactoring.guru/refactoring/techniques).

</rule>

## In this kit

- **Commit type** `refactor:`, alone in its commit (check 2). It is a PATCH in the table of `versioning.md`, so on a `manual` project the bump is `npm run bump refactor` (or `patch`), and END records it under `### Changed`. A refactor starts from an `audit:` finding or a developer request; there is no `refactor:` cycle of its own in the router.
- **Scope**: the refactor touches the files its SPEC names; a smell found next door is a finding for the backlog, not a second refactor in the same diff.
- **Review**: the reviewer checks the three checks, the first one against the smell the SPEC named.

</ruleset>
