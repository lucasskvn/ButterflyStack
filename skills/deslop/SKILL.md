---
name: deslop
description: >-
  Strips syntactic leftovers (`bstack slop-scan`) and structural AI over-engineering via the Laziness Protocol (`[subtract-before-you-add]`) from a diff before verification. Use after implementation and before final proof or opening a pull request.
license: MIT
metadata:
  version: "0.2.0"
  category: cleanup
---

# Deslop

Remove both syntactic leftovers and unnecessary structural abstractions from the current diff without changing intended behavior.

## When to Use / When Not to Use

- **Use when:**
  - Polishing a working branch or diff before `prove-it` and commit/PR.
- **Do not use when:**
  - Still actively debugging (keep probes until `investigate` finishes) or refactoring unrelated files outside the current diff.

## Non-Negotiable Rules

1. **Deterministic scan first.** Run `bstack slop-scan` and `bstack diff-brief` before editing.
2. **Enforce `[no-inline-comments]`.** Strip all inline comments in touched code (only SPDX/license headers and shebangs are exempt). Refactor unclear code instead of explaining it in comments.
3. **Apply Laziness Protocol (`[subtract-before-you-add]`).** Challenge every new file, single-caller helper, pass-through wrapper, or unnecessary option added in the diff; inline or delete it if it does not carry clear weight.
4. **Stay inside the current diff.** Clean only files touched for the active task (`[strict-scope]`).
5. **Re-verify after cleanup.** Any cleanup edit requires re-running verification (`[prove-it-works]`).

## Workflow

### Step 1: Pass 1 — Deterministic Scan
Run `bstack slop-scan` and `bstack diff-brief`. Fix every `SECRET_EXPOSED`, `MERGE_CONFLICT_MARKER`, `DEBUG_LOG`, `TYPE_OR_LINT_SUPPRESSION`, `INLINE_COMMENT`, `EMPTY_CATCH`, and `LEFTOVER_TODO`.

### Step 2: Pass 2 — Structural / Laziness Protocol Audit
Inspect `git diff`:
- Inline single-use wrappers and trivial helpers that only obscure control flow.
- Remove unused exports, dead branches, and speculative config knobs.
- Consolidate duplicated logic into one canonical owner (`[single-source-of-truth]`).

### Step 3: Re-Scan and Summarize
Re-run `bstack slop-scan` and the project check gate, then draft a concise PR brief (*What changed*, *Why*, *Verified commands*).

## Verification / Done Criteria

- [ ] `bstack slop-scan` reports zero unintended errors or warnings.
- [ ] Every new abstraction in `git diff` has multiple callers or a clear structural necessity.
- [ ] Full check gate passes after cleanup edits.
