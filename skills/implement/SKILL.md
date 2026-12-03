---
name: implement
description: >-
  Executes a locked engineering plan in small, verifiable checkpoints with minimal diffs and alongside tests. Use when writing code after investigation or planning is complete.
license: MIT
metadata:
  version: "0.1.0"
  category: lifecycle
---

# Implement

Ship the smallest clean diff that satisfies the locked plan and passes checks at each checkpoint.

## When to Use / When Not to Use

- **Use when:**
  - A root cause is confirmed (`investigate`) or an execution plan is locked (`plan-change`).
- **Do not use when:**
  - Requirements or target files are still unverified (run `plan-change` or `investigate` first).
  - Performing a read-only audit or explanation.

## Non-Negotiable Rules

1. **Smallest viable diff.** Change only what the plan requires. Avoid drive-by reformatting or refactoring unrelated code.
2. **Reuse existing patterns.** Use the repository's existing helpers, error types, and conventions rather than inventing parallel ones.
3. **No silent scope expansion.** If you uncover an unexpected design flaw or missing dependency outside the plan, pause and surface it before modifying unrelated modules.
4. **Test alongside changes.** Add or update targeted tests as each behavior is implemented, not as an afterthought.
5. **Check diff hygiene as you go.** Never commit secrets, leftover debug prints, or commented-out blocks.

## Workflow

### Step 1: Confirm Baseline
Verify the working tree state (`git status`) and baseline checks for the files you are about to modify.

### Step 2: Execute in Checkpoints
Work through the plan one logical unit at a time:
1. Make the minimal edit.
2. Add or update unit/integration tests for that behavior.
3. Run targeted checks using `bstack trace-fail -- <cmd>` (or the project test command).

### Step 3: Self-Check Before Handoff
Inspect `bstack diff-brief` and `bstack slop-scan` to ensure the change stays inside planned files and introduces no slop.

## Verification / Done Criteria

- [ ] Every planned item is implemented with minimal, focused changes.
- [ ] Targeted tests/checks pass after the final edit.
- [ ] `bstack diff-brief` shows only intended files and no unexplained scope drift.
- [ ] Ready for `interrogate` (review) and `prove-it` (verification).
