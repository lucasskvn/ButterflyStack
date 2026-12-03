# Interrogate Review Rubric

## Proven-Findings Bar

- Every `[BLOCKER]` correctness claim MUST show either:
  1. An observed failing command/input/test reproduction, OR
  2. An exact traced execution path (`caller file:line` -> `callee file:line` -> broken invariant).
- Speculative "this could maybe fail if..." remarks with no traced path must be discarded or moved to `Skip`.

## Severity Tiers

| Tier | Criteria | Action Required |
| :--- | :--- | :--- |
| **`[BLOCKER]`** | Proven correctness bug, crash, data corruption/loss, security vulnerability, broken contract, exposed secret, silent fallback (`[no-silent-fallback]`), or failing `[pre-ship-check]` gate | Blocks merge/ship; fix (max 2 rounds under `[review-pingpong-cap]`) |
| **Should Fix** | Edge-case gap, missing test (`[test-gated]`), duplication (`[single-source-of-truth]`), or `[no-inline-comments]` violation | Fix before ship unless explicitly deferred |
| **Skip** | Pure style preference with negligible impact | Optional; do not block |

## Security & Protocol Checklist

- **Inputs & Paths:** Unvalidated external input, command injection (`shell: true` with user args), path traversal.
- **Secrets:** Hardcoded tokens/keys or sensitive values leaked into logs/errors (`[secret-hygiene]`).
- **Architecture & Hygiene:** Dead code (`[subtract-before-you-add]`), duplicated logic (`[single-source-of-truth]`), inline comments (`[no-inline-comments]`), swallowed errors (`[no-silent-fallback]`).
- **Verification:** Real execution evidence (`[prove-it-works]`) and updated docs (`[pre-ship-check]`).

## Output Template

- **Round:** `1` | `2` | `3 (escalate if [BLOCKER] remains)`
- **Verdict:** `APPROVE` | `APPROVE WITH NOTES` | `CHANGES REQUESTED`
- **Diff Summary:** Files changed, test delta, `slop-scan` status.
- **`[BLOCKER]` / Should Fix / Skip:** `[file:line]` — *Rule/Risk* -> *Proven trigger or trace* -> *Suggested fix*.
- **Residual Risks / Untested Areas:** Explicitly list what was not executed or verified.
