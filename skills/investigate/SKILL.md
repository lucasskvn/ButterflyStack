---
name: investigate
description: >-
  Reproduces bugs first (writing a failing test when applicable), tracks explicit hypotheses, enforces the Attempt-2 Attack-the-Premise gate before `[circuit-breaker]`, and applies minimal structural fixes (`[structural-fix-only]`). Use when debugging failing tests, runtime errors, or regressions.
license: MIT
metadata:
  version: "0.2.0"
  category: lifecycle
---

# Investigate

Isolate the true root cause with repro-first evidence, and attack shared assumptions before repeating failed fixes.

## When to Use / When Not to Use

- **Use when:**
  - A test, build, endpoint, or UI flow is failing or behaving unexpectedly.
  - A regression appeared and the root cause is not yet proven.
- **Do not use when:**
  - Implementing a greenfield feature from a clear spec (use `grill-me` / `plan-change`).
  - Reviewing an already-implemented diff (use `interrogate`).

## Non-Negotiable Rules

1. **Repro-first (`[test-gated]`).** Observe the failing symptom or write a failing reproduction test *before* modifying production logic.
2. **Structural fix only (`[structural-fix-only]`).** Fix the root cause; never silence errors with empty catches, sleeps, mocks, or silent fallbacks (`[no-silent-fallback]`).
3. **One hypothesis at a time.** Record predictions in [hypothesis-log-template.md](./references/hypothesis-log-template.md) and revert failed diagnostic probes immediately.
4. **Attempt-2 Attack-the-Premise Gate.** If 2 consecutive fixes sharing the same underlying assumption fail the same gate, stop patching symptoms. Write down the shared unverified premise and run a direct experiment or `bstack git-why` check to falsify it before attempting a 3rd edit.
5. **Circuit breaker (`[circuit-breaker]`).** If the same error or test failure occurs 3 times in a row, stop immediately, revert failed probes, report root cause and what you tried, and ask the user for direction.

## Workflow

### Step 1: Capture or Write the Failing Repro
Run the narrowest failing command with `bstack trace-fail -- <cmd>` (or write a failing test demonstrating the bug).

### Step 2: Trace Callers and History
Read the failing function, callers, inputs, and commit rationale (`bstack git-why <file>`) read-only. Log hypotheses using [hypothesis-log-template.md](./references/hypothesis-log-template.md).

### Step 3: Confirm Root Cause (and Attack the Premise on Attempt 2)
Verify the hypothesis with minimal probes and revert any temporary diagnostic edits. If two attempts fail under the same assumption, explicitly challenge and test the premise itself before trying anything else.

### Step 4: Structural Fix & Proof
Apply the minimal root-cause fix (`implement`) and prove the failing test/repro passes after the final edit (`prove-it`).

## Verification / Done Criteria

- [ ] Failing reproduction test or observed failure command ran before the fix.
- [ ] Root cause is backed by observed file paths, lines, and runtime output.
- [ ] All temporary diagnostic probes were reverted; Attack-the-Premise and `[circuit-breaker]` respected.
- [ ] Reproduction case and full test suite pass after the final edit.

## Playbooks & References

- [hypothesis-log-template.md](./references/hypothesis-log-template.md) — Compact hypothesis tracking table for debugging sessions.
