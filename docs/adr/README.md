# Architecture decision records

One short file per architecture decision: how the app is built, not what it does. Product decisions (what users see, wording, defaults) stay in the README decisions log.

## When to write one
Write an ADR when a choice is hard to undo or shapes later work: the routing engine, the data format, the hosting, the build, a new dependency, a change to the test gate.

## How
1. Copy the template below into `NNNN-short-title.md`, using the next number.
2. Fill it in. Keep it under a page.
3. Never rewrite an accepted ADR. To change a decision, write a new ADR and set the old one's status to `Superseded by NNNN`.

## Template

```markdown
# NNNN. Title

- Status: Proposed | Accepted | Superseded by NNNN
- Date: YYYY-MM-DD
- Decided by: Raph | Claude (from tests), approved by Raph

## Context
What problem or force makes this decision necessary. Facts and constraints, with links to measurements.

## Decision
What we will do, in one or two sentences.

## Consequences
What gets easier, what gets harder, and what we now have to keep true.
```

## Index
- [0001. Record architecture decisions](0001-record-architecture-decisions.md)
