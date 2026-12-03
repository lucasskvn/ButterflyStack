[← Back to README](../README.md)

# Skills, Agents & Tagged Principles

All canonical rules, skills, and subagent definitions live in one place, validated against strict byte/line budgets (`bstack validate` and `bstack stats`), and adapt cleanly across harnesses.

## 15 Portable Skills

Every skill follows the [`agentskills.io`](https://agentskills.io) `SKILL.md` specification (`<= 250` lines), placing heavy tables and playbooks under `playbooks/` or `references/` for progressive disclosure.

### Router & Alignment

| Skill | Category | Purpose | Auxiliary Files |
| :--- | :--- | :--- | :--- |
| [`butterfly`](../skills/butterfly/SKILL.md) | `router` | Classifies engineering requests and routes into the 5-stage execution loop and task playbooks | `playbooks/` (`bug-fix.md`, `feature.md`, `refactor.md`, `perf.md`), `references/routing-matrix.md` |
| [`grill-me`](../skills/grill-me/SKILL.md) | `alignment` | Assesses ambiguity (`[adaptive-grill]`) and interviews branch-by-branch to lock a Design Contract | `references/contract-template.md` |

### Core Engineering Lifecycle

| Skill | Category | Purpose | Auxiliary Files |
| :--- | :--- | :--- | :--- |
| [`investigate`](../skills/investigate/SKILL.md) | `lifecycle` | Reproduces bugs first with failing tests, logs hypotheses, and applies Attempt-2 *Attack the Premise* | `references/root-cause-checklist.md` |
| [`plan-change`](../skills/plan-change/SKILL.md) | `lifecycle` | Maps impacted modules, surfaces assumptions, and locks acceptance criteria before editing | — |
| [`implement`](../skills/implement/SKILL.md) | `lifecycle` | Executes a locked plan in small, verifiable checkpoints alongside tests | — |
| [`deslop`](../skills/deslop/SKILL.md) | `cleanup` | Strips syntactic leftovers (`slop-scan`) and structural over-engineering via the Laziness Protocol | — |
| [`prove-it`](../skills/prove-it/SKILL.md) | `verification` | Verifies behavior end-to-end after the final edit using real commands and edge-case probes | — |
| [`interrogate`](../skills/interrogate/SKILL.md) | `review` | Adversarial read-only `git diff` review enforcing the Proven-Findings Bar (`[BLOCKER]`) & `[review-pingpong-cap]` | `references/review-rubric.md`, `security-checklist.md` |

### Comprehension & Architecture Design

| Skill | Category | Purpose | Auxiliary Files |
| :--- | :--- | :--- | :--- |
| [`comprehend`](../skills/comprehend/SKILL.md) | `comprehension` | Explains execution (`how`), git rationale (`why`), or system mental models (`teach`) read-only | — |
| [`architect`](../skills/architect/SKILL.md) | `design` | Compares 2–3 concrete module/API shapes, failure modes, and tradeoffs before coding | `references/decision-matrix.md` |
| [`statechart`](../skills/statechart/SKILL.md) | `design` | Models stateful workflows, retries, parsers, and UI states as transition tables + Mermaid `stateDiagram-v2` | — |

### Multi-Agent Orchestration

| Skill | Category | Purpose | Auxiliary Files |
| :--- | :--- | :--- | :--- |
| [`arena`](../skills/arena/SKILL.md) | `multi-agent` | Runs competing implementations in isolated git worktrees, scores read-only, and synthesizes the winner | — |
| [`swarm-slice`](../skills/swarm-slice/SKILL.md) | `multi-agent` | Splits multi-module tasks into disjoint file scopes across parallel worktrees and merges verified slices | — |

### Workflow & Maintenance

| Skill | Category | Purpose | Auxiliary Files |
| :--- | :--- | :--- | :--- |
| [`handoff`](../skills/handoff/SKILL.md) | `workflow` | Updates `PROGRESS.md` (`[state-handoff]`) and serializes/resumes `.butterfly/handoff.md` across context resets | `references/handoff-template.md` |
| [`prune-rules`](../skills/prune-rules/SKILL.md) | `maintenance` | User-triggered audit of rules, skills, and token budgets for duplication or bloat | — |

## 4 Specialist Agents

Each agent carries a portable `modelTier` (`fast`, `balanced`, `reasoning`, or `inherit`) compiled per target harness by `bstack install`:
- `fast` -> Antigravity `Model "flash"` / Claude `haiku`
- `reasoning` -> Antigravity `Model "pro"` / Claude `opus`
- `balanced` -> Antigravity parent default (`inherit`) / Claude `sonnet`
- `inherit` -> inherit caller model

Projects bootstrapped with `bstack init` get `.butterfly/config.json` with editable `agents.modelTiers` (`{ "researcher": "reasoning" }`) and `agents.models` (per-agent or per-tier target mappings for `antigravity` and `claude`), applied by `bstack install` and enforced at runtime by the `model-router` hook.

| Agent | Mode | Model Tier | Role | Source |
| :--- | :--- | :--- | :--- | :--- |
| `researcher` | `read-only` | `fast` | Call-path tracer, git-history investigator, and grounded fact finder | [`agents/researcher.md`](../agents/researcher.md) |
| `architect` | `read-only` | `reasoning` | First-principles subsystem & interface options comparator | [`agents/architect.md`](../agents/architect.md) |
| `reviewer` | `read-only` | `reasoning` | Adversarial diff, edge-case, architecture, and security auditor (`[BLOCKER]` Proven-Findings Bar) | [`agents/reviewer.md`](../agents/reviewer.md) |
| `verifier` | `verification` | `fast` | Fresh-eyes gate runner executing real tests & edge-case checks without editing logic | [`agents/verifier.md`](../agents/verifier.md) |

## Tagged Engineering Principles

Canonical always-on rules live in [`principles/core.md`](../principles/core.md) (`5,759 / 6,000` bytes) and [`principles/safety.md`](../principles/safety.md) (`354` bytes). Key rule tags enforced across rules, hooks, and skills include:

- **Code & Architecture:** `[subtract-before-you-add]`, `[model-the-domain]`, `[single-source-of-truth]`, `[structural-fix-only]`, `[no-inline-comments]`, `[dependency-discipline]`
- **Standards & Scope:** `[bootstrap-standards]`, `[enforce-linter]`, `[read-before-edit]`, `[verify-never-assume]`, `[strict-scope]`
- **Workflow & Subagents:** `[adaptive-grill]`, `[one-change-at-a-time]`, `[atomic-commits]`, `[sub-agent-boundary]`, `[worktree-isolation]`, `[dont-block-human]`
- **Safety & Failure Handling:** `[destructive-action-gate]`, `[circuit-breaker]`, `[review-pingpong-cap]`, `[no-silent-fallback]`, `[secret-hygiene]`, `[preserve-user-state]`
- **Verification & State:** `[test-gated]`, `[prove-it-works]`, `[pre-ship-check]`, `[state-handoff]`, `[concise-recap]`

See also: [Usage Guide](./usage.md) · [Tools & Hooks](./tools-and-hooks.md) · [Authoring Skills](./authoring-skills.md)
