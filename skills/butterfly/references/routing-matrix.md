# Butterfly Routing Matrix

Classify the user's request by primary intent, satisfy the pre-edit gate, and follow the corresponding skill chain and proof standard.

| Task Track | Signals in Request | Pre-Edit Gate | Target Skill Chain | Required Proof of Done |
| :--- | :--- | :--- | :--- | :--- |
| **Ambiguous / Major Feature** | Open-ended goal, architecture stakes, unclear contracts | Assess ambiguity (`[adaptive-grill]`) and lock Design Contract | `grill-me` -> `architect` / `statechart` -> `plan-change` -> `implement` -> `interrogate` -> `prove-it` | Approved Design Contract + `[pre-ship-check]` gates green |
| **Bug Fix** | Error message, regression, broken flow, failing test | Reproduce failure / write failing test first (`repro-first`) | `investigate` -> `implement` -> `interrogate` -> `prove-it` | Failing repro/test passes after final edit + no regression |
| **Clear Feature / Change** | Concrete spec, CLI flag, API endpoint, or prototype | Flag <= 3 blind spots; orient with `bstack repo-map` | `plan-change` -> `implement` -> `interrogate` -> `prove-it` | Tests and live execution covering happy path and edge cases |
| **Refactor** | Simplify architecture, remove dead code (`[subtract-before-you-add]`) | Confirm invariants and baseline checks pass first | `plan-change` -> `implement` -> `deslop` -> `interrogate` -> `prove-it` | Baseline checks pass + zero unintended behavior change |
| **Codebase Comprehension** | "How does X work?", "Why was Y written this way?", teach me | Stay strictly read-only; trace call paths or `bstack git-why` | `comprehend` (or `researcher` agent) | Grounded mental model with `file:line` citations and diagrams |
| **Design / Stateful Flow** | Compare interface shapes, ADR, complex state transitions/races | Model options or statechart before writing production code | `architect` / `statechart` -> `plan-change` | 2-3 interface options compared or explicit state/transition table |
| **Multi-Agent Exploration** | Competing designs (`arena`) or parallel disjoint slices (`swarm-slice`) | Isolate each subagent in a `git worktree` (`bstack worktree`) | `arena` / `swarm-slice` -> `interrogate` -> `prove-it` | Scored comparison or verified merged slices + clean worktrees |
| **Code Review / Audit** | Review PR, check diff, audit for `[BLOCKER]` or security issues | Inspect `git diff`, callers, `bstack diff-brief`, `bstack slop-scan` read-only | `interrogate` (or `reviewer` agent) | Proven findings triaged into `[BLOCKER]` / `Should Fix` / `Skip` |
| **Session Handoff** | Task completed (`PROGRESS.md`) or switching agents / resetting context | Capture verified facts and verification status read-only | `handoff` | `PROGRESS.md` or `.butterfly/handoff.md` with observed facts and next step |
| **Rule Maintenance** | User explicitly asks to prune/audit rules or `AGENTS.md` | Explicit user request only; baseline `bstack stats` | `prune-rules` | Proposed pruning diff approved + `bstack validate` green |
