---
name: prove-it
description: >-
  Enforces end-to-end verification after the final edit using real command runs, runtime checks, and edge-case probes instead of static assumptions. Use before claiming any fix, feature, or refactor is complete.
license: MIT
metadata:
  version: "0.1.0"
  category: verification
---

# Prove It

Refuse to declare done until real execution after the final edit proves the change works.

## When to Use / When Not to Use

- **Use when:**
  - Finishing any code, config, script, or skill change before reporting success to the user.
- **Do not use when:**
  - Answering a purely conceptual question with zero workspace edits.

## Non-Negotiable Rules

1. **No stale proof.** Any edit made after a test run invalidates that run. Re-verify after the final edit.
2. **Never extrapolate or fabricate results.** Report only exact commands run, exit codes, and observed counts/outputs.
3. **Verify beyond typechecks.** Passing a linter or typechecker does not prove runtime behavior; exercise the actual CLI, endpoint, test, or UI path.
4. **State exact scope.** If a test suite used mocks, filters, or skipped cases, state that explicitly rather than calling it a full pass.
5. **Use compact failure diagnostics.** Use `bstack verify` or `bstack trace-fail -- <cmd>` to capture clean evidence.

## Workflow

### Step 1: Run Automated Gates
Run `bstack verify` (or the repository's exact validate/typecheck/lint/test/build commands) after the final edit.

### Step 2: Exercise the Changed Behavior Live
Run the specific reproduction script, CLI command, API call, or UI interaction matching the user's request — including at least one edge or failure case.

### Step 3: Record the Evidence Table
Summarize every check executed with: command, exit code, observed result, and any unverified gaps.

## Verification / Done Criteria

- [ ] All relevant automated gates ran *after* the last file modification and exited `0` (or failures are explicitly reported).
- [ ] The primary user-facing flow and key edge case were exercised end-to-end.
- [ ] Final summary contains only directly observed paths, symbols, and outputs.
