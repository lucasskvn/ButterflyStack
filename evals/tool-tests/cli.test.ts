import {
  AVAILABLE_SCRIPT_RUNTIMES,
  afterEach,
  describe,
  expect,
  resolveRuntimeExecutableForTest,
  test,
} from "../test-kit.ts";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isRuntimeExecutable, safeRemoveLink } from "../../packages/core/src/index.ts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CLI_PATH = path.join(REPO_ROOT, "packages", "cli", "src", "index.ts");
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
    } else {
      try {
        fs.chmodSync(full, 0o666);
      } catch {
      }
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

function runCli(runtime: "bun" | "node", args: string[]) {
  const executable = resolveRuntimeExecutableForTest(runtime);
  const proc = spawnSync(executable, [CLI_PATH, ...args], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  return {
    status: proc.status,
    stdout: proc.stdout ?? "",
    stderr: proc.stderr ?? "",
  };
}

for (const runtime of AVAILABLE_SCRIPT_RUNTIMES) {
  describe(`bstack CLI (${runtime})`, () => {
    test("validate --json succeeds", () => {
      const res = runCli(runtime, ["validate", "--json"]);
      expect(res.status).toBe(0);
      const parsed = JSON.parse(res.stdout) as { ok: boolean; errors: unknown[] };
      expect(parsed.ok).toBe(true);
      expect(parsed.errors).toEqual([]);
    });

    test("list --json includes butterfly skill, researcher agent, and 5 adapters", () => {
      const res = runCli(runtime, ["list", "--json"]);
      expect(res.status).toBe(0);
      const parsed = JSON.parse(res.stdout) as {
        skills: Array<{ name: string }>;
        agents: Array<{ name: string }>;
        adapters: Array<{ id: string }>;
      };
      expect(parsed.skills.some((s) => s.name === "butterfly")).toBe(true);
      expect(parsed.agents.some((a) => a.name === "researcher")).toBe(true);
      expect(parsed.adapters.length).toBe(5);
    });

    test("install -> doctor -> uninstall lifecycle works in isolated temp directory", () => {
      const dest = makeTempDir(`bstack-cli-${runtime}-`);

      const dryRun = runCli(runtime, [
        "install",
        "--target",
        "all",
        "--scope",
        "project",
        "--dry-run",
        "--dest",
        dest,
      ]);
      expect(dryRun.status).toBe(0);
      expect(fs.readdirSync(dest)).toEqual([]);

      const install = runCli(runtime, [
        "install",
        "--target",
        "all",
        "--scope",
        "project",
        "--dest",
        dest,
        "--json",
      ]);
      expect(install.status).toBe(0);
      const installParsed = JSON.parse(install.stdout) as { ok: boolean };
      expect(installParsed.ok).toBe(true);

      const doctor = runCli(runtime, [
        "doctor",
        "--target",
        "all",
        "--scope",
        "project",
        "--dest",
        dest,
        "--json",
      ]);
      expect(doctor.status).toBe(0);
      const doctorParsed = JSON.parse(doctor.stdout) as { ok: boolean };
      expect(doctorParsed.ok).toBe(true);

      const uninstall = runCli(runtime, [
        "uninstall",
        "--target",
        "all",
        "--scope",
        "project",
        "--dest",
        dest,
        "--json",
      ]);
      expect(uninstall.status).toBe(0);
      const uninstallParsed = JSON.parse(uninstall.stdout) as { ok: boolean };
      expect(uninstallParsed.ok).toBe(true);
    }, 30_000);

    test("missing --target on install exits 1 with helpful message", () => {
      const res = runCli(runtime, ["install"]);
      expect(res.status).toBe(1);
      expect(res.stderr).toContain("--target");

      const badRuntime = runCli(runtime, ["install", "--target", "antigravity", "--runtime", "deno"]);
      expect(badRuntime.status).toBe(1);
      expect(badRuntime.stderr).toContain("--runtime");
    });

    test("install --with-hooks --with-mcp auto-wires active runtime and honors --runtime override", () => {
      const dest = makeTempDir(`bstack-rt-${runtime}-`);
      const installed = runCli(runtime, [
        "install",
        "--target",
        "antigravity",
        "--scope",
        "global",
        "--mode",
        "copy",
        "--with-hooks",
        "--with-mcp",
        "--dest",
        dest,
      ]);
      expect(installed.status).toBe(0);

      const pluginDir = path.join(dest, ".gemini", "config", "plugins", "butterfly-stack");
      const hooksJson = JSON.parse(fs.readFileSync(path.join(pluginDir, "hooks.json"), "utf8")) as {
        "butterfly-careful-shell": { PreToolUse: Array<{ hooks: Array<{ command: string }> }> };
      };
      const mcpJson = JSON.parse(fs.readFileSync(path.join(pluginDir, "mcp_config.json"), "utf8")) as {
        mcpServers: { "butterfly-stack": { command: string } };
      };
      const otherRuntime = runtime === "bun" ? "node" : "bun";
      const expectedAuto = isRuntimeExecutable(runtime)
        ? runtime
        : isRuntimeExecutable(otherRuntime)
          ? otherRuntime
          : runtime;
      expect(
        hooksJson["butterfly-careful-shell"].PreToolUse[0]?.hooks[0]?.command.startsWith(
          `${expectedAuto} `
        )
      ).toBe(true);
      expect(mcpJson.mcpServers["butterfly-stack"].command).toBe(expectedAuto);

      const override = runCli(runtime, [
        "install",
        "--target",
        "antigravity",
        "--scope",
        "global",
        "--mode",
        "copy",
        "--with-hooks",
        "--with-mcp",
        "--runtime",
        otherRuntime,
        "--dest",
        dest,
      ]);
      expect(override.status).toBe(0);

      const hooksAfter = JSON.parse(fs.readFileSync(path.join(pluginDir, "hooks.json"), "utf8")) as {
        "butterfly-careful-shell": { PreToolUse: Array<{ hooks: Array<{ command: string }> }> };
      };
      const mcpAfter = JSON.parse(fs.readFileSync(path.join(pluginDir, "mcp_config.json"), "utf8")) as {
        mcpServers: { "butterfly-stack": { command: string } };
      };
      expect(
        hooksAfter["butterfly-careful-shell"].PreToolUse[0]?.hooks[0]?.command.startsWith(`${otherRuntime} `)
      ).toBe(true);
      expect(mcpAfter.mcpServers["butterfly-stack"].command).toBe(otherRuntime);
    }, 30_000);

    test("stats, repo-map, hook, eval-triggers, and trace-fail work cleanly via CLI", () => {
      const stats = runCli(runtime, ["stats", "--json"]);
      expect(stats.status).toBe(0);
      const statsParsed = JSON.parse(stats.stdout) as { totals: { skillCount: number } };
      expect(statsParsed.totals.skillCount).toBe(15);

      const map = runCli(runtime, ["repo-map", "--json"]);
      expect(map.status).toBe(0);
      const mapParsed = JSON.parse(map.stdout) as { stacks: string[] };
      expect(mapParsed.stacks).toContain("typescript");

      const hook = runCli(runtime, [
        "hook",
        "careful-shell",
        "--adapter",
        "antigravity",
        "--input",
        JSON.stringify({ toolCall: { name: "run_command", args: { CommandLine: "git push --force" } } }),
      ]);
      expect(hook.status).toBe(0);
      const hookParsed = JSON.parse(hook.stdout) as { decision: string };
      expect(hookParsed.decision).toBe("ask");

      const evalTrig = runCli(runtime, ["eval-triggers", "--json"]);
      expect(evalTrig.status).toBe(0);
      const evalTrigParsed = JSON.parse(evalTrig.stdout) as { ok: boolean; failedCases: number };
      expect(evalTrigParsed.ok).toBe(true);
      expect(evalTrigParsed.failedCases).toBe(0);

      const traceExec = resolveRuntimeExecutableForTest(runtime);
      const traceOk = runCli(runtime, ["trace-fail", "--", traceExec, "-e", "console.log('ok')"]);
      expect(traceOk.status).toBe(0);

      const traceErr = runCli(runtime, ["trace-fail", "--", traceExec, "-e", "process.exit(2)"]);
      expect(traceErr.status).toBe(2);
    }, 30_000);

    test("git-why, worktree, scope, impact, init, and doctor --fix work cleanly via CLI", () => {
      const tmpRepo = makeTempDir(`bstack-cli-git-${runtime}-`);
      const gitInit = spawnSync("git", ["init"], { cwd: tmpRepo, encoding: "utf8" });
      expect(gitInit.status).toBe(0);
      spawnSync("git", ["config", "user.name", "CLI Test"], { cwd: tmpRepo, encoding: "utf8" });
      spawnSync("git", ["config", "user.email", "cli@example.com"], {
        cwd: tmpRepo,
        encoding: "utf8",
      });
      fs.writeFileSync(path.join(tmpRepo, "index.ts"), "export const v = 1;\n", "utf8");
      spawnSync("git", ["add", "."], { cwd: tmpRepo, encoding: "utf8" });
      spawnSync("git", ["commit", "-m", "init: base file"], { cwd: tmpRepo, encoding: "utf8" });

      const gitWhyRes = runCli(runtime, ["git-why", "index.ts", "--cwd", tmpRepo, "--json"]);
      expect(gitWhyRes.status).toBe(0);
      const gitWhyParsed = JSON.parse(gitWhyRes.stdout) as {
        ok: boolean;
        commits: Array<{ subject: string }>;
      };
      expect(gitWhyParsed.ok).toBe(true);
      expect(gitWhyParsed.commits[0]?.subject).toBe("init: base file");

      const wtListRes = runCli(runtime, ["worktree", "list", "--cwd", tmpRepo, "--json"]);
      expect(wtListRes.status).toBe(0);
      const wtListParsed = JSON.parse(wtListRes.stdout) as {
        ok: boolean;
        worktrees: unknown[];
      };
      expect(wtListParsed.ok).toBe(true);
      expect(wtListParsed.worktrees.length).toBe(1);

      const scopeState = path.join(tmpRepo, "custom-scope.json");
      const scopeSet = runCli(runtime, [
        "scope",
        "set",
        "index.ts",
        "--cwd",
        tmpRepo,
        "--state-file",
        scopeState,
        "--json",
      ]);
      expect(scopeSet.status).toBe(0);
      expect((JSON.parse(scopeSet.stdout) as { active: boolean }).active).toBe(true);

      fs.writeFileSync(path.join(tmpRepo, "index.ts"), "export const v = 2;\n", "utf8");
      const impactRes = runCli(runtime, ["impact", "--cwd", tmpRepo, "--json"]);
      expect(impactRes.status).toBe(0);
      const impactParsed = JSON.parse(impactRes.stdout) as { changedFiles: string[] };
      expect(impactParsed.changedFiles).toContain("index.ts");

      const initRes = runCli(runtime, ["init", "--cwd", tmpRepo, "--json"]);
      expect(initRes.status).toBe(0);
      const initParsed = JSON.parse(initRes.stdout) as { ok: boolean };
      expect(initParsed.ok).toBe(true);
      expect(fs.existsSync(path.join(tmpRepo, "PROGRESS.md"))).toBe(true);

      const cfgRes = runCli(runtime, ["config", "--cwd", tmpRepo, "--json"]);
      expect(cfgRes.status).toBe(0);
      const cfgParsed = JSON.parse(cfgRes.stdout) as {
        exists: boolean;
        config: { schemaVersion: number; hooks: { enabled: Record<string, boolean> } };
      };
      expect(cfgParsed.exists).toBe(true);
      expect(cfgParsed.config.schemaVersion).toBe(1);
      expect(cfgParsed.config.hooks.enabled["secret-shield"]).toBe(true);

      const fixDest = makeTempDir(`bstack-fix-${runtime}-`);
      const installFix = runCli(runtime, [
        "install",
        "--target",
        "antigravity",
        "--scope",
        "global",
        "--mode",
        "copy",
        "--with-hooks",
        "--with-mcp",
        "--dest",
        fixDest,
      ]);
      expect(installFix.status).toBe(0);
      const driftedFile = path.join(
        fixDest,
        ".gemini",
        "config",
        "plugins",
        "butterfly-stack",
        "skills",
        "butterfly",
        "SKILL.md"
      );
      fs.appendFileSync(driftedFile, "\n<!-- drift -->\n", "utf8");
      const doctorFix = runCli(runtime, [
        "doctor",
        "--target",
        "antigravity",
        "--scope",
        "global",
        "--mode",
        "copy",
        "--with-hooks",
        "--with-mcp",
        "--dest",
        fixDest,
        "--fix",
        "--json",
      ]);
      expect(doctorFix.status).toBe(0);
      const fixParsed = JSON.parse(doctorFix.stdout) as { ok: boolean; fixed: boolean };
      expect(fixParsed.ok).toBe(true);
      expect(fixParsed.fixed).toBe(true);
    }, 30_000);
  });
}
