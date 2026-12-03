---
name: butterfly
description: >-
  Classifies software engineering requests and orchestrates the Section 6 execution loop (Align, Execute, Verify, Audit, Ship & Reset) across ButterflyStack skills and playbooks. Use when starting any non-trivial bug fix, feature, refactor, review, or maintenance task.
license: MIT
metadata:
  version: "0.2.0"
  category: router
---

# Butterfly Mode

Orchestrate every engineering task through the 5-stage Execution Loop and load only the matching playbook.

## When to Use / When Not to Use

- **Use when:**
  - Starting a bug fix, feature, refactor, comprehension, architecture, review, or multi-agent task.
  - Routing work across ButterflyStack skills (`grill-me`, `investigate`, `plan-change`, `implement`, `interrogate`, `prove-it`, `deslop`, `handoff`, `comprehend`, `architect`, `statechart`, `arena`, `swarm-slice`, `prune-rules`).
- **Do not use when:**
  - Answering a direct factual question with no repository changes, or when the user already invoked a specific leaf skill directly.

## Non-Negotiable Rules

1. **Read before edit (`[read-before-edit]`, `[verify-never-assume]`).** Inspect relevant files and run checks instead of guessing paths or signatures.
2. **One change at a time (`[one-change-at-a-time]`, `[strict-scope]`).** Never mix unrelated refactors into a task.
3. **Repro-first + Attack the Premise (`[structural-fix-only]`, `[circuit-breaker]`).** Reproduce bugs first; if 2 attempts sharing an assumption fail, attack the premise before attempt 3 stops (`[circuit-breaker]`).
4. **Enforce `[review-pingpong-cap]`.** Cap Coder <-> Reviewer diff audits at 2 fix rounds before escalating `[BLOCKER]` items.
5. **User-triggered maintenance only.** Never invoke `prune-rules` or edit `AGENTS.md`/linter configs without explicit user request.

## Workflow

### Step 1: Align (`[adaptive-grill]`)
Classify the task using [routing-matrix.md](./references/routing-matrix.md) and load the matching playbook from `playbooks/`. Run `grill-me` for vague or high-stakes work to lock a Design Contract; for clear specs or prototypes, flag at most 3 critical blind spots and proceed.

### Step 2: Execute
- **Bug Fix:** Follow [bug-fix.md](./playbooks/bug-fix.md) + `investigate` (repro-first, *Attack the Premise*, minimal structural fix).
- **Feature / Refactor / Perf:** Follow [feature.md](./playbooks/feature.md), [refactor.md](./playbooks/refactor.md), or [perf.md](./playbooks/perf.md) one atomic change at a time.

### Step 3: Verify (`[pre-ship-check]`)
Run the repository verification gate (`just check` / `make verify` / `bstack verify`), `bstack slop-scan`, and `prove-it` live execution checks.

### Step 4: Audit
Run a read-only `reviewer` sub-agent using `interrogate` on `git diff`. Fix `[BLOCKER]` items backed by proven traces/repros (max 2 rounds).

### Step 5: Ship & Reset (`[state-handoff]`, `[concise-recap]`)
Clean structural and syntactic slop (`deslop`), commit atomically if permitted (`[atomic-commits]`), update `PROGRESS.md` (`handoff`), output `[concise-recap]`, and reset context.

## Verification / Done Criteria

- [ ] Design Contract or scope/non-goals aligned before editing.
- [ ] All `[pre-ship-check]` gates (tests, lint/typecheck, security/slop, docs) passed after the final edit.
- [ ] Read-only `interrogate` audit cleared `[BLOCKER]` items within `[review-pingpong-cap]`.
- [ ] `PROGRESS.md` updated and `[concise-recap]` delivered.

## Playbooks & References

- [routing-matrix.md](./references/routing-matrix.md) — Task classification table, pre-edit gates, target skill chains, and required proof.
- [bug-fix.md](./playbooks/bug-fix.md) — Repro-first -> Attempt-2 *Attack the Premise* -> Attempt-3 `[circuit-breaker]`.
- [feature.md](./playbooks/feature.md) — Adaptive grill -> design -> atomic checkpoints -> audit & proof.
- [refactor.md](./playbooks/refactor.md) — Laziness Protocol subtraction with invariant preservation.
- [perf.md](./playbooks/perf.md) — Measure-first baseline, single-variable optimization, before/after delta proof.
