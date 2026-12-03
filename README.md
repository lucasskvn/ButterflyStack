<div align="center">

![ButterflyStack — Disciplined engineering rules, skills, guardrails, and deterministic tools for AI coding agents](./assets/media/hero-banner.png)

[![CI](https://github.com/lucasskvn/ButterflyStack/actions/workflows/ci.yml/badge.svg)](https://github.com/lucasskvn/ButterflyStack/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-v0.6.0-6366F1?style=for-the-badge)](./butterfly.manifest.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-3B82F6?style=for-the-badge)](./LICENSE)
[![Dependencies](https://img.shields.io/badge/dependencies-zero-10B981?style=for-the-badge)](#what-is-butterflystack)
[![Runtime](https://img.shields.io/badge/runtime-Bun_1.4%2B_%7C_Node_24%2B-06B6D4?style=for-the-badge)](#what-is-butterflystack)
[![Agents](https://img.shields.io/badge/harnesses-5_supported-8B5CF6?style=for-the-badge)](./docs/agent-compatibility.md)

[Installation](./docs/installation.md) ·
[Usage](./docs/usage.md) ·
[Skills & Agents](./docs/skills-and-agents.md) ·
[Tools & Hooks](./docs/tools-and-hooks.md) ·
[Compatibility](./docs/agent-compatibility.md) ·
[Architecture](./docs/architecture.md)

</div>

---

## What is ButterflyStack?

**ButterflyStack** is a zero-dependency engineering toolkit that keeps AI coding agents disciplined, predictable, and easy to verify. Instead of letting models improvise across sessions or drift into bloated patches, ButterflyStack maintains **one canonical source of truth**—tagged engineering principles, 15 progressive skills, 4 specialist subagents, 4 lifecycle guardrail hooks, 12 deterministic CLI tools, and an 8-tool MCP stdio server—and compiles it cleanly into **Antigravity**, **Claude Code**, **Cursor**, **Codex**, and **Gemini CLI**.

---

## See It in Action

<div align="center">

![ButterflyStack live CLI workflow: validation, guardrail hooks, and cross-agent installation](./assets/media/demo-workflow.gif)

[Watch the HD walkthrough video (MP4)](./assets/media/butterflystack-demo.mp4)

</div>

---

## How ButterflyStack Helps

AI coding agents tend to fail in the same recurring ways: retrying broken guesses in a loop, editing outside the requested scope, leaking secrets or inline clutter, and claiming success without real proof. ButterflyStack pairs procedural skills with deterministic enforcement to solve each failure mode at the root:

<div align="center">

![Comparison without ButterflyStack vs with ButterflyStack across doom loops, safety, scope, and verification](./assets/media/demo-guardrails.gif)

</div>

- **Stops doom loops before they burn context:** `investigate` and `loop-breaker` trigger **Attack the Premise** after the 2nd identical failure and halt via `[circuit-breaker]` on the 3rd, forcing falsification over blind retries.
- **Blocks destructive commands & accidental leaks:** `careful-shell` gates catastrophic shell actions (`rm -rf`, `git push --force`, `git reset --hard`, destructive SQL) while `secret-shield` stops API tokens and private keys before they hit disk or logs.
- **Keeps diffs minimal, scoped & slop-free:** `scope` + `freeze-scope` enforce `[strict-scope]`, while `slop-scan` and `deslop` catch debug logs, unused abstractions, TODOs, and inline comments (`[no-inline-comments]`).
- **Replaces guesswork with deterministic proof:** `repo-map`, `diff-brief`, `impact`, `git-why`, `verify`, and `bstack-mcp` ground decisions in real reverse-import graphs, git rationale, and executed test gates (`[prove-it-works]`).
- **Protects context budgets across harnesses:** Always-on core rules stay under a strict `6,000`-byte cap (`5,759` bytes), loading task playbooks, rubrics, and specialist subagents progressively on demand.

---

## How It Works

<div align="center">

![ButterflyStack architecture: 5-stage execution loop, 4 pillars, and cross-harness compilation](./assets/media/ecosystem-overview.png)

</div>

Every non-trivial change follows a 5-stage orchestration loop:

1. **Align** — Interview ambiguous requirements (`grill-me`, `[adaptive-grill]`) and lock a clear contract before editing.
2. **Execute** — Reproduce bugs with failing tests first (`investigate`) or build incrementally (`plan-change`, `implement`) inside frozen file scopes.
3. **Verify** — Clean up leftovers (`deslop`, `slop-scan`) and run real tests, linters, and runtime checks (`prove-it`, `bstack verify`).
4. **Audit** — Review the diff read-only (`interrogate` + `reviewer`) under the Proven-Findings Bar (`[BLOCKER]` evidence, capped at 2 rounds).
5. **Ship & Reset** — Update `PROGRESS.md` (`handoff`), commit atomically, and leave a clean handoff for the next task.

---

## Documentation

| Guide | What You Will Find |
| :--- | :--- |
| **[Installation Guide](./docs/installation.md)** | Prerequisites, one-command project & global installs per agent, flags, `doctor` checks, and safe uninstall |
| **[Usage Guide](./docs/usage.md)** | The 5-stage workflow in practice, invoking skills & subagents, `bstack` CLI recipes, and running `bstack-mcp` |
| **[Skills, Agents & Principles](./docs/skills-and-agents.md)** | Catalog of all 15 skills, 4 specialist subagents (`researcher`, `architect`, `reviewer`, `verifier`), and tagged rules |
| **[Tools, MCP & Guardrail Hooks](./docs/tools-and-hooks.md)** | Full specification of the 12 CLI tools, 8 `bstack-mcp` JSON-RPC tools, and 4 `PreToolUse`/`PostToolUse` hooks |
| **[Agent Compatibility](./docs/agent-compatibility.md)** | Exact target paths and platform notes across Antigravity, Claude Code, Cursor, Codex, and Gemini CLI |
| **[Architecture](./docs/architecture.md)** | Repository layout, managed-block compiler model, and Windows junction/uninstall safety guarantees |
| **[Authoring Skills](./docs/authoring-skills.md)** | Creating portable `SKILL.md` bundles, frontmatter budgets, and registering new skills or agents |

---

## Community & License

- **[Changelog](./CHANGELOG.md)** — Release history and upgrade highlights (`v0.1.0` → `v0.6.0`).
- **[Contributing Guide](./CONTRIBUTING.md)** — Development setup, erasable TypeScript rules, skill/trigger authoring, and PR checklist.
- **[Security Policy](./SECURITY.md)** — Supported versions and private vulnerability reporting via GitHub Security Advisories.
- **[Code of Conduct](./CODE_OF_CONDUCT.md)** — Contributor Covenant v2.1 community standards.
- **[MIT License](./LICENSE)** — Permissive open-source license.
