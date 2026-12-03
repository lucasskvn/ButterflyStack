---
name: grill-me
description: >-
  Assesses requirement ambiguity and interviews the user branch-by-branch with recommended defaults until a clear Design Contract is approved. Use at the start of a project or major feature when requirements are vague or high-stakes (`[adaptive-grill]`).
license: MIT
metadata:
  version: "0.1.0"
  category: alignment
---

# Grill Me

Resolve design ambiguity up front before writing code, without blocking the user on questions the codebase can answer.

## When to Use / When Not to Use

- **Use when:**
  - Starting a new project, major feature, or schema/architecture change with open design decisions (`[adaptive-grill]`).
- **Do not use when:**
  - A clear, unambiguous specification was provided or the user asked for a quick prototype (skip the interview and flag at most 3 critical blind spots).
  - The answer already exists in the codebase or via a read-only command (`[dont-block-human]`).

## Non-Negotiable Rules

1. **Explore before asking.** Read relevant files and run read-only lookups first (`[dont-block-human]`, `[read-before-edit]`).
2. **Adaptive depth.** If the spec is clear or prototyping was requested, skip the full interview and surface only up to 3 critical blind spots.
3. **One decision branch at a time.** Present concrete tradeoffs with a recommended default instead of open-ended walls of questions.
4. **Lock a Design Contract.** Do not start editing until scope, non-goals, interfaces, and verification gates are agreed.

## Workflow

### Step 1: Assess Ambiguity and Stakes
Inspect the repo (`bstack repo-map` + impacted files) and classify the request:
- **Clear / Prototype:** Note <= 3 blind spots and proceed directly to `plan-change` or `implement`.
- **Vague / High-Stakes:** Proceed to Step 2.

### Step 2: Interview Branch by Branch
Walk down the decision tree (data model, API/CLI contracts, error handling, backward compatibility, security, verification) asking concise questions with a recommended option first.

### Step 3: Lock the Design Contract
Summarize the agreed decisions using [design-contract-template.md](./references/design-contract-template.md) and confirm approval before moving to `plan-change` / `implement`.

## Verification / Done Criteria

- [ ] Codebase facts were checked read-only before asking the user any question.
- [ ] All ambiguous product or architectural branches are resolved and documented in a Design Contract.
- [ ] Non-goals and exact verification commands are explicit.

## Playbooks & References

- [design-contract-template.md](./references/design-contract-template.md) — Compact Design Contract structure to lock before implementation.
