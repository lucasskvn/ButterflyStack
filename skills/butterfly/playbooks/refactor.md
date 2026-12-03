# Refactor Playbook (Laziness Protocol)

1. **Lock invariants & baseline:** Run existing tests/checks before editing and confirm they pass.
2. **Subtract before adding (`[subtract-before-you-add]`):** Delete dead branches, unused exports, redundant wrappers, and single-caller abstractions before introducing new structure.
3. **Single source of truth (`[single-source-of-truth]`):** Consolidate duplicated logic into one canonical owner rather than adding adapter glue.
4. **Preserve external behavior:** Keep changes incremental; run targeted checks after each checkpoint.
5. **Audit & Prove:** Verify `bstack diff-brief`, `bstack slop-scan`, and the full verification gate pass with zero behavior regressions.
