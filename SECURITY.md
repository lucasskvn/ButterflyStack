# Security Policy

## Supported Versions

Only the latest minor release line receives security updates:

| Version | Supported |
| :--- | :--- |
| `0.6.x` | Supported |
| `< 0.6.0` | Unsupported |

## Reporting a Vulnerability

**Please do NOT report security vulnerabilities through public GitHub issues, pull requests, or discussions.**

Report vulnerabilities privately using [GitHub Security Advisories](https://github.com/lucasskvn/ButterflyStack/security/advisories/new).

Please include:
- A description of the vulnerability and affected file paths or commands
- Minimal reproduction steps or failing test payload
- Potential impact (e.g., arbitrary file write, hook bypass, or secret exposure)

We aim to acknowledge reports within 72 hours and coordinate a fix before public disclosure.

## Security Scope

Reports are especially relevant for:
- **Guardrail hook bypasses:** Escapes in `careful-shell`, `secret-shield`, `loop-breaker`, or `freeze-scope` path allowlists (`packages/core/src/hooks/engine.ts`).
- **Filesystem traversal during `install` / `uninstall`:** Symlink, NTFS junction, or path-resolution bugs that modify or delete unmanaged user files (`packages/core/src/fs-link.ts`).
- **Command execution & MCP server safety:** Unsafe argument handling or path/CWD escapes in `packages/core/src/tools/exec.ts`, `worktree.ts`, or `packages/mcp/src/server.ts`.
- **Slop & secret scanning leaks:** Any path where secrets could bypass `SECRET_EXPOSED` or be echoed back in clear text (`packages/core/src/tools/slop-scan.ts`).
