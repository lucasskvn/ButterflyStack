# ButterflyStack Progress

## Completed
- **Phase 1 — Foundation (`v0.1.0`):** `butterfly.manifest.json`, `packages/core` (frontmatter parser, manifest loader, repository validator, managed-block editor, Windows-safe link/copy installer), `packages/adapters` (Antigravity, Claude Code, Cursor, Codex, Gemini CLI), `packages/cli` (`bstack`), and `evals/` schema/adapter/CLI tests.
- **Phase 2 — Lifecycle Skills, Tools & Guardrails (`v0.2.0`):** Core engineering skills (`investigate`, `plan-change`, `implement`, `interrogate`, `prove-it`, `deslop`, `handoff`), `reviewer` & `verifier` agents, 7 deterministic CLI tools (`repo-map`, `diff-brief`, `slop-scan`, `trace-fail`, `verify`, `stats`, `new`), and 3 cross-agent guardrail hooks (`careful-shell`, `secret-shield`, `loop-breaker`).
- **Phase 2.5 — Canonical Protocol Adoption & Enforcement (`v0.3.0`):** Integrated the tagged **Engineering Rules & Orchestration Protocol** into `principles/core.md` and `AGENTS.md`, added `grill-me` and `prune-rules` skills, aligned `butterfly`/`investigate`/`interrogate`/`handoff`/`reviewer`, added `[no-inline-comments]` enforcement (`INLINE_COMMENT`) to `slop-scan`, and added `bun run check`.
- **Phase 3 — pstack-Inspired Upgrades, Design/Multi-Agent Skills, `git-why` + `worktree` & `--with-hooks` (`v0.4.0`):** Added progressive `skills/butterfly/playbooks/`, Attempt-2 *Attack the Premise* in `investigate` + `loop-breaker`, Proven-Findings Bar in `interrogate` + `reviewer`, Laziness Protocol structural pass in `deslop`, SPDX/copyright exemption in `slop-scan`, 5 new skills (`comprehend`, `architect`, `statechart`, `arena`, `swarm-slice`), `agents/architect.md`, `bstack git-why`, `bstack worktree`, and `--with-hooks` wiring for Antigravity, Claude Code, and Cursor.

## Current / Next
- **Phase 4 (Planned):** Optional `packages/mcp` (`bstack-mcp`) stdio server exposing `packages/core` tools, semantic trigger evals in `evals/trigger-tests/`, and automated CI checks.

## Locked Architectural Decisions
- **Runtime:** Zero-dependency, strictly erasable ESM TypeScript running directly on both **Bun 1.4+** and **Node.js 24+**.
- **Single Source of Truth:** `butterfly.manifest.json` drives validation, stats, scaffolding, and cross-agent adapter installation; `hooks/definitions.json` drives hook config generation.
- **Install & Uninstall Safety:** `--mode link` uses NTFS directory junctions on Windows (with automatic fallback to tracked managed copies on `EPERM`/`EACCES`), never overwrites unmanaged user paths, preserves user hooks/settings when wiring `--with-hooks`, and unlinks junctions individually before deleting bundle directories.
- **Rules Budget & Merging:** `corePrinciplesMaxBytes` is `6000` bytes; shared rule files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`) use `<!-- butterfly-stack:start -->` ... `<!-- butterfly-stack:end -->` managed blocks.
