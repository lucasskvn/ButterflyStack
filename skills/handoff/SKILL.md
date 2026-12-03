---
name: handoff
description: >-
  Updates PROGRESS.md after completed tasks (`[state-handoff]`) and serializes or resumes mid-task session state in .butterfly/handoff.md across agents or context resets. Use when finishing an atomic task, switching agents, or pausing work.
license: MIT
metadata:
  version: "0.1.0"
  category: workflow
---

# Handoff

Preserve verified state and architectural decisions across atomic tasks (`PROGRESS.md`) and across agent switches (`.butterfly/handoff.md`).

## When to Use / When Not to Use

- **Use when:**
  - Completing an atomic task and updating `PROGRESS.md` before resetting context (`[state-handoff]`).
  - Switching between agents (Antigravity, Claude Code, Cursor, Codex, Gemini CLI) or compacting long mid-task sessions.
  - Resuming work where `PROGRESS.md` or `.butterfly/handoff.md` exists.
- **Do not use when:**
  - Mid-step inside a tiny single-turn fix with nothing left to transfer.

## Non-Negotiable Rules

1. **Facts over prose (`[verify-never-assume]`).** Only record file paths, line numbers, symbols, and command results directly observed.
2. **Preserve disproved leads.** Explicitly list failed hypotheses or dead ends so the next agent does not repeat them.
3. **Record exact verification state (`[pre-ship-check]`).** State clearly which checks ran *after* the last edit and which did not.
4. **Never write secrets (`[secret-hygiene]`).** Never include tokens, credentials, or `.env` values in `PROGRESS.md` or `.butterfly/handoff.md`.
5. **Re-verify on resume.** Treat handoff notes as pointers and re-verify critical files and `git status` before editing.

## Workflow

### Mode A: Post-Task State Handoff (`PROGRESS.md`)
1. After `[pre-ship-check]` and audit pass, update `PROGRESS.md` with: completed items, current/next task, and locked architectural decisions.
2. Output `[concise-recap]` and start the next atomic task with a clean context.

### Mode B: Mid-Task Cross-Agent Handoff (`.butterfly/handoff.md`)
1. Run `bstack diff-brief` (if in a git repo) to capture modified files.
2. Write `.butterfly/handoff.md` following [handoff-template.md](./references/handoff-template.md).
3. On resume, read `PROGRESS.md` and `.butterfly/handoff.md`, verify `git status`, and continue from the next concrete step.

## Verification / Done Criteria

- [ ] `PROGRESS.md` (or `.butterfly/handoff.md`) reflects verified facts, verification status, and exact next task.
- [ ] Zero secrets or unverified assumptions are stated as facts.

## Playbooks & References

- [handoff-template.md](./references/handoff-template.md) — Structured template for `.butterfly/handoff.md`.
