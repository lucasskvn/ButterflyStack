# Authoring Skills in ButterflyStack

All ButterflyStack skills adhere to the portable [`agentskills.io`](https://agentskills.io) `SKILL.md` format and are checked automatically by `bstack validate`.

## Directory Structure

```text
skills/<skill-name>/
├── SKILL.md           # Required: portable frontmatter + concise gated workflow (<= 250 lines)
├── playbooks/         # Optional: task-specific execution procedures
├── references/        # Optional: rubrics, tables, checklists, templates
└── scripts/           # Optional: deterministic helper scripts
```

## Frontmatter Rules

Only use portable top-level YAML frontmatter keys:

- `name` (required): lowercase kebab-case (`^[a-z0-9]+(?:-[a-z0-9]+)*$`), `<= 64` chars, exact match to the folder name and `butterfly.manifest.json`.
- `description` (required): third-person explanation of *what* the skill does and *when* to trigger it, `<= 1024` chars.
- `license` (optional): e.g., `MIT`.
- `compatibility` (optional): environment prerequisites if any.
- `metadata` (optional): nested string map (e.g., `version`, `category`).

Avoid harness-specific keys inside canonical `SKILL.md` (`allowed-tools` triggers a portability warning; unknown keys fail validation).

## Required Sections & Budgets

- `SKILL.md` body must stay `<= 250` lines. Move large checklists, matrices, and templates into `references/` or `playbooks/` and link to them with relative paths (e.g., `[routing-matrix.md](./references/routing-matrix.md)`).
- Every `SKILL.md` must include `##` sections starting with:
  1. `When to Use`
  2. `Non-Negotiable Rules`
  3. `Workflow`
  4. `Verification`
- All relative links in `SKILL.md`, `agents/*.md`, and `principles/*.md` must resolve to existing files on disk.

## Checklist for Adding a New Skill

1. Create `skills/<skill-name>/SKILL.md` and any supporting `references/` or `playbooks/`.
2. Register the skill in `butterfly.manifest.json` under `skills`.
3. Run `bun run validate` and `bun test`.
