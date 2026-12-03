# Hypothesis Log Template

Track each debugging hypothesis explicitly so failed probes are reverted and findings stay grounded.

| # | Hypothesis | Prediction / Probe | Observed Result | Status | Probe Reverted? |
| :--- | :--- | :--- | :--- | :--- | :--- |
| H1 | *Example: `parseArgs` drops `--` args* | *Run unit case with `-- node -v`* | *`--` threw unknown option* | Confirmed | N/A (read-only) |
| H2 | *Example: Cache key omits tenant ID* | *Inspect `cacheKey()` + add temp assertion* | *Key already includes tenant ID* | Disproved | Yes |

## Rules
- Never leave a `Disproved` diagnostic edit in the working tree.
- Always record the exact command or `file:line` observed before marking `Confirmed`.
