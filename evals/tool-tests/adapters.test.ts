import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ALL_ADAPTERS } from "../../packages/adapters/src/index.ts";
import { loadManifest, safeRemoveLink } from "../../packages/core/src/index.ts";
import type { InstallMode, InstallScope } from "../../packages/core/src/index.ts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const manifest = loadManifest(REPO_ROOT);
const tempDirs: string[] = [];

function makeTempDest(tag: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `bstack-adapter-${tag}-`));
  tempDirs.push(dir);
  return dir;
}

function cleanupTree(dir: string): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const st = fs.lstatSync(full);
    if (st.isSymbolicLink()) {
      safeRemoveLink(full);
    } else if (st.isDirectory()) {
      cleanupTree(full);
    }
  }
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) cleanupTree(dir);
  }
});

const SCOPES: readonly InstallScope[] = ["project", "global"];
const MODES: readonly InstallMode[] = ["link", "copy"];

describe("cross-agent adapters matrix", () => {
  for (const adapter of ALL_ADAPTERS) {
    for (const scope of SCOPES) {
      for (const mode of MODES) {
        test(`${adapter.id} [scope=${scope}, mode=${mode}] install -> doctor -> idempotent -> uninstall`, () => {
          const destBase = makeTempDest(`${adapter.id}-${scope}-${mode}`);

          const customSkillDir = path.join(destBase, ".custom", "my-skill");
          fs.mkdirSync(customSkillDir, { recursive: true });
          fs.writeFileSync(path.join(customSkillDir, "SKILL.md"), "# User Skill\n", "utf8");

          const userNotesPath =
            adapter.id === "claude"
              ? scope === "project"
                ? path.join(destBase, "CLAUDE.md")
                : path.join(destBase, ".claude", "CLAUDE.md")
              : adapter.id === "gemini"
                ? scope === "project"
                  ? path.join(destBase, "GEMINI.md")
                  : path.join(destBase, ".gemini", "GEMINI.md")
                : adapter.id === "codex"
                  ? scope === "project"
                    ? path.join(destBase, "AGENTS.md")
                    : path.join(destBase, ".codex", "AGENTS.md")
                  : adapter.id === "antigravity" && scope === "project"
                    ? path.join(destBase, "AGENTS.md")
                    : null;

          if (userNotesPath) {
            fs.mkdirSync(path.dirname(userNotesPath), { recursive: true });
            fs.writeFileSync(userNotesPath, "# Existing User Instructions\n", "utf8");
          }

          const ctx = {
            repoRoot: REPO_ROOT,
            manifest,
            scope,
            mode,
            profile: "core" as const,
            destBase,
            dryRun: false,
          };

          const installRes = adapter.install(ctx);
          expect(installRes.ok).toBe(true);
          expect(installRes.actions.some((a) => a.status === "conflict")).toBe(false);

          if (adapter.id === "antigravity" && scope === "global") {
            const pluginDir = path.join(destBase, ".gemini", "config", "plugins", "butterfly-stack");
            const pluginJson = JSON.parse(
              fs.readFileSync(path.join(pluginDir, "plugin.json"), "utf8")
            ) as Record<string, unknown>;
            const allowedKeys = new Set([
              "name",
              "displayName",
              "version",
              "description",
              "author",
              "repository",
              "logo",
              "suggestedPrompts",
            ]);
            for (const key of Object.keys(pluginJson)) {
              expect(allowedKeys.has(key)).toBe(true);
            }
            expect(fs.existsSync(path.join(pluginDir, "assets", "logo.svg"))).toBe(true);
          }

          if (adapter.id === "cursor") {
            const mdcPath = path.join(destBase, ".cursor", "rules", "butterfly-core.mdc");
            const mdc = fs.readFileSync(mdcPath, "utf8");
            expect(mdc).toContain("alwaysApply: true");
          }

          const doctorRes = adapter.doctor(ctx);
          expect(doctorRes.ok).toBe(true);
          expect(doctorRes.checks.every((c) => c.status === "ok")).toBe(true);

          const secondInstall = adapter.install(ctx);
          expect(secondInstall.ok).toBe(true);
          expect(secondInstall.actions.some((a) => a.status === "created")).toBe(false);

          const uninstallRes = adapter.uninstall(ctx);
          expect(uninstallRes.ok).toBe(true);

          if (userNotesPath) {
            expect(fs.readFileSync(userNotesPath, "utf8")).toBe("# Existing User Instructions\n");
          }
          expect(fs.existsSync(path.join(customSkillDir, "SKILL.md"))).toBe(true);
          expect(fs.existsSync(path.join(REPO_ROOT, "skills", "butterfly", "SKILL.md"))).toBe(true);
        });
      }
    }
  }
});

describe("adapter --with-hooks wiring", () => {
  test("antigravity project and global preserve user hooks and clean butterfly entries cleanly", () => {
    const agy = ALL_ADAPTERS.find((a) => a.id === "antigravity");
    expect(agy).toBeDefined();
    if (!agy) return;

    const projDest = makeTempDest("agy-hooks-proj");
    const projHooks = path.join(projDest, ".agents", "hooks.json");
    fs.mkdirSync(path.dirname(projHooks), { recursive: true });
    fs.writeFileSync(
      projHooks,
      JSON.stringify({ "user-custom-hook": { PreToolUse: [] } }, null, 2),
      "utf8"
    );

    const projCtx = {
      repoRoot: REPO_ROOT,
      manifest,
      scope: "project" as const,
      mode: "copy" as const,
      profile: "core" as const,
      destBase: projDest,
      dryRun: false,
      withHooks: true,
    };
    expect(agy.install(projCtx).ok).toBe(true);
    const parsedProj = JSON.parse(fs.readFileSync(projHooks, "utf8")) as Record<string, unknown>;
    expect(parsedProj["user-custom-hook"]).toBeDefined();
    expect(parsedProj["butterfly-careful-shell"]).toBeDefined();
    expect(parsedProj["butterfly-secret-shield"]).toBeDefined();
    expect(parsedProj["butterfly-loop-breaker"]).toBeDefined();
    const loopHookProj = parsedProj["butterfly-loop-breaker"] as Record<string, unknown>;
    expect(Array.isArray(loopHookProj["PostToolUse"])).toBe(true);
    expect(Array.isArray(loopHookProj["PreInvocation"])).toBe(true);
    expect(agy.doctor(projCtx).ok).toBe(true);
    expect(agy.install(projCtx).actions.some((a) => a.kind === "hooks" && a.status === "unchanged")).toBe(true);
    expect(agy.uninstall(projCtx).ok).toBe(true);
    const afterProj = JSON.parse(fs.readFileSync(projHooks, "utf8")) as Record<string, unknown>;
    expect(afterProj["user-custom-hook"]).toBeDefined();
    expect(afterProj["butterfly-careful-shell"]).toBeUndefined();

    const globalDest = makeTempDest("agy-hooks-global");
    const globalCtx = {
      repoRoot: REPO_ROOT,
      manifest,
      scope: "global" as const,
      mode: "copy" as const,
      profile: "core" as const,
      destBase: globalDest,
      dryRun: false,
      withHooks: true,
    };
    expect(agy.install(globalCtx).ok).toBe(true);
    const bundleHooks = path.join(
      globalDest,
      ".gemini",
      "config",
      "plugins",
      "butterfly-stack",
      "hooks.json"
    );
    expect(fs.existsSync(bundleHooks)).toBe(true);
    expect(agy.doctor(globalCtx).ok).toBe(true);

    const copiedSkillMd = path.join(
      globalDest,
      ".gemini",
      "config",
      "plugins",
      "butterfly-stack",
      "skills",
      "butterfly",
      "SKILL.md"
    );
    fs.appendFileSync(copiedSkillMd, "\n<!-- local drift -->\n", "utf8");
    const driftedDoctor = agy.doctor(globalCtx);
    expect(driftedDoctor.ok).toBe(false);
    expect(
      driftedDoctor.checks.some((c) => c.name === "skill:butterfly" && c.status === "warn")
    ).toBe(true);
    expect(agy.install(globalCtx).ok).toBe(true);
    expect(agy.doctor(globalCtx).ok).toBe(true);

    expect(agy.uninstall(globalCtx).ok).toBe(true);
  });

  test("claude project and global merge settings.json safely across install and uninstall", () => {
    const claude = ALL_ADAPTERS.find((a) => a.id === "claude");
    expect(claude).toBeDefined();
    if (!claude) return;

    for (const scope of ["project", "global"] as const) {
      const destBase = makeTempDest(`claude-hooks-${scope}`);
      const settingsPath = path.join(destBase, ".claude", "settings.json");
      fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
      fs.writeFileSync(
        settingsPath,
        JSON.stringify(
          {
            model: "sonnet",
            hooks: {
              PreToolUse: [{ matcher: "Read", hooks: [{ type: "command", command: "echo user" }] }],
            },
          },
          null,
          2
        ),
        "utf8"
      );

      const ctx = {
        repoRoot: REPO_ROOT,
        manifest,
        scope,
        mode: "copy" as const,
        profile: "core" as const,
        destBase,
        dryRun: false,
        withHooks: true,
      };
      expect(claude.install(ctx).ok).toBe(true);
      expect(claude.doctor(ctx).ok).toBe(true);
      const installed = JSON.parse(fs.readFileSync(settingsPath, "utf8")) as {
        model: string;
        hooks: { PreToolUse: unknown[]; PostToolUse: unknown[] };
      };
      expect(installed.model).toBe("sonnet");
      expect(installed.hooks.PreToolUse.length).toBe(4);
      expect(installed.hooks.PostToolUse.length).toBe(1);

      expect(claude.uninstall(ctx).ok).toBe(true);
      const afterUninstall = JSON.parse(fs.readFileSync(settingsPath, "utf8")) as {
        model: string;
        hooks: { PreToolUse: unknown[]; PostToolUse?: unknown[] };
      };
      expect(afterUninstall.model).toBe("sonnet");
      expect(afterUninstall.hooks.PreToolUse.length).toBe(1);
      expect(afterUninstall.hooks.PostToolUse).toBeUndefined();
    }
  });

  test("cursor project merges hooks.json safely across install and uninstall", () => {
    const cursor = ALL_ADAPTERS.find((a) => a.id === "cursor");
    expect(cursor).toBeDefined();
    if (!cursor) return;

    const destBase = makeTempDest("cursor-hooks-proj");
    const hooksPath = path.join(destBase, ".cursor", "hooks.json");
    const ctx = {
      repoRoot: REPO_ROOT,
      manifest,
      scope: "project" as const,
      mode: "copy" as const,
      profile: "core" as const,
      destBase,
      dryRun: false,
      withHooks: true,
    };

    expect(cursor.install(ctx).ok).toBe(true);
    expect(fs.existsSync(hooksPath)).toBe(true);
    expect(cursor.doctor(ctx).ok).toBe(true);
    expect(cursor.uninstall(ctx).ok).toBe(true);
    expect(fs.existsSync(hooksPath)).toBe(false);
  });
});

describe("adapter --with-mcp wiring", () => {
  test("antigravity project and global merge mcp_config.json safely", () => {
    const agy = ALL_ADAPTERS.find((a) => a.id === "antigravity");
    expect(agy).toBeDefined();
    if (!agy) return;

    const projDest = makeTempDest("agy-mcp-proj");
    const projMcp = path.join(projDest, ".agents", "mcp_config.json");
    fs.mkdirSync(path.dirname(projMcp), { recursive: true });
    fs.writeFileSync(
      projMcp,
      JSON.stringify({ mcpServers: { "user-db": { command: "npx", args: ["db"] } } }, null, 2),
      "utf8"
    );

    const projCtx = {
      repoRoot: REPO_ROOT,
      manifest,
      scope: "project" as const,
      mode: "copy" as const,
      profile: "core" as const,
      destBase: projDest,
      dryRun: false,
      withMcp: true,
    };
    expect(agy.install(projCtx).ok).toBe(true);
    expect(agy.doctor(projCtx).ok).toBe(true);
    const parsedProj = JSON.parse(fs.readFileSync(projMcp, "utf8")) as {
      mcpServers: Record<string, unknown>;
    };
    expect(parsedProj.mcpServers["user-db"]).toBeDefined();
    expect(parsedProj.mcpServers["butterfly-stack"]).toBeDefined();

    expect(agy.uninstall(projCtx).ok).toBe(true);
    const afterProj = JSON.parse(fs.readFileSync(projMcp, "utf8")) as {
      mcpServers: Record<string, unknown>;
    };
    expect(afterProj.mcpServers["user-db"]).toBeDefined();
    expect(afterProj.mcpServers["butterfly-stack"]).toBeUndefined();

    const globalDest = makeTempDest("agy-mcp-global");
    const globalCtx = {
      repoRoot: REPO_ROOT,
      manifest,
      scope: "global" as const,
      mode: "copy" as const,
      profile: "core" as const,
      destBase: globalDest,
      dryRun: false,
      withMcp: true,
    };
    expect(agy.install(globalCtx).ok).toBe(true);
    expect(
      fs.existsSync(
        path.join(globalDest, ".gemini", "config", "plugins", "butterfly-stack", "mcp_config.json")
      )
    ).toBe(true);
    expect(agy.doctor(globalCtx).ok).toBe(true);
    expect(agy.uninstall(globalCtx).ok).toBe(true);
  });

  test("claude, cursor, and gemini merge MCP configs while preserving user servers", () => {
    const cases = [
      {
        id: "claude",
        scope: "project" as const,
        relMcp: ".mcp.json",
      },
      {
        id: "claude",
        scope: "global" as const,
        relMcp: path.join(".claude", "mcp.json"),
      },
      {
        id: "cursor",
        scope: "project" as const,
        relMcp: path.join(".cursor", "mcp.json"),
      },
      {
        id: "gemini",
        scope: "project" as const,
        relMcp: path.join(".gemini", "settings.json"),
      },
    ];

    for (const c of cases) {
      const adapter = ALL_ADAPTERS.find((a) => a.id === c.id);
      expect(adapter).toBeDefined();
      if (!adapter) continue;

      const destBase = makeTempDest(`mcp-${c.id}-${c.scope}`);
      const mcpPath = path.join(destBase, c.relMcp);
      fs.mkdirSync(path.dirname(mcpPath), { recursive: true });
      fs.writeFileSync(
        mcpPath,
        JSON.stringify(
          {
            theme: "dark",
            mcpServers: { other: { command: "echo", args: ["ok"] } },
          },
          null,
          2
        ),
        "utf8"
      );

      const ctx = {
        repoRoot: REPO_ROOT,
        manifest,
        scope: c.scope,
        mode: "copy" as const,
        profile: "core" as const,
        destBase,
        dryRun: false,
        withMcp: true,
      };
      expect(adapter.install(ctx).ok).toBe(true);
      expect(adapter.doctor(ctx).ok).toBe(true);

      const installed = JSON.parse(fs.readFileSync(mcpPath, "utf8")) as {
        theme: string;
        mcpServers: Record<string, unknown>;
      };
      expect(installed.theme).toBe("dark");
      expect(installed.mcpServers["other"]).toBeDefined();
      expect(installed.mcpServers["butterfly-stack"]).toBeDefined();

      expect(adapter.uninstall(ctx).ok).toBe(true);
      const after = JSON.parse(fs.readFileSync(mcpPath, "utf8")) as {
        theme: string;
        mcpServers: Record<string, unknown>;
      };
      expect(after.theme).toBe("dark");
      expect(after.mcpServers["other"]).toBeDefined();
      expect(after.mcpServers["butterfly-stack"]).toBeUndefined();
    }
  });
});
