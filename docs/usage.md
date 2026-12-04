[← Back to README](../README.md)

# Usage Guide

ButterflyStack turns ad-hoc AI coding prompts into a repeatable, verifiable workflow backed by skills, subagents, deterministic CLI tools, and an MCP server.

## The 5-Stage Execution Loop

Every non-trivial engineering task follows one loop defined in `principles/core.md`:

1. **Align** — Assess requirement ambiguity (`[adaptive-grill]`, `grill-me`) and lock a clear Design Contract before touching files.
2. **Execute** — For bug fixes, reproduce first with a failing test (`investigate`); for features or refactors, implement one atomic change at a time (`plan-change`, `implement`).
3. **Verify** — Strip dead branches and leftovers (`deslop`), scan for slop (`slop-scan`), and run real verification gates (`prove-it`, `verify`).
4. **Audit** — Run a read-only adversarial diff review (`interrogate` + `reviewer`) enforcing the Proven-Findings Bar (`[BLOCKER]` with traced evidence, max 2 fix iterations via `[review-pingpong-cap]`).
5. **Ship & Reset** — Update `PROGRESS.md` (`handoff`), create an atomic commit (`[atomic-commits]`), output a factual recap, and reset context cleanly.

## Working With Skills

Invoke **`butterfly`** at the start of any non-trivial task to classify the work and select the right playbook (`bug-fix`, `feature`, `refactor`, or `perf`) under `skills/butterfly/playbooks/`, or invoke specific skills directly:

| Workflow Moment | Skills to Use |
| :--- | :--- |
| Clarify vague specs before coding | [`grill-me`](../skills/grill-me/SKILL.md) |
| Understand unfamiliar code or state flows | [`comprehend`](../skills/comprehend/SKILL.md), [`architect`](../skills/architect/SKILL.md), [`statechart`](../skills/statechart/SKILL.md) |
| Fix a bug or regression | [`investigate`](../skills/investigate/SKILL.md) |
| Scope & build a change | [`plan-change`](../skills/plan-change/SKILL.md), [`implement`](../skills/implement/SKILL.md) |
| Clean up, verify & review | [`deslop`](../skills/deslop/SKILL.md), [`prove-it`](../skills/prove-it/SKILL.md), [`interrogate`](../skills/interrogate/SKILL.md) |
| Parallel spikes or disjoint slices | [`arena`](../skills/arena/SKILL.md), [`swarm-slice`](../skills/swarm-slice/SKILL.md) |
| Persist progress or trim rule bloat | [`handoff`](../skills/handoff/SKILL.md), [`prune-rules`](../skills/prune-rules/SKILL.md) |

## Working With Specialist Subagents

Delegate focused tasks to the 4 built-in personas under `agents/` (and customize their per-project models inside `.butterfly/config.json` created by `bstack init`):

- **`researcher`** — Read-only call-path tracing, convention lookup, and grounded evidence gathering.
- **`architect`** — Compares 2–3 concrete module shapes, interface contracts, and failure modes before coding.
- **`reviewer`** — Read-only adversarial `git diff` reviewer enforcing the Proven-Findings Bar (`[BLOCKER]`).
- **`verifier`** — Fresh-eyes execution runner that runs real gates and edge-case checks without modifying source logic.

## Everyday CLI Recipes (`bstack`)

All CLI commands run via `bun packages/cli/src/index.ts <cmd>` (or `node packages/cli/src/index.ts <cmd>`). Add `--json` to any command for structured agent consumption.

```bash
# Bootstrap AGENTS.md, PROGRESS.md, and unified .butterfly/config.json in a project
bun packages/cli/src/index.ts init --cwd /path/to/your-repo

# Inspect effective resolved .butterfly/config.json settings for a project
bun packages/cli/src/index.ts config --cwd /path/to/your-repo

# Refresh any drifted copies or missing hooks/MCP configs
bun packages/cli/src/index.ts doctor --target antigravity --scope global --with-hooks --with-mcp --fix

# Orient quickly inside any repository (stacks, branch, entry points, gates)
bun run repo-map

# Summarize diff churn across source/tests/docs/config + risk signals
bun run diff-brief

# Compute static reverse-import blast radius & flag untested changed sources
bun run impact

# Scan added diff lines & untracked files for secrets, inline comments, logs, TODOs
node packages/cli/src/index.ts slop-scan --strict

# Inspect why a file or line range exists via git commit rationale
bun packages/cli/src/index.ts git-why packages/core/src/validator.ts --limit 5

# Lock edits strictly to approved directories (enforced by freeze-scope hook)
bun packages/cli/src/index.ts scope set packages/core evals
bun packages/cli/src/index.ts scope clear

# Manage isolated worktrees for arena or swarm-slice runs
bun packages/cli/src/index.ts worktree create slice-auth
bun packages/cli/src/index.ts worktree clean slice-auth

# Auto-detect and execute project gates with compressed failure traces
bun run verify

# Inspect byte & token budgets across skills, agents, and adapters
bun run stats

# Scaffold a new manifest-registered skill or agent
bun packages/cli/src/index.ts new skill my-workflow --category workflow --dry-run
```

## Using the `bstack-mcp` Stdio Server

Pass `--with-mcp` during installation or launch the stdio JSON-RPC 2.0 server directly:

```bash
# Via Bun
bun run mcp

# Via Node.js 24+
node packages/mcp/src/index.ts
```

It exposes 8 tools to MCP-compatible clients (`butterfly_repo_map`, `butterfly_diff_brief`, `butterfly_slop_scan`, `butterfly_git_why`, `butterfly_verify`, `butterfly_impact`, `butterfly_scope`, `butterfly_hypothesis_log`).

See also: [Skills, Agents & Principles](./skills-and-agents.md) · [Tools & Hooks](./tools-and-hooks.md) · [Installation](./installation.md)
