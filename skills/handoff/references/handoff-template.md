# Butterfly Handoff Template

Write to `.butterfly/handoff.md` when transferring or pausing work.

```markdown
# Session Handoff

- **Goal:** <1-2 sentences describing target outcome and acceptance criteria>
- **Current Track:** <investigate | plan-change | implement | interrogate | prove-it>
- **Last Updated:** <ISO timestamp>

## Verified Facts (Observed)
- `path/to/file.ts#L10-L35` — <what was directly observed>

## Disproved Hypotheses / Dead Ends
- <what was tried and ruled out, so it is not repeated>

## Touched Files & Workspace State
- `git status` / `bstack diff-brief` summary

## Verification Status (After Last Edit)
- [ ] `<command>` — <pass/fail + exact scope, or NOT RUN YET>

## Next Concrete Step
1. <Exact next action to execute first on resume>
```
