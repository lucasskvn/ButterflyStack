# ButterflyStack

A cross-agent collection of software engineering skills, tagged principles, guardrails, and deterministic CLI tools designed to keep AI coding agents disciplined, verifiable, and low-bloat.

## Core Philosophy

1. **Understand before editing** — trace actual call paths, git rationale (`git-why`), and state transitions before modifying files (`[read-before-edit]`, `[verify-never-assume]`).
2. **Subtract before adding (Laziness Protocol)** — solve problems with less code and zero inline comments (`[subtract-before-you-add]`, `[no-inline-comments]`).
3. **Prove it works** — write failing tests/repros first, attack shared premises when stuck, and verify end-to-end after the final edit (`[test-gated]`, `[prove-it-works]`, `[pre-ship-check]`).
4. **Cap loops & escalate cleanly** — attack the premise on attempt 2, trigger `[circuit-breaker]` on 3 consecutive failures, and cap review loops at 2 rounds (`[review-pingpong-cap]`).
5. **Progressive disclosure** — keep canonical principles bounded (`<= 6,000` bytes) and load playbooks, skills, and references on demand.

## Quick Start

```bash
# Run the single verification gate (validate + full test suite)
bun run check

# Validate manifest, budgets, skills, agents, hooks, and relative links
bun run validate

# Inspect token/byte budgets across skills, agents, and adapters
bun run stats

# Orient inside any repo or inspect file/line git rationale
bun run repo-map
bun run git-why -- packages/core/src/hooks/engine.ts --line 270:340

# Manage isolated git worktrees for arena or parallel swarm-slice workflows
bun packages/cli/src/index.ts worktree list

# Scan current diff for secrets, inline comments, debug logs, suppressions, and TODOs
bun run slop-scan

# Install into agents (optionally wiring guardrail hooks on antigravity, claude, cursor)
bun packages/cli/src/index.ts install --target claude --scope project --mode link --with-hooks

# Check installation health
bun packages/cli/src/index.ts doctor --target all --scope project --with-hooks
```

The CLI uses zero-dependency, strictly erasable TypeScript and runs directly on both **Bun 1.4+** and **Node.js 24+** (`node packages/cli/src/index.ts ...`).

## v0.4.0 Catalog

- **Skills (15):** `butterfly` (router + 4 playbooks), `grill-me`, `investigate`, `plan-change`, `implement`, `interrogate`, `prove-it`, `deslop`, `handoff`, `prune-rules`, `comprehend`, `architect`, `statechart`, `arena`, `swarm-slice`
- **Agents (4):** `researcher` (read-only explorer), `reviewer` (adversarial Proven-Findings Bar `[BLOCKER]` reviewer), `verifier` (fresh-eyes test/runtime runner), `architect` (read-only design tradeoffs analyst)
- **Deterministic CLI Tools (9):** `repo-map`, `diff-brief`, `slop-scan`, `git-why`, `worktree`, `trace-fail`, `verify`, `stats`, `new <skill|agent>`
- **Cross-Agent Guardrail Hooks (3):** `careful-shell`, `secret-shield`, `loop-breaker` (with `--with-hooks` adapter config wiring)

## Supported Agents

| Adapter | Aliases | Project Scope | Global Scope |
| :--- | :--- | :--- | :--- |
| `antigravity` | `agy` | `.agents/skills/` + `AGENTS.md` (+ `.agents/hooks.json`) | `~/.gemini/config/plugins/butterfly-stack/` bundle (+ `hooks.json`) |
| `claude` | `claude-code` | `.claude/skills/`, `.claude/agents/`, `CLAUDE.md` (+ `.claude/settings.json`) | `~/.claude/skills/`, `~/.claude/agents/`, `~/.claude/CLAUDE.md` (+ `~/.claude/settings.json`) |
| `cursor` | — | `.cursor/skills/` + `.cursor/rules/butterfly-core.mdc` (+ `.cursor/hooks.json`) | `~/.cursor/skills/` + `~/.cursor/rules/butterfly-core.mdc` (+ `~/.cursor/hooks.json`) |
| `codex` | — | `.agents/skills/` + `AGENTS.md` | `~/.agents/skills/` + `~/.codex/AGENTS.md` |
| `gemini` | `gemini-cli` | `.gemini/skills/` + `GEMINI.md` | `~/.gemini/skills/` + `~/.gemini/GEMINI.md` |

## Docs

- [Architecture](./docs/architecture.md)
- [Authoring Skills](./docs/authoring-skills.md)
- [Agent Compatibility](./docs/agent-compatibility.md)
- [Tools and Hooks](./docs/tools-and-hooks.md)
