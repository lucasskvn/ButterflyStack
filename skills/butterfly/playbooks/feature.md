# Feature Playbook

1. **Align (`[adaptive-grill]`):** Run `grill-me` for vague or high-stakes requests to lock a Design Contract; for clear specs or prototypes, flag <= 3 blind spots.
2. **Design (if non-trivial):** Run `architect` to compare 2–3 module/interface options and `statechart` if stateful transitions or race conditions exist.
3. **Plan & Execute (`[one-change-at-a-time]`):** Break into atomic steps (`plan-change`) and implement checkpoint-by-checkpoint (`implement`) with alongside tests.
4. **Verify (`[pre-ship-check]`):** Run the project check gate, `bstack slop-scan`, and live execution (`prove-it`).
5. **Audit & Ship:** Run read-only `interrogate` (max 2 fix rounds under `[review-pingpong-cap]`), clean structural slop (`deslop`), and update `PROGRESS.md`.
