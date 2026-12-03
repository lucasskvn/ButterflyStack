---
name: architect
description: >-
  Compares 2 to 3 concrete module shapes, interface contracts, failure modes, and migration tradeoffs from first principles before implementation code is written. Use when designing new subsystems, public APIs, or major structural refactors.
license: MIT
metadata:
  version: "0.1.0"
  category: design
---

# Architect

Redesign from first principles and compare concrete interface shapes before committing to code (`[model-the-domain]`).

## When to Use / When Not to Use

- **Use when:**
  - Designing a new subsystem, public API/CLI contract, storage model, or cross-module refactor.
  - Multiple viable architectural shapes exist with meaningful coupling or migration tradeoffs.
- **Do not use when:**
  - Implementing a small local change with an obvious single-file shape.

## Non-Negotiable Rules

1. **Design before coding.** Do not write production implementation code during the architecture pass.
2. **Compare 2–3 real options.** Never present a single predetermined design; contrast at least 2 concrete shapes with explicit pros, cons, and failure modes.
3. **Model the domain (`[model-the-domain]`, `[single-source-of-truth]`).** Prefer clear types and data tables over scattered `if/else` flags or premature wrappers.
4. **Name non-goals and deletion opportunities (`[subtract-before-you-add]`).** Identify what existing code can be simplified or removed.

## Workflow

### Step 1: Map Current Boundaries
Run `bstack repo-map` and read existing types, callers, and constraints around the boundary.

### Step 2: Compare 2–3 Interface Shapes
Evaluate each option across:
- Public types / signatures and call-site ergonomics
- Failure modes, concurrency/state invariants, and security boundaries
- Migration cost, reversibility, and testability

### Step 3: Recommend & Record (Optional ADR)
Select one option with clear justification and non-goals. If the decision is long-lived, write a concise ADR using [adr-template.md](./references/adr-template.md).

## Verification / Done Criteria

- [ ] At least 2 concrete interface/module options were compared with explicit tradeoffs.
- [ ] Chosen option defines types, invariants, failure modes, non-goals, and verification strategy.
- [ ] Ready for `plan-change` / `implement` without hidden design guesses.

## Playbooks & References

- [adr-template.md](./references/adr-template.md) — Concise Architecture Decision Record template.
