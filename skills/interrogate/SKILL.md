---
name: interrogate
description: >-
  Performs an adversarial read-only code, architecture, and security review of a git diff, enforcing the Proven-Findings Bar (`[BLOCKER]` with concrete failing input or traced path) and `[review-pingpong-cap]`. Use when auditing changes or running a Reviewer sub-agent pass.
license: MIT
metadata:
  version: "0.2.0"
  category: review
---

# Interrogate

Pressure-test a diff as an adversarial read-only reviewer before shipping (`[pre-ship-check]`, `[review-pingpong-cap]`).

## When to Use / When Not to Use

- **Use when:**
  - Auditing a completed implementation, pull request, or `git diff` (directly or via the `reviewer` sub-agent).
- **Do not use when:**
  - Editing source files directly during the review pass (stay strictly read-only).

## Non-Negotiable Rules

1. **Stay read-only.** Never modify files while conducting an interrogation pass (`[sub-agent-boundary]`).
2. **Proven-Findings Bar.** Every `[BLOCKER]` correctness claim MUST cite an observed failing input, reproduction, or exact traced execution path (`file:line`). Drop or demote speculative "might fail" claims.
3. **Audit protocol & security gates.** Check `[subtract-before-you-add]`, `[single-source-of-truth]`, `[no-inline-comments]`, `[no-silent-fallback]`, secret exposure, and auth/input boundaries.
4. **Use deterministic diff tools.** Run `bstack diff-brief` and `bstack slop-scan` first.
5. **Review ping-pong cap (`[review-pingpong-cap]`).** Triage into `[BLOCKER]`, `Should Fix`, and `Skip` using [review-rubric.md](./references/review-rubric.md). Cap Coder <-> Reviewer loops at 2 fix iterations; escalate to the user if `[BLOCKER]` items remain on pass 3.

## Workflow

### Step 1: Gather Diff Intelligence
Run `bstack diff-brief` and `bstack slop-scan` to inspect churn, test coverage gaps, secrets, and `[no-inline-comments]` violations.

### Step 2: Try to Break It
Read the `git diff` and surrounding callers/tests. Trace edge inputs, failure paths, race conditions, and security boundaries. Keep only findings you can prove from code paths or test execution.

### Step 3: Triage and Emit Verdict
Group findings strictly under `[BLOCKER]`, `Should Fix`, and `Skip` per [review-rubric.md](./references/review-rubric.md). State the review round (`Round 1/2/3`).

## Verification / Done Criteria

- [ ] `bstack diff-brief` and `bstack slop-scan` were executed and inspected.
- [ ] Every `[BLOCKER]` cites a concrete failing input, repro, or traced `file:line` path.
- [ ] `[review-pingpong-cap]` round count is stated; any pass-3 `[BLOCKER]` escalates to the user.

## Playbooks & References

- [review-rubric.md](./references/review-rubric.md) — `[BLOCKER]` proven-findings criteria, protocol checklist, and output template.
