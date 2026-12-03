---
name: arena
description: >-
  Runs competing subagent implementations on the same design brief in isolated git worktrees, scores them read-only against a locked rubric, and synthesizes the strongest solution. Use for high-uncertainty architectural spikes or comparing competing approaches.
license: MIT
metadata:
  version: "0.1.0"
  category: multi-agent
---

# Arena

Compare competing implementations in isolated `git worktree`s before choosing what lands on your branch (`[worktree-isolation]`).

## When to Use / When Not to Use

- **Use when:**
  - Evaluating 2–3 genuinely different algorithms, refactors, or interface designs where running real prototypes beats debating in prose.
- **Do not use when:**
  - Only one straightforward implementation path exists (use `implement`), or tasks are disjoint parallel slices (use `swarm-slice`).

## Non-Negotiable Rules

1. **Isolate every contender (`[worktree-isolation]`).** Create a dedicated worktree per contender via `bstack worktree create <name>`; never run competing edits in the same working directory.
2. **Lock brief and scoring rubric first.** Every contender receives the identical spec, constraints, and verification commands.
3. **Require passing checks per contender.** A contender that fails tests or `bstack slop-scan` cannot win on style.
4. **Read-only judge & clean teardown.** Score outputs read-only, land only the chosen verified approach, and remove temporary worktrees via `bstack worktree clean`.

## Workflow

### Step 1: Lock Brief & Create Worktrees
Define the rubric (correctness, simplicity/`[subtract-before-you-add]`, test coverage, perf) and create worktrees (`bstack worktree create arena-a`, `bstack worktree create arena-b`).

### Step 2: Run Contenders & Verify Each
Launch subagents in their separate worktrees (`[sub-agent-boundary]`). Run verification gates (`bstack verify`, `bstack slop-scan`) in each worktree.

### Step 3: Judge, Synthesize & Clean Up
Compare `bstack diff-brief` and test outputs against the rubric, apply the winning design to the primary branch, re-run `[pre-ship-check]`, and clean all arena worktrees.

## Verification / Done Criteria

- [ ] Contenders ran in isolated worktrees with identical briefs and verification gates.
- [ ] Final merged solution passed `[pre-ship-check]` and `interrogate`.
- [ ] Temporary arena worktrees cleaned (`bstack worktree list`).
