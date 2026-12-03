# Bug Fix Playbook

1. **Repro-first (`[test-gated]`):** Run the failing command via `bstack trace-fail -- <cmd>` or write a failing reproduction test before touching production code.
2. **Trace read-only:** Inspect callers, recent commits (`bstack git-why`), and inputs; log hypotheses in `investigate`.
3. **Attempt 1 (Minimal structural fix):** Fix the confirmed root cause (`[structural-fix-only]`) and re-run the reproduction.
4. **Attempt 2 (*Attack the Premise*):** If Attempt 1 fails with the same error, STOP patching. Write down the shared unverified assumption and run a direct experiment to falsify it before editing again.
5. **Attempt 3 (`[circuit-breaker]`):** If the same failure occurs 3 times in a row, stop immediately, revert failed probes, report root cause and attempts, and ask the user for direction.
6. **Prove & Audit:** Run `[pre-ship-check]` (`prove-it`) and read-only `interrogate`.
