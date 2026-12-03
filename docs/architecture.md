# ButterflyStack Architecture

ButterflyStack keeps one canonical source of truth in the repository and projects it cleanly into each AI coding harness through adapters.

## Repository Layout

- `butterfly.manifest.json` — Central registry of skills, agents, principles, budgets (`corePrinciplesMaxBytes: 6000`), and hooks.
- `principles/` — Always-on tagged engineering rules & orchestration protocol (`core.md`) plus complementary hygiene rules (`safety.md`).
- `AGENTS.md` & `PROGRESS.md` — ButterflyStack's own repository rules (managed block + repo standards) and cross-session progress state.
- `skills/` — 15 portable `agentskills.io` `SKILL.md` skills with progressive `playbooks/` (`skills/butterfly/playbooks/`) and `references/`.
- `agents/` — 4 specialized subagent personas (`researcher.md`, `reviewer.md`, `verifier.md`, `architect.md`).
- `hooks/` — Canonical lifecycle hook registry (`definitions.json`: `careful-shell`, `secret-shield`, `loop-breaker`, `freeze-scope`, `model-router`).
- `packages/core/` — Shared engine:
  - Core validation & installers: frontmatter parser, manifest loader, repository validator, managed-block editor, and link/copy filesystem helpers.
  - `packages/core/src/config.ts` — Shared `.butterfly/config.json` loader, glob matcher, and subagent model resolver (`resolveConfiguredAgentModel`).
  - `packages/core/src/tools/` — Deterministic tools (`repo-map`, `diff-brief`, `impact`, `slop-scan`, `git-why`, `worktree`, `scope`, `hypothesis-log`, `trace-fail`, `verify`, `stats`, `eval-triggers`, `init`, `scaffold`, `secrets`, `exec`).
  - `packages/core/src/hooks/` — Cross-agent guardrail hook normalizer, evaluators (`careful-shell`, `secret-shield`, `loop-breaker`, `freeze-scope`, `model-router`), and adapter formatters.
- `packages/adapters/` — Per-agent generators and installers (`antigravity`, `claude`, `cursor`, `codex`, `gemini`) plus `hooks-config.ts` (`--with-hooks`) and `mcp-config.ts` (`--with-mcp`).
- `packages/cli/` — `bstack` CLI entrypoint, argument parsing, and output formatters.
- `packages/mcp/` — Zero-dependency JSON-RPC 2.0 stdio MCP server (`bstack-mcp`) exposing 8 `butterfly_*` tools.
- `evals/` — Automated schema, filesystem safety, adapter matrix, tools, hooks, MCP, trigger evals, and dual-runtime CLI tests.
- `.github/workflows/ci.yml` — Cross-OS CI matrix (`ubuntu-latest`, `macos-latest`, `windows-latest`) on Bun + Node 24.

## Adapter Compilation Model

1. **Managed Markdown Blocks:** Shared rule files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`) are updated strictly inside `<!-- butterfly-stack:start -->` ... `<!-- butterfly-stack:end -->` markers so existing project or user instructions remain untouched.
2. **Non-Destructive Hook & MCP Wiring (`--with-hooks`, `--with-mcp`):** Adapter configs (`hooks.json`, `settings.json`, `mcp_config.json`, `.mcp.json`, `mcp.json`) merge only ButterflyStack-owned entries while preserving user settings, hooks, and MCP servers across `install` and `uninstall`.
3. **Safe Linking & Copying:**
   - `--mode link` (default) uses NTFS directory junctions on Windows (falling back to tracked managed copies on `EPERM`/`EACCES`) and `dir` symlinks on POSIX. Single files attempt a `file` symlink and fall back to a marked copy on Windows `EPERM`.
   - `--mode copy` writes standalone copies with `.butterfly-managed.json` (for directories) or trailing ownership comments (for single files).
   - Unmanaged directories and files are never overwritten (`conflict` status) and never removed during `uninstall`.
4. **Windows Junction Uninstallation Safety:** Removing a parent bundle directory (such as Antigravity's global plugin folder) always unlinks every inner junction/symlink via `safeRemoveLink()` before removing the parent directory, ensuring source files in `ButterflyStack` are never traversed or deleted.
