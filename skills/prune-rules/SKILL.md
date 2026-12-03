---
name: prune-rules
description: >-
  Audits engineering rules, skills, and context budgets for duplication, staleness, and bloat, proposing minimal subtractions before applying any edits. Use ONLY when explicitly requested by the user for rule maintenance.
license: MIT
metadata:
  version: "0.1.0"
  category: maintenance
---

# Prune Rules

Keep rules and skills lean, non-redundant, and strictly grounded in actual repo usage (`[subtract-before-you-add]`).

## When to Use / When Not to Use

- **Use when:**
  - The user explicitly asks to prune, audit, consolidate, or tighten `AGENTS.md`, `principles/`, `skills/`, or rule configs.
- **Do not use when:**
  - Not explicitly requested by the user. Never self-edit `AGENTS.md`, `principles/`, or linter configs autonomously.

## Non-Negotiable Rules

1. **User-triggered only.** Never modify `AGENTS.md`, `principles/`, or linter configs without explicit user approval.
2. **Measure before cutting.** Run `bstack stats` and `bstack validate` before and after to report exact byte and token deltas.
3. **Subtract before adding.** Eliminate duplicate rules (`[single-source-of-truth]`), stale paths, and generic filler before proposing new rules.
4. **Propose diff first.** Present the exact pruning plan and byte savings for approval before applying edits.

## Workflow

### Step 1: Measure Baseline Footprint
Run `bstack validate` and `bstack stats` to capture current byte/token usage, overlapping rules, and stale references.

### Step 2: Audit for Duplication and Staleness
Inspect `AGENTS.md`, `principles/`, and `skills/*/SKILL.md` for:
- Duplicated instructions across files (`[single-source-of-truth]`).
- References to nonexistent paths, tools, or retired commands (`[verify-never-assume]`).
- Rules that can be enforced deterministically by a linter/hook instead of prose.

### Step 3: Propose & Apply Approved Pruning
Present a concise diff summary (bytes/tokens before vs. after). Apply only user-approved edits, then re-run `bstack validate` and `bstack stats`.

## Verification / Done Criteria

- [ ] Explicit user approval obtained prior to editing any rule or linter config.
- [ ] `bstack validate` exits `0` with zero errors/warnings after pruning.
- [ ] `bstack stats` confirms reduced or justified byte/token footprint.
