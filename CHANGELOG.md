# Changelog

All notable changes to **ButterflyStack** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- First-class dual-runtime (`bun` and `node` 24+) support across the entire toolkit: automatic runtime resolution (`packages/core/src/runtime.ts`), `--runtime <auto|bun|node>` flag for `install`/`doctor`, `doctor` `PATH` runtime availability checks & `--fix` migration for hooks and MCP configs, runtime-agnostic `package.json` scripts and `evals/test-kit.ts` / `evals/run.ts` test runner (`bun test` and `node --test`), and Bun-only fallback in `repo-map`.
- Unified `.butterfly/config.json` (`schemaVersion: 1`) as the single configuration file across the entire stack (`agents`, `hooks`, `slopScan`, `verify`, `diffBrief`, `impact`, `worktree`, `scope`), seeded cleanly by `bstack init` and inspectable with `bstack config` (including UTF-8 BOM tolerance and hard security invariants for `secret-shield`, `SECRET_EXPOSED`, `MERGE_CONFLICT_MARKER`, and workspace-contained `scope.defaultPaths`).
- Portable role-based subagent model routing (`modelTier`: `fast`, `balanced`, `reasoning`, `inherit`) across `agents/*.md`, `butterfly.manifest.json`, `validator`, `bstack new agent`, `bstack list`, and `.butterfly/config.json` (seeded by `bstack init` with `agents.modelTiers` and `agents.models`), with per-target compiled agent generation for Antigravity (`subagent: true`, `mainAgent: false`, `verifier` tools, and `Model` guidance) and Claude Code (`model: haiku | sonnet | opus | inherit` or custom model IDs), plus runtime per-project enforcement via the `model-router` `PreToolUse` hook.
- Public open-source community health files: `CHANGELOG.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, GitHub issue/PR templates, and automated tag release workflow (`.github/workflows/release.yml`).

### Changed
- Enforced strict slop scanning (`bun run slop-scan -- --strict`) in `.github/workflows/ci.yml`.

## [0.6.0] - 2026-12-03

### Added
- `.butterfly/config.json` per-repository configuration for `slopScan` exemptions (while keeping `SECRET_EXPOSED` and `MERGE_CONFLICT_MARKER` non-ignorable), custom `verify.gates`, and `impact.pathAliases`.
- Polyglot `bstack impact` support for TypeScript `tsconfig.json` `paths`/`baseUrl` aliases, workspace Python imports, Go (`go.mod` + `_test.go`), and Rust (`Cargo.toml`, `mod`, `use crate::`, `tests/*.rs`).
- `bstack init` to bootstrap `AGENTS.md` (managed rules block), starter `PROGRESS.md`, and `.butterfly/config.json` non-destructively.
- `bstack doctor --fix` with managed copy content-drift detection in `packages/core/src/fs-link.ts` (`doctor` warns on stale copies; `--fix` refreshes them and repairs missing hooks/MCP entries).
- `.gitattributes` enforcing consistent LF line endings across macOS, Linux, and Windows checkouts.
- Visual showcase README (`assets/media/`) and expanded `docs/` guides (`installation.md`, `usage.md`, `skills-and-agents.md`).
- npm / `bunx` package metadata in `package.json` (`LICENSE`, `files`, `engines`, removed `private: true`).

### Fixed
- **Cross-OS CI (`macos-latest`, `windows-latest`):** Fixed macOS `/var` → `/private/var` realpath mismatch in `git-why` & `worktree`, LF-normalized core principle byte budget measurement (`validator.ts`, `stats.ts`), and raised multi-subprocess CLI/MCP test timeouts to `30s`.
- **Antigravity Runtime:** Automatically install `skills/` as tracked managed copies on Windows for global Antigravity plugins; upgraded `loop-breaker` to emit `{}` on `PostToolUse` and inject pending `ATTACK_THE_PREMISE` / `CIRCUIT_BREAKER_LOOP` system messages on `PreInvocation`.

## [0.5.0] - 2026-12-03

### Added
- Zero-dependency JSON-RPC 2.0 MCP stdio server (`packages/mcp` / `bstack-mcp`) exposing 8 `butterfly_*` tools (`butterfly_repo_map`, `butterfly_diff_brief`, `butterfly_slop_scan`, `butterfly_git_why`, `butterfly_verify`, `butterfly_impact`, `butterfly_scope`, `butterfly_hypothesis_log`) and `--with-mcp` adapter wiring.
- `bstack impact` static reverse-import analyzer, `bstack scope` (`freeze-scope` hook allowlist), `hypothesis-log` debugging ledger, and deterministic `bstack eval-triggers` (`evals/trigger-tests/triggers.json`).
- Cross-OS GitHub Actions workflow (`.github/workflows/ci.yml`) on Ubuntu, macOS, and Windows.

## [0.4.0] - 2026-12-03

### Added
- Task playbooks under `skills/butterfly/playbooks/` (`bug-fix.md`, `feature.md`, `refactor.md`, `perf.md`).
- Attempt-2 *Attack the Premise* escalation in `investigate` + `loop-breaker`, Proven-Findings Bar (`[BLOCKER]`) in `interrogate` + `reviewer`, and Laziness Protocol structural pass in `deslop`.
- Five new skills (`comprehend`, `architect`, `statechart`, `arena`, `swarm-slice`), `agents/architect.md`, `bstack git-why`, `bstack worktree`, and `--with-hooks` adapter wiring (`antigravity`, `claude`, `cursor`).

## [0.3.0] - 2026-12-03

### Added
- Tagged canonical **Engineering Rules & Orchestration Protocol** in `principles/core.md` (`<= 6,000` bytes) and `AGENTS.md`, plus `grill-me`, `prune-rules`, `INLINE_COMMENT` slop scanning, and `bun run check`.

## [0.2.0] - 2026-12-03

### Added
- Core engineering lifecycle skills (`investigate`, `plan-change`, `implement`, `interrogate`, `prove-it`, `deslop`, `handoff`), `researcher` / `reviewer` / `verifier` subagents, deterministic CLI tools (`repo-map`, `diff-brief`, `slop-scan`, `trace-fail`, `verify`, `stats`, `new`), and guardrail hooks (`careful-shell`, `secret-shield`, `loop-breaker`).

## [0.1.0] - 2026-12-03

### Added
- Initial repository foundation (`butterfly.manifest.json`, `packages/core`, `packages/adapters`, `packages/cli`, and automated `evals/`).

[Unreleased]: https://github.com/lucasskvn/ButterflyStack/compare/v0.6.0...HEAD
[0.6.0]: https://github.com/lucasskvn/ButterflyStack/releases/tag/v0.6.0
[0.5.0]: https://github.com/lucasskvn/ButterflyStack/compare/976bbd1...58546b7
[0.4.0]: https://github.com/lucasskvn/ButterflyStack/commit/976bbd1
[0.3.0]: https://github.com/lucasskvn/ButterflyStack/commits/main
[0.2.0]: https://github.com/lucasskvn/ButterflyStack/commits/main
[0.1.0]: https://github.com/lucasskvn/ButterflyStack/commits/main
