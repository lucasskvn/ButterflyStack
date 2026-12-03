---
name: comprehend
description: >-
  Explains how code executes (`how`), why design choices exist via git history (`why`), or teaches a system/fix with clear mental models and diagrams (`teach`), strictly read-only. Use when exploring unfamiliar codebases or learning why invariants exist before changing them.
license: MIT
metadata:
  version: "0.1.0"
  category: comprehension
---

# Comprehend

Build an accurate, read-only mental model of *how* code runs, *why* it was designed that way, and *how* to explain it clearly.

## When to Use / When Not to Use

- **Use when:**
  - Asking "how does X work?", "why was Y written like this?", or "teach me how this subsystem/fix works".
  - Tracing unfamiliar modules before planning an invasive change (`[read-before-edit]`).
- **Do not use when:**
  - Editing source code or fixing a bug (switch to `investigate` or `implement` after comprehension).

## Non-Negotiable Rules

1. **Strictly read-only.** Never modify tracked files while running comprehension.
2. **Trace real paths (`[verify-never-assume]`).** Cite exact `file:line` references and symbol names directly read; mark any inference as inferred.
3. **Use `bstack git-why` for history.** Check commit messages and line history before declaring legacy code "unused" or "accidental".
4. **Match the mode (`how` / `why` / `teach`).** Answer with execution traces for `how`, commit/design rationale for `why`, and layered explanations + Mermaid diagrams for `teach`.

## Workflow

### Step 1: Select Mode & Entry Point
Run `bstack repo-map` if unfamiliar with the repo, then locate the entry file or symbol (`rg -n`).

### Step 2: Gather Grounded Evidence
- **`how`:** Follow inputs -> transformations -> side effects across callers and callees.
- **`why`:** Run `bstack git-why <file> [--line <start:end>]` and inspect related tests or docs for preserved invariants.
- **`teach`:** Identify the core abstractions, data flow, and edge cases, then structure a progressive explanation with a concise Mermaid `flowchart` or `sequenceDiagram`.

### Step 3: Present Mental Model & Open Questions
Deliver a structured summary citing `file:line` and explicitly listing any unread paths or unverified assumptions.

## Verification / Done Criteria

- [ ] Zero files modified during comprehension.
- [ ] Every file path, symbol, commit SHA, and behavior cited was directly observed.
- [ ] Unchecked areas or remaining unknowns are explicitly noted.
