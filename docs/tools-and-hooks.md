# Tools, MCP Server, and Guardrail Hooks Guide

ButterflyStack pairs procedural `SKILL.md` workflows with deterministic CLI tools, an MCP stdio server (`bstack-mcp`), and cross-agent lifecycle hooks.

## Deterministic CLI Tools

| Command | Purpose | Key Options |
| :--- | :--- | :--- |
| `bstack repo-map` | Detects git branch/status, language stacks, package manager, scripts, top entries, and runnable quality gates (plus `.butterfly/config.json` gates) | `--cwd <dir>`, `--json` |
| `bstack diff-brief` | Summarizes git diff churn across `source`, `tests`, `docs`, and `config` buckets and surfaces risk signals | `--cwd <dir>`, `--base <ref>`, `--staged`, `--json` |
| `bstack impact` | Builds a polyglot static reverse-import graph (JS/TS + `tsconfig.json` aliases, Python, Go, Rust) to list impacted modules, tests, and untested changed sources | `--cwd <dir>`, `--base <ref>`, `--staged`, `--json` |
| `bstack slop-scan` | Scans added lines in git diffs (plus untracked text files) for secrets, conflict markers, debug logs, suppressions, inline comments, empty catches, and TODOs | `--cwd <dir>`, `--base <ref>`, `--staged`, `--strict`, `--json` |
| `bstack init` | Bootstraps `AGENTS.md` (managed rules block), starter `PROGRESS.md`, and unified `.butterfly/config.json` in a workspace | `--cwd <dir>`, `--dry-run`, `--json` |
| `bstack config` | Shows the effective merged `.butterfly/config.json` settings across agents, hooks, and tools | `--cwd <dir>`, `--json` |
| `bstack doctor` | Verifies installed target health including copy-drift and runtime checks, and repairs stale copies or missing wiring with `--fix` | `--target <list>`, `--scope`, `--mode`, `--runtime <auto\|bun\|node>`, `--with-hooks`, `--with-mcp`, `--fix` |
| `bstack git-why <file>` | Shows commit history & rationale (`git log --follow` or `-L`) for a file or line range | `--line <start:end>`, `--limit <n>`, `--cwd <dir>`, `--json` |
| `bstack worktree <cmd>` | Lists, creates (`bstack/<name>`), and safely cleans clean isolated git worktrees for `arena` and `swarm-slice` | `--base <ref>`, `--dest <dir>`, `--cwd <dir>`, `--json` |
| `bstack scope <cmd>` | Gets, sets, or clears the active path allowlist (`.butterfly/scope.json`) enforced by `freeze-scope` | `--cwd <dir>`, `--state-file <path>`, `--json` |
| `bstack trace-fail -- <cmd>` | Runs a command, strips ANSI noise, passing lines, and external/internal stack frames, and caps failure output | `--cwd <dir>`, `--max-lines <n>`, `--json` |
| `bstack verify` | Auto-detects `validate`, `typecheck`, `lint`, `test`, and `build` gates and runs them through `trace-fail` | `--cwd <dir>`, `--only <gates>`, `--max-lines <n>`, `--json` |
| `bstack stats` | Reports byte, line, and estimated token budgets across core principles (`6,000`-byte cap), skills, agents, and adapters | `--json` |
| `bstack eval-triggers` | Scores `evals/trigger-tests/triggers.json` prompts against all skills and checks description Jaccard overlap | `--json` |
| `bstack new <skill\|agent> <name>` | Scaffolds a spec-compliant skill or agent and registers it in `butterfly.manifest.json` | `--category <cat>`, `--dry-run`, `--json` |

### `slop-scan` Rules

- **Errors (`exit 1` by default):** `SECRET_EXPOSED`, `MERGE_CONFLICT_MARKER`.
- **Warnings (`exit 1` with `--strict`):** `DEBUG_LOG` (skipped in test/markdown files), `TYPE_OR_LINT_SUPPRESSION`, `INLINE_COMMENT` (string/regex-aware check on code extensions; ignores shebangs, `/// <reference` directives, and `SPDX-License-Identifier` / `Copyright (c)` headers), `EMPTY_CATCH`, `LEFTOVER_TODO`.

## `bstack-mcp` Stdio Server (`packages/mcp`)

Run `bun run mcp` / `npm run mcp` (or `node packages/mcp/src/index.ts`), or pass `--with-mcp` to `bstack install` to wire `"butterfly-stack"` into Antigravity, Claude Code, Cursor, or Gemini CLI (automatically using `bun` or `node`, or an explicit `--runtime bun|node`). Exposed JSON-RPC 2.0 tools:
- `butterfly_repo_map`, `butterfly_diff_brief`, `butterfly_slop_scan`, `butterfly_git_why`, `butterfly_verify`, `butterfly_impact`, `butterfly_scope`, `butterfly_hypothesis_log`

## Cross-Agent Guardrail Hooks

`bstack hook <hook-name> --adapter <adapter>` normalizes incoming agent JSON payloads (from stdin or `--input`), runs the shared guardrail evaluator, and emits the harness-specific JSON response on stdout. Pass `--with-hooks` to `bstack install` / `bstack doctor` on `antigravity`, `claude`, or `cursor` to generate and inspect native hook configs automatically.

### Supported Hooks

1. **`careful-shell`** (`PreToolUse`):
   - `deny` for catastrophic commands (`rm -rf /`, `rm -rf ~`, `rm -rf *`, `mkfs.*`, `dd ... of=/dev/`, fork bombs).
   - `ask` for high-blast-radius commands (`rm -rf`, `Remove-Item -Recurse -Force`, `git push --force`/`-f`, `git reset --hard`, `git clean -f`, `DROP TABLE`/`DATABASE`, `TRUNCATE TABLE`, `chmod -R 777`).
   - `allow` otherwise.
2. **`secret-shield`** (`PreToolUse`):
   - Scans command lines and file edit/write arguments for AWS access keys, GitHub tokens, Stripe live keys, Slack tokens, and PEM private key headers (`deny` without echoing secrets).
3. **`loop-breaker`** (`PostToolUse` / `PreToolUse`):
   - Tracks a per-session rolling window (last 10 calls in `--state-file` or `os.tmpdir()/bstack-loop-breaker.json`).
   - Failure #2: emits `ATTACK_THE_PREMISE` warning; Failure #3+: emits `CIRCUIT_BREAKER_LOOP` (`[circuit-breaker]`); 5+ consecutive edits to the same file without verification emits `CONSECUTIVE_EDIT_CHURN`.
4. **`freeze-scope`** (`PreToolUse`):
   - Reads active `.butterfly/scope.json` (set via `bstack scope set ...`) and blocks (`deny`, `OUT_OF_FROZEN_SCOPE`) file write/edit calls targeting paths outside the allowlist (`[strict-scope]`).
5. **`model-router`** (`PreToolUse`):
   - Reads the current project's `.butterfly/config.json` (`agents.modelTiers` and `agents.models`) on `invoke_subagent` / `Agent` / `Task` calls and emits an `overwrite.Model` override on Antigravity so per-project subagent model settings take effect even with a global plugin install.

### Per-Repository Configuration (`.butterfly/config.json`)

Create `.butterfly/config.json` (generated with all sections by `bstack init` and inspectable via `bstack config`) to configure the full ButterflyStack in one file:
- `agents`: `modelTiers` (`"fast"`, `"balanced"`, `"reasoning"`, `"inherit"`) and `models` per harness (`antigravity`, `claude`, or per-agent overrides), applied at `bstack install` and runtime via `model-router`.
- `hooks`: `enabled` per hook (`secret-shield` cannot be disabled), `carefulShell` (`extraAskPatterns`, `extraDenyPatterns`), and `loopBreaker` (`attackPremiseAt`, `circuitBreakerAt`, `editChurnAt`, `historyWindow`).
- `slopScan`: `strict`, `ignorePaths`, `ignoreRules`, and `ignoreRulesByPath` (`SECRET_EXPOSED` and `MERGE_CONFLICT_MARKER` can never be suppressed).
- `verify`: `maxLines`, `timeoutMs`, and custom or overridden `gates` (`validate`, `typecheck`, `lint`, `test`, `build`).
- `diffBrief`: `largeDiffLines`, `broadFilesCount`, and `ignorePaths`.
- `impact`: `ignoreDirs` and `pathAliases` alongside `tsconfig.json` `compilerOptions.paths`.
- `worktree`: `branchPrefix` (default `"bstack/"`) and `baseDir`.
- `scope`: `defaultPaths` fallback allowlist when `.butterfly/scope.json` is not explicitly set (paths outside the workspace are ignored).

### Adapter Output Contracts

- `antigravity` (`agy`): `PreToolUse` emits `{ decision, reason }` (and `{ overwrite: { Model } }` for `model-router`); `PostToolUse` emits `{}` (recording `loop-breaker` state for the next turn); `PreInvocation` emits `{}` when clean or `{ injectSteps: [{ systemMessage: { systemMessage } }] }` when a loop warning is pending.
- `claude` (`claude-code`): `PreToolUse` emits `{ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision, permissionDecisionReason } }`; `PostToolUse` emits `{}` or `{ decision: "block", reason }`.
- `cursor`, `gemini`, `generic`: emits `{ decision, hook, rule, reason }`.
