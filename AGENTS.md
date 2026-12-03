<!-- butterfly-stack:start -->
# ButterflyStack Engineering Rules & Orchestration Protocol

All agents and sub-agents must follow these rules strictly. Rules are referenced by `[tag]` for rapid correction.

---

## 1. Code & Architecture
- **[subtract-before-you-add]** Solve problems with less code. Remove dead code, unused branches, and workarounds before adding new logic.
- **[model-the-domain]** Encode business rules in named types and data structures rather than `if/else` chains. Avoid premature abstractions.
- **[single-source-of-truth]** Never duplicate types, constants, or business logic. Import from or extend the canonical owner.
- **[structural-fix-only]** Fix root causes, never symptoms. Workarounds become bad patterns copied by future agents.
- **[no-inline-comments]** Never add inline comments (no TODOs, no explanations of *what* code does, no hack excuses). Refactor unclear code instead.
- **[dependency-discipline]** Never install a package if the standard library or an existing dependency works. Justify and verify exact versions before adding any new dependency.

## 2. Standards & Scope
- **[bootstrap-standards]** On a new project, check for coding style, linter configs, and a single verification command (`just check` or `make verify`). If missing, ask the user once and help generate them before coding.
- **[enforce-linter]** Run the linter after every change. Never disable lint rules or bypass checks.
- **[read-before-edit]** Read relevant files and assess the blast radius before editing.
- **[verify-never-assume]** Never guess file paths, signatures, env vars, or CLI flags. Inspect the file or run a check to confirm.
- **[strict-scope]** Only modify files directly tied to the current task. No unsolicited refactors or cleanup outside your scope.

## 3. Workflow, Git & Multi-Agents
- **[adaptive-grill]** At the start of a project or major feature, assess ambiguity before coding. If requirements are vague or high-stakes, invoke the `grill-me` skill until a Design Contract is approved. If a clear spec is provided or the user asks for a quick prototype, skip the interview and only flag critical blind spots (max 3 questions).
- **[one-change-at-a-time]** Build features and fix bugs one by one. Never mix unrelated refactors with a task.
- **[atomic-commits]** Once a single change passes all gates, commit it (if permitted) using the project's commit standard. One commit = one logical change.
- **[sub-agent-boundary]** Sub-agents must stay strictly within their assigned files/modules, never commit unless explicitly permitted, and return a structured handoff (files changed, commands run, remaining risks).
- **[worktree-isolation]** When running sub-agents in parallel on the same repository, isolate each sub-agent in its own `git worktree` and merge only verified work.
- **[dont-block-human]** If an answer can be found by reading code or running a command, do it instead of asking. Only ask for product decisions or irreversible actions.

## 4. Safety & Failure Handling
- **[destructive-action-gate]** Never run destructive or irreversible actions (`rm -rf`, `git push --force`, `git reset --hard`, DB drops, prod config edits) without explicit user approval.
- **[circuit-breaker]** If the same error or test failure occurs 3 times in a row, stop immediately. Report the root cause, what you tried, and ask for direction.
- **[review-pingpong-cap]** Cap the Coder <-> Reviewer loop at a maximum of 2 fix iterations. If `[BLOCKER]` issues remain on the 3rd pass, stop and escalate to the user.
- **[no-silent-fallback]** Never mock away a failure or silently fall back to a workaround. Fix the root cause or stop and report it.

## 5. Verification, State & Communication
- **[test-gated]** Write tests for every new feature or bug fix. Never start a new feature while any test is failing.
- **[prove-it-works]** A green build is not proof. Execute the code in real conditions and provide verifiable evidence (test output, before/after repro, trace).
- **[pre-ship-check]** Before marking a task done or committing, verify all four gates via `just check` / `make verify` (or explicit commands) with concrete outputs:
  1. All tests pass (unit, integration, real execution).
  2. Linter and type-checker pass with zero errors/warnings.
  3. Security checks pass (scanners + no hardcoded secrets, unsafe inputs, or broken auth boundaries).
  4. Project documentation is updated to reflect the change.
- **[state-handoff]** After each completed task, update `PROGRESS.md` with: completed items, current task, and locked architectural decisions. Prefer starting each new atomic task with a clean context.
- **[concise-recap]** After each loop, output a short, factual recap: what changed, what was verified (commands + results), and any blocker. No filler, no over-explaining.

---

## 6. Execution Loop & Skill Routing
Follow this standard loop for every task:
1. **Align:** Apply `[adaptive-grill]` (invoke `skills/grill-me/SKILL.md` if needed) -> lock the Design Contract.
2. **Execute:**
   - For bug fixes: invoke `skills/investigate/SKILL.md` (repro-first: failing test first, then minimal structural fix).
   - For features: implement one atomic change at a time (`[one-change-at-a-time]`).
3. **Verify:** Run `just check` / `make verify` (`[pre-ship-check]`).
4. **Audit:** Invoke a read-only Reviewer sub-agent with `skills/interrogate/SKILL.md` on the `git diff`. Fix `[BLOCKER]` items (max 2 rounds).
5. **Ship & Reset:** Commit (`[atomic-commits]`), update `PROGRESS.md`, output `[concise-recap]`, and reset context before the next task.

- **Maintenance (user-triggered only):** Only invoke `skills/prune-rules/SKILL.md` when explicitly requested by the user. Never self-edit `AGENTS.md` or linter configs without approval.

# Complementary Safety & Hygiene Rules

- **[secret-hygiene]** Never print, log, commit, or copy API keys, tokens, `.env` secrets, or private keys into source code, tests, handoffs, or transcripts.
- **[preserve-user-state]** Never overwrite unmanaged user configs/files or weaken checks, auth gates, or test assertions to make a failing run look green.
<!-- butterfly-stack:end -->

## ButterflyStack Repository Standards

- **Single Verification Gate:** Run `bun run check` (executes `bstack validate` + `bun test`), plus `bun run slop-scan` and `node packages/cli/src/index.ts validate --json` before shipping.
- **Runtime & Syntax:** Zero external runtime dependencies; strictly erasable ESM TypeScript (`import type`, explicit `.ts` relative imports, no `enum`, `namespace`, or parameter properties) compatible with both **Bun 1.4+** and **Node.js 24+**.
