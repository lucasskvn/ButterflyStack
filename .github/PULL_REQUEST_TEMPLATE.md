## What Changed

- 

## Why

- 

## Verification

Run the required checks locally and paste concrete results:

- [ ] `bun run check` (`validate` + `eval-triggers` + `bun test`)
- [ ] `bun run slop-scan -- --strict` (`0 error(s), 0 warning(s)`)
- [ ] `node packages/cli/src/index.ts validate --json` (`"ok": true`)
- [ ] `npm pack --dry-run` (no unintended files bundled)

## Docs & Changelog

- [ ] Updated relevant `docs/` files if CLI flags, hooks, skills, or adapters changed
- [ ] Updated `CHANGELOG.md` under `[Unreleased]`
