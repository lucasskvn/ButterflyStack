---
name: swarm-slice
description: >-
  Splits a large multi-module task into disjoint, non-overlapping file scopes executed in parallel git worktrees and merges only verified slices one by one. Use when multiple independent subsystems can be built or audited concurrently.
license: MIT
metadata:
  version: "0.1.0"
  category: multi-agent
---

# Swarm Slice

Parallelize independent work safely with strict file-ownership boundaries (`[sub-agent-boundary]`, `[worktree-isolation]`).

## When to Use / When Not to Use

- **Use when:**
  - A feature or audit decomposes cleanly into 2+ independent slices touching disjoint files or directories.
- **Do not use when:**
  - Slices touch the same core files (causes merge conflicts) or when the task is small enough for sequential `implement`.

## Non-Negotiable Rules

1. **Disjoint ownership (`[sub-agent-boundary]`).** Assign each worker an explicit list of owned files/directories; workers must not modify files outside their boundary or commit unless permitted.
2. **Worktree isolation (`[worktree-isolation]`).** Isolate parallel editing workers in separate worktrees (`bstack worktree create <slice>`).
3. **Structured handoff.** Every worker must return: files changed, commands run with observed results, and remaining risks.
4. **Verify before merging.** Never merge a slice that has not passed targeted tests and `bstack slop-scan`; re-run the full repo check after integrating all slices.

## Workflow

### Step 1: Partition & Lock Interfaces
Confirm shared types/contracts first (`architect` or `plan-change`), then assign non-overlapping file scopes to each slice.

### Step 2: Spawn Parallel Workers
Create worktrees (`bstack worktree create <slice>`) and dispatch workers with explicit boundaries, verification commands, and handoff format.

### Step 3: Integrate & Verify
Inspect each worker's handoff and `bstack diff-brief`, merge verified slices one by one (`[one-change-at-a-time]`), run `[pre-ship-check]` on the integrated tree, and remove temporary worktrees (`bstack worktree clean`).

## Verification / Done Criteria

- [ ] Every parallel worker stayed within its assigned file boundary.
- [ ] Full `[pre-ship-check]` gate passed after merging all slices.
- [ ] Temporary worktrees cleaned (`bstack worktree list`).
