[← Back to README](../README.md)

# Installation Guide

ButterflyStack runs directly on **Bun 1.4+** or **Node.js 24+** with **zero external runtime dependencies** and compiles cleanly into Antigravity, Claude Code, Cursor, Codex, and Gemini CLI.

## Prerequisites

- **Runtime:** [Bun 1.4+](https://bun.sh) (`bun packages/cli/src/index.ts ...`) or [Node.js 24+](https://nodejs.org) (`node packages/cli/src/index.ts ...`)
- **Git:** Required for diff, blast-radius, worktree, and `git-why` inspection tools

## Clone & Verify Repository

```bash
git clone https://github.com/lucasskvn/ButterflyStack.git
cd ButterflyStack

# Run the single verification gate (validate + trigger evals + test suite)
# Works with either Bun 1.4+ or Node.js 24+:
bun run check
# or:
npm run check
```

## Install Into Your AI Coding Harness

Run `bstack install` from inside the `ButterflyStack` repository using either `bun` or `node` (pass `--dest <path>` to target another workspace directory for `--scope project`). By default (`--runtime auto`), `--with-hooks` and `--with-mcp` automatically wire whichever runtime (`bun` or `node`) invoked the installer (falling back to the other if only one is on `PATH`), or you can pin one explicitly with `--runtime bun` or `--runtime node`.

### Antigravity (`antigravity` / `agy`)

**Global plugin bundle** (recommended — installs skills, agents, always-on rules, hooks, and `bstack-mcp` into `~/.gemini/config/plugins/butterfly-stack/`; on Windows, bundled `skills/` automatically install as standalone managed copies so Antigravity's plugin scanner discovers all 15 skills cleanly):

```bash
# With Bun 1.4+
bun packages/cli/src/index.ts install --target antigravity --scope global --with-hooks --with-mcp

# Or with Node.js 24+ (no Bun required)
node packages/cli/src/index.ts install --target antigravity --scope global --with-hooks --with-mcp
```

*Package distribution (`bunx` / `npx` ready):* Once published to npm, `bstack` and `bstack-mcp` can also be invoked without cloning (`bunx --package butterfly-stack bstack ...` or `npx --package butterfly-stack bstack ...`).

**Project workspace install:**

```bash
bun packages/cli/src/index.ts install --target antigravity --scope project --dest /path/to/your-repo --with-hooks --with-mcp
```

### Claude Code (`claude` / `claude-code`)

```bash
# Current project / specific repo
bun packages/cli/src/index.ts install --target claude --scope project --dest /path/to/your-repo --with-hooks --with-mcp

# Global (~/.claude/)
bun packages/cli/src/index.ts install --target claude --scope global --with-hooks --with-mcp
```

### Cursor (`cursor`)

```bash
# Project (.cursor/)
bun packages/cli/src/index.ts install --target cursor --scope project --dest /path/to/your-repo --with-hooks --with-mcp

# Global (~/.cursor/)
bun packages/cli/src/index.ts install --target cursor --scope global --with-hooks --with-mcp
```

### Codex (`codex`)

```bash
# Project (.agents/skills/ + AGENTS.md managed block)
bun packages/cli/src/index.ts install --target codex --scope project --dest /path/to/your-repo

# Global (~/.agents/skills/ + ~/.codex/AGENTS.md)
bun packages/cli/src/index.ts install --target codex --scope global
```

### Gemini CLI (`gemini` / `gemini-cli`)

```bash
# Project (.gemini/skills/ + GEMINI.md + .gemini/settings.json)
bun packages/cli/src/index.ts install --target gemini --scope project --dest /path/to/your-repo --with-mcp

# Global (~/.gemini/)
bun packages/cli/src/index.ts install --target gemini --scope global --with-mcp
```

### Multi-Target Install

Pass a comma-separated list or `all`:

```bash
bun packages/cli/src/index.ts install --target antigravity,claude,cursor --scope project --dest /path/to/your-repo --with-hooks --with-mcp
```

## Installer Flags Reference

| Flag | Default | Description |
| :--- | :--- | :--- |
| `--target <list>` | Required | Adapter(s): `antigravity`, `claude`, `cursor`, `codex`, `gemini`, or `all` |
| `--scope <scope>` | `project` | Install at `project` root or user `global` home directory |
| `--mode <mode>` | `link` | Symlink/junction (`link`) or standalone managed copy (`copy`) |
| `--profile <profile>` | `core` | Content profile (`core` or `full`) |
| `--runtime <runtime>` | `auto` | Runtime wired into hooks & MCP configs: `auto` (detect active/available `bun` or `node`), `bun`, or `node` |
| `--dest <path>` | `cwd` / `$HOME` | Override destination root directory |
| `--with-hooks` | `false` | Wire `careful-shell`, `secret-shield`, `loop-breaker`, `freeze-scope`, and `model-router` (`antigravity`, `claude`, `cursor`) |
| `--with-mcp` | `false` | Wire `butterfly-stack` MCP stdio server (`antigravity`, `claude`, `cursor`, `gemini`) |
| `--fix` | `false` | Used with `doctor`: automatically refreshes drifted copies or repairs missing hooks/MCP entries |
| `--dry-run` | `false` | Preview planned actions without writing files |
| `--json` | `false` | Emit machine-readable JSON output |

## Bootstrap a Project, Verify Health & Safe Uninstall

Bootstrap `AGENTS.md`, `PROGRESS.md`, and `.butterfly/config.json` in a new repository:

```bash
bun packages/cli/src/index.ts init --cwd /path/to/your-repo
```

Check that all installed skills, agents, rules, hooks, and MCP entries are healthy (add `--fix` to automatically refresh drifted copies or missing wiring):

```bash
bun packages/cli/src/index.ts doctor --target antigravity --scope global --with-hooks --with-mcp
bun packages/cli/src/index.ts doctor --target antigravity --scope global --with-hooks --with-mcp --fix
```

Safely remove only ButterflyStack-managed files, blocks, hooks, and MCP entries (preserves your existing rules, settings, hooks, and other MCP servers):

```bash
bun packages/cli/src/index.ts uninstall --target antigravity --scope global
```

See also: [Agent Compatibility](./agent-compatibility.md) · [Usage Guide](./usage.md) · [Tools & Hooks](./tools-and-hooks.md)
