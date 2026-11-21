# 0001. Record architecture decisions

- Status: Accepted
- Date: 2026-11-21
- Decided by: Raph

## Context
Architecture choices for Piste are spread across the README decisions log and the docs. When several agents work in parallel, or a new session starts, they need one place to check why the app is built the way it is before changing it.

## Decision
Record each new architecture decision as a numbered file in `docs/adr/`, using the template in `docs/adr/README.md`. Earlier decisions stay in the README decisions log; write an ADR for one of them only when it is revisited.

## Consequences
- Agents read the relevant ADRs before an architecture change, and write one for each new decision (see `CLAUDE.md`).
- Product decisions keep going in the README decisions log.
- `docs/` is not part of the published site (`tools/build_site.py` builds only from `prototypes/`), so ADRs never reach pistemtl.ca.
