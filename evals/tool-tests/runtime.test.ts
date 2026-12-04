import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ALL_ADAPTERS } from "../../packages/adapters/src/index.ts";
import {
  detectCurrentRuntime,
  isExecutableOnPath,
  loadManifest,
  parseScriptRuntime,
  resolveScriptRuntime,
  safeRemoveLink,
} from "../../packages/core/src/index.ts";
import type { ScriptRuntime } from "../../packages/core/src/index.ts";
import { afterEach, describe, expect, test } from "../test-kit.ts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const manifest = loadManifest(REPO_ROOT);
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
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

describe("dual-runtime resolution (bun and node)", () => {
  test("parseScriptRuntime recognizes bun and node across commands and platforms", () => {
    expect(parseScriptRuntime("bun")).toBe("bun");
    expect(parseScriptRuntime("node")).toBe("node");
    expect(parseScriptRuntime('bun "/repo/packages/cli/src/index.ts" hook careful-shell')).toBe("bun");
    expect(parseScriptRuntime('node "/repo/packages/cli/src/index.ts" hook careful-shell')).toBe("node");
    expect(parseScriptRuntime("/etc/profiles/per-user/dev/bin/node")).toBe("node");
    expect(parseScriptRuntime('"C:\\Program Files\\nodejs\\node.exe" "C:/repo/index.ts" hook x')).toBe("node");
    expect(parseScriptRuntime("C:\\Users\\dev\\.bun\\bin\\bun.exe")).toBe("bun");
    expect(parseScriptRuntime("python3 script.py")).toBeNull();
    expect(parseScriptRuntime("")).toBeNull();
  });

  test("resolveScriptRuntime honors explicit overrides and falls back cleanly in auto mode", () => {
    expect(resolveScriptRuntime("bun", { currentRuntime: "node", isAvailable: () => false })).toBe("bun");
    expect(resolveScriptRuntime("node", { currentRuntime: "bun", isAvailable: () => false })).toBe("node");

    expect(
      resolveScriptRuntime("auto", {
        currentRuntime: "node",
        isAvailable: (rt) => rt === "node",
      })
    ).toBe("node");

    expect(
      resolveScriptRuntime("auto", {
        currentRuntime: "bun",
        isAvailable: (rt) => rt === "bun",
      })
    ).toBe("bun");

    expect(
      resolveScriptRuntime("auto", {
        currentRuntime: "bun",
        isAvailable: (rt) => rt === "node",
      })
    ).toBe("node");

    expect(
      resolveScriptRuntime("auto", {
        currentRuntime: "node",
        isAvailable: (rt) => rt === "bun",
      })
    ).toBe("bun");

    expect(
      resolveScriptRuntime("auto", {
        currentRuntime: "node",
        isAvailable: () => false,
      })
    ).toBe("node");
  });

  test("isExecutableOnPath detects executables in custom PATH directories", () => {
    const fakeBin = makeTempDir("bstack-path-");
    const posixExe = path.join(fakeBin, "demo-rt");
    const nonExec = path.join(fakeBin, "non-exec-rt");
    const dirCollision = path.join(fakeBin, "dir-rt");
    const winExe = path.join(fakeBin, "win-rt.exe");
    fs.writeFileSync(posixExe, "#!/bin/sh\nexit 0\n", "utf8");
    fs.writeFileSync(nonExec, "#!/bin/sh\nexit 0\n", "utf8");
    fs.mkdirSync(dirCollision, { recursive: true });
    fs.writeFileSync(winExe, "stub", "utf8");
    if (process.platform !== "win32") {
      fs.chmodSync(posixExe, 0o755);
      fs.chmodSync(nonExec, 0o644);
    }

    const posixPlatform = process.platform === "win32" ? "linux" : process.platform;
    expect(isExecutableOnPath("demo-rt", { pathEnv: fakeBin, platform: posixPlatform })).toBe(true);
    expect(isExecutableOnPath("demo-rt", { pathEnv: `"${fakeBin}"`, platform: posixPlatform })).toBe(true);
    expect(isExecutableOnPath("dir-rt", { pathEnv: fakeBin, platform: posixPlatform })).toBe(false);
    if (process.platform !== "win32") {
      expect(isExecutableOnPath("non-exec-rt", { pathEnv: fakeBin, platform: posixPlatform })).toBe(false);
    }
    expect(isExecutableOnPath("missing-rt", { pathEnv: fakeBin })).toBe(false);
    expect(
      isExecutableOnPath("win-rt", {
        pathEnv: `"${fakeBin}"`,
        platform: "win32",
        pathext: ".EXE;.CMD",
      })
    ).toBe(true);
    expect(
      isExecutableOnPath("win-rt", {
        pathEnv: fakeBin,
        platform: "linux",
      })
    ).toBe(false);
  });

  test("adapters wire requested runtime across hooks and MCP and doctor flags mismatches", () => {
    const active: ScriptRuntime = detectCurrentRuntime();
    const other: ScriptRuntime = active === "bun" ? "node" : "bun";

    const cases = [
      {
        id: "antigravity",
        scope: "global" as const,
        hooksRel: path.join(".gemini", "config", "plugins", "butterfly-stack", "hooks.json"),
        mcpRel: path.join(".gemini", "config", "plugins", "butterfly-stack", "mcp_config.json"),
      },
      {
        id: "claude",
        scope: "project" as const,
        hooksRel: path.join(".claude", "settings.json"),
        mcpRel: ".mcp.json",
      },
      {
        id: "cursor",
        scope: "project" as const,
        hooksRel: path.join(".cursor", "hooks.json"),
        mcpRel: path.join(".cursor", "mcp.json"),
      },
      {
        id: "gemini",
        scope: "project" as const,
        hooksRel: null,
        mcpRel: path.join(".gemini", "settings.json"),
      },
    ];

    for (const c of cases) {
      const adapter = ALL_ADAPTERS.find((a) => a.id === c.id);
      expect(adapter).toBeDefined();
      if (!adapter) continue;

      const destBase = makeTempDir(`bstack-rt-adapter-${c.id}-`);
      const installOther = adapter.install({
        repoRoot: REPO_ROOT,
        manifest,
        scope: c.scope,
        mode: "copy",
        profile: "core",
        destBase,
        dryRun: false,
        withHooks: c.hooksRel !== null,
        withMcp: true,
        runtime: other,
      });
      expect(installOther.ok).toBe(true);

      const mcpParsed = JSON.parse(fs.readFileSync(path.join(destBase, c.mcpRel), "utf8")) as {
        mcpServers: { "butterfly-stack": { command: string } };
      };
      expect(mcpParsed.mcpServers["butterfly-stack"].command).toBe(other);

      if (c.hooksRel) {
        const rawHooks = fs.readFileSync(path.join(destBase, c.hooksRel), "utf8");
        expect(rawHooks).toContain(`${other} \\"`);
      }

      const doctorMismatch = adapter.doctor({
        repoRoot: REPO_ROOT,
        manifest,
        scope: c.scope,
        mode: "copy",
        profile: "core",
        destBase,
        dryRun: false,
        withHooks: c.hooksRel !== null,
        withMcp: true,
        runtime: active,
      });
      expect(doctorMismatch.ok).toBe(false);
      expect(doctorMismatch.checks.some((ch) => ch.status === "warn")).toBe(true);

      const reinstallActive = adapter.install({
        repoRoot: REPO_ROOT,
        manifest,
        scope: c.scope,
        mode: "copy",
        profile: "core",
        destBase,
        dryRun: false,
        withHooks: c.hooksRel !== null,
        withMcp: true,
        runtime: active,
      });
      expect(reinstallActive.ok).toBe(true);

      const doctorFixed = adapter.doctor({
        repoRoot: REPO_ROOT,
        manifest,
        scope: c.scope,
        mode: "copy",
        profile: "core",
        destBase,
        dryRun: false,
        withHooks: c.hooksRel !== null,
        withMcp: true,
        runtime: active,
      });
      expect(doctorFixed.ok).toBe(true);

      const uninstallRes = adapter.uninstall({
        repoRoot: REPO_ROOT,
        manifest,
        scope: c.scope,
        mode: "copy",
        profile: "core",
        destBase,
        dryRun: false,
      });
      expect(uninstallRes.ok).toBe(true);
    }
  });

  test("doctor flags missing runtime on PATH in both auto and explicit modes and fixes on recovery", () => {
    const agy = ALL_ADAPTERS.find((a) => a.id === "antigravity");
    expect(agy).toBeDefined();
    if (!agy) return;

    const destBase = makeTempDir("bstack-rt-missing-path-");
    const active = detectCurrentRuntime();
    const other: ScriptRuntime = active === "bun" ? "node" : "bun";
    expect(
      agy.install({
        repoRoot: REPO_ROOT,
        manifest,
        scope: "project",
        mode: "copy",
        profile: "core",
        destBase,
        dryRun: false,
        withHooks: true,
        withMcp: true,
        runtime: other,
      }).ok
    ).toBe(true);

    const prevPath = process.env["PATH"];
    const emptyPath = makeTempDir("bstack-empty-path-");
    process.env["PATH"] = emptyPath;
    try {
      for (const requested of ["auto", other] as const) {
        const report = agy.doctor({
          repoRoot: REPO_ROOT,
          manifest,
          scope: "project",
          mode: "copy",
          profile: "core",
          destBase,
          dryRun: false,
          withHooks: true,
          withMcp: true,
          runtime: requested,
        });
        expect(report.ok).toBe(false);
        const hooksCheck = report.checks.find((c) => c.name === "hooks:hooks.json");
        const mcpCheck = report.checks.find((c) => c.name === "mcp:mcp_config.json");
        expect(hooksCheck?.status).toBe("fail");
        expect(hooksCheck?.detail).toContain("not available on PATH");
        expect(mcpCheck?.status).toBe("fail");
        expect(mcpCheck?.detail).toContain("not available on PATH");
      }
    } finally {
      process.env["PATH"] = prevPath;
    }

    const activeBinDir = path.dirname(process.execPath);
    process.env["PATH"] = activeBinDir;
    try {
      const brokenBeforeFix = agy.doctor({
        repoRoot: REPO_ROOT,
        manifest,
        scope: "project",
        mode: "copy",
        profile: "core",
        destBase,
        dryRun: false,
        withHooks: true,
        withMcp: true,
        runtime: "auto",
      });
      const otherInActiveDir = isExecutableOnPath(other, { pathEnv: activeBinDir });
      if (!otherInActiveDir) {
        expect(brokenBeforeFix.ok).toBe(false);
        expect(
          agy.install({
            repoRoot: REPO_ROOT,
            manifest,
            scope: "project",
            mode: "copy",
            profile: "core",
            destBase,
            dryRun: false,
            withHooks: true,
            withMcp: true,
            runtime: "auto",
          }).ok
        ).toBe(true);
        const repaired = agy.doctor({
          repoRoot: REPO_ROOT,
          manifest,
          scope: "project",
          mode: "copy",
          profile: "core",
          destBase,
          dryRun: false,
          withHooks: true,
          withMcp: true,
          runtime: "auto",
        });
        expect(repaired.ok).toBe(true);
        const repairedMcp = JSON.parse(
          fs.readFileSync(path.join(destBase, ".agents", "mcp_config.json"), "utf8")
        ) as { mcpServers: { "butterfly-stack": { command: string } } };
        expect(repairedMcp.mcpServers["butterfly-stack"].command).toBe(active);
      }
    } finally {
      process.env["PATH"] = prevPath;
    }
  });
});
