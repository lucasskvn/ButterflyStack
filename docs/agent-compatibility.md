# Agent Compatibility Guide

ButterflyStack compiles canonical principles, skills, and agents into each harness's native layout.

## Exact Target Paths

| Adapter | Scope | Skills Path | Agents Path | Rules & Hooks Paths |
| :--- | :--- | :--- | :--- | :--- |
| `antigravity` (`agy`) | `project` | `.agents/skills/<skill>` | — | `AGENTS.md` (managed block), `.agents/hooks.json` (`--with-hooks`) |
| `antigravity` (`agy`) | `global` | `~/.gemini/config/plugins/butterfly-stack/skills/<skill>` | `~/.gemini/config/plugins/butterfly-stack/agents/<agent>.md` | `~/.gemini/config/plugins/butterfly-stack/rules/AGENTS.md` + `plugin.json` + `assets/logo.svg` (+ `hooks.json` with `--with-hooks`) |
| `claude` (`claude-code`) | `project` | `.claude/skills/<skill>` | `.claude/agents/<agent>.md` | `CLAUDE.md` (managed block), `.claude/settings.json` (`--with-hooks`) |
| `claude` (`claude-code`) | `global` | `~/.claude/skills/<skill>` | `~/.claude/agents/<agent>.md` | `~/.claude/CLAUDE.md` (managed block), `~/.claude/settings.json` (`--with-hooks`) |
| `cursor` | `project` | `.cursor/skills/<skill>` | — | `.cursor/rules/butterfly-core.mdc`, `.cursor/hooks.json` (`--with-hooks`) |
| `cursor` | `global` | `~/.cursor/skills/<skill>` | — | `~/.cursor/rules/butterfly-core.mdc`, `~/.cursor/hooks.json` (`--with-hooks`) |
| `codex` | `project` | `.agents/skills/<skill>` | — | `AGENTS.md` (managed block) |
| `codex` | `global` | `~/.agents/skills/<skill>` | — | `~/.codex/AGENTS.md` (managed block) |
| `gemini` (`gemini-cli`) | `project` | `.gemini/skills/<skill>` | — | `GEMINI.md` (managed block) |
| `gemini` (`gemini-cli`) | `global` | `~/.gemini/skills/<skill>` | — | `~/.gemini/GEMINI.md` (managed block) |

## Platform Notes & Quirks

- **Antigravity Global Plugin Bundle:** Emits only Antigravity's allowed top-level `plugin.json` keys (`name`, `displayName`, `version`, `description`, `author`, `repository`, `logo`, `suggestedPrompts`). Never touches `~/.gemini/config/config.json`.
- **Cursor `.mdc` Rules:** Generates `.cursor/rules/butterfly-core.mdc` with `alwaysApply: true` frontmatter and a trailing `<!-- butterfly-stack:managed -->` ownership marker so `uninstall` removes only ButterflyStack-managed files.
- **Non-Destructive Hook Wiring (`--with-hooks`):** Merges `butterfly-*` / `bstack` hook commands into existing `hooks.json` or `.claude/settings.json` without clobbering user settings or custom hooks, and strips only ButterflyStack entries on `uninstall`.
- **Windows Junctions (`--mode link`):** Directory skills are linked using NTFS junctions (`type: "junction"`), which do not require Administrator privileges or Windows Developer Mode. If the environment blocks directory junctions with `EPERM` (e.g., restricted sandboxes or locked-down Windows policies), `bstack` automatically falls back to a tracked managed copy. Single agent files attempt a file symlink and fall back to a marked copy if Windows returns `EPERM`.
- **Standalone Installs (`--mode copy`):** Copies all files and writes `.butterfly-managed.json` markers so `doctor` and `uninstall` track ownership cleanly without symlinks.
