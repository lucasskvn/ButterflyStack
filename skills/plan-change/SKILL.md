---
name: plan-change
description: >-
  Maps impacted modules, surfaces hidden assumptions, and locks acceptance criteria and verification commands before coding. Use when designing or scoping a feature, behavior change, or non-trivial refactor.
license: MIT
metadata:
  version: "0.1.0"
  category: lifecycle
---

# Plan Change

Turn a feature request or refactor goal into a tight, verifiable execution spec before touching source files.

## When to Use / When Not to Use

- **Use when:**
  - Building a new feature, CLI command, API endpoint, or cross-file refactor.
  - Requirements have edge cases, backward-compatibility constraints, or unclear scope.
- **Do not use when:**
  - Making a trivial one-line typo/copy fix.
  - Debugging an unknown failure (start with `investigate` first).

## Non-Negotiable Rules

1. **Orient first.** Run `bstack repo-map` (or inspect project manifests and scripts) before proposing file paths or commands.
2. **Verify referenced symbols.** Never name files, types, or functions in a plan without checking they actually exist.
3. **Name non-goals.** Explicitly state what will *not* be changed to prevent drive-by refactors.
4. **Lock verification commands.** Every planned change must have concrete commands or checks that prove it works.
5. **Ask on real ambiguity.** Surface missing product decisions to the user before inventing defaults that affect external contracts.

## Workflow

### Step 1: Orient and Inspect Impacted Surface
Run `bstack repo-map` and read only the entry points, types, and tests directly affected by the request.

### Step 2: Challenge Assumptions and Edge Cases
Check:
- Error paths, empty/null inputs, permissions, and concurrency/idempotency.
- Existing helpers or patterns in the codebase that should be reused instead of duplicated.
- Backward compatibility or data migration risks.

### Step 3: Write the Execution Spec
Produce a concise ordered plan containing:
- **Goal & Non-Goals**
- **Files to Create / Modify** (verified paths only)
- **Ordered Steps** (small verifiable checkpoints)
- **Verification Plan** (exact commands + expected outcomes)

## Verification / Done Criteria

- [ ] Repo stack, scripts, and impacted files were directly inspected.
- [ ] Edge cases, failure modes, and non-goals are explicit.
- [ ] Every step maps to concrete files and verifiable checks.
- [ ] Any blocking ambiguity has been clarified before editing.
