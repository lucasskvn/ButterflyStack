# Contributing to ButterflyStack

Thank you for helping improve **ButterflyStack**! Follow these guidelines so skills, adapters, tools, and hooks stay portable, dependency-free, and fast across Bun, Node.js, Windows, macOS, and Linux.

## Prerequisites

- **Runtime:** [Bun 1.4+](https://bun.sh) and/or [Node.js 24+](https://nodejs.org)
- **Git:** Required for diff, blast-radius, worktree, and `git-why` workflows

Verify your local setup first:

```bash
bun run check
# or with Node.js 24+:
npm run check
```

## Coding & Architecture Standards

ButterflyStack practices the same engineering protocol defined in [`principles/core.md`](./principles/core.md):

1. **Zero external runtime dependencies (`[dependency-discipline]`):** Use only built-in Node (`node:*`) and standard TypeScript/JavaScript APIs in `packages/`.
2. **Strictly erasable ESM TypeScript:** Code must execute directly under both **Bun 1.4+** and **Node.js 24+** (`import type` for type-only imports, explicit `.ts` relative extensions, no `enum`, no `namespace`, no parameter properties).
3. **Zero inline comments (`[no-inline-comments]`):** Refactor unclear logic into well-named functions instead of leaving inline comments or `TODO`s (`node packages/cli/src/index.ts slop-scan --strict` enforces this).
4. **Minimal & DRY (`[subtract-before-you-add]`, `[single-source-of-truth]`):** Keep diffs scoped (`[strict-scope]`) and consolidate shared logic rather than duplicating helpers or adding speculative abstractions.
5. **Respect token & line budgets:**
   - `principles/core.md` must stay plain Markdown `<= 6,000` bytes (LF-normalized).
   - Each `skills/<name>/SKILL.md` must stay `<= 250` lines with portable `agentskills.io` frontmatter (`name`, `description`, `license`, `compatibility`, `metadata`).

## Adding or Updating Skills and Agents

See [Authoring Skills](./docs/authoring-skills.md) for the full schema checklist:

1. Scaffold cleanly:
   ```bash
   bun packages/cli/src/index.ts new skill <kebab-name> --category <category>
   # or
   bun packages/cli/src/index.ts new agent <kebab-name>
   ```
2. Add or update trigger test cases in `evals/trigger-tests/triggers.json` so `bstack eval-triggers` covers the new skill without keyword overlap regressions.
3. Update relevant documentation under [`docs/`](./docs/skills-and-agents.md).

## Required Verification Before Opening a PR

Run all four checks after your final edit and include the results in your pull request:

```bash
bun run check
npm run check
node packages/cli/src/index.ts slop-scan --strict
npm pack --dry-run
```

## Commit & Pull Request Guidelines

- **Atomic commits:** One logical change per commit using Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).
- **Tests required (`[test-gated]`):** Bug fixes should start with a failing test/repro; new CLI flags, tools, hooks, or adapter behaviors need automated tests under `evals/`.
- **Clean tree:** Never commit secrets, personal filesystem paths, or ephemeral `.butterfly/*` state files (only `.butterfly/config.json` is tracked).

By contributing, you agree that your contributions will be licensed under the [MIT License](./LICENSE).
