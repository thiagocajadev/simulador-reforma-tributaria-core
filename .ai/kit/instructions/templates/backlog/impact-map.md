# Impact Map: No active cycle

> Volatile file. Created at Phase PLAN. Cleared at Phase END.
> Purpose: restrict agent context to the blast-radius of the current cycle.
> Do NOT accumulate history here. One cycle = one map. END clears it.
> Phase PLAN writes four sections: `## Changed` (the files the tasks touch, which END
> stages), `## Blast Radius`, `## Tests at Risk` and `## Safe`.
> `## Changed` names each file in backticks, by its path from the project root, which is
> how `check-scope` reads it during an ai-driven run.
