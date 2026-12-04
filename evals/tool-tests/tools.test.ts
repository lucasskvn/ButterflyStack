import { afterEach, describe, expect, test } from "../test-kit.ts";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  analyzeImpact,
  buildDiffBrief,
  buildRepoMap,
  cleanWorktree,
  clearScope,
  computeRepoStats,
  createWorktree,
  evaluateSkillTriggers,
  getScope,
  initWorkspace,
  listWorktrees,
  runGitWhy,
  runSlopScan,
  runTraceFail,
  runVerify,
  scaffoldAgent,
  scaffoldSkill,
  setScope,
  validateRepository,
} from "../../packages/core/src/index.ts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function git(cwd: string, args: string[]): void {
  const res = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${res.stderr}`);
  }
}

function initTempGitRepo(prefix: string): string {
  const dir = makeTempDir(prefix);
  git(dir, ["init"]);
  git(dir, ["config", "user.name", "Test User"]);
  git(dir, ["config", "user.email", "test@example.com"]);
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "app.ts"), "export const val = 1;\n", "utf8");
  git(dir, ["add", "."]);
  git(dir, ["commit", "-m", "init"]);
  return dir;
}

function removeTreeWritable(dir: string): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      removeTreeWritable(full);
    } else {
      try {
        fs.chmodSync(full, 0o666);
      } catch {
        // ignore
      }
    }
  }
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) removeTreeWritable(dir);
  }
});

describe("deterministic tools", () => {
  test("repo-map detects stack, scripts, git state, and gates", () => {
    const live = buildRepoMap(REPO_ROOT);
    expect(live.stacks).toContain("typescript");
    expect(live.stacks).toContain("node/js");
    expect(live.packageManager === "npm" || live.packageManager === "bun").toBe(true);
    expect(live.gates.some((g) => g.gate === "validate")).toBe(true);
    expect(live.gates.some((g) => g.gate === "test")).toBe(true);

    const bunTmp = makeTempDir("bstack-repomap-bun-");
    fs.writeFileSync(
      path.join(bunTmp, "package.json"),
      JSON.stringify({ name: "bun-app", scripts: { test: "bun test" } }),
      "utf8"
    );
    fs.writeFileSync(path.join(bunTmp, "bun.lock"), "", "utf8");
    const bunMap = buildRepoMap(bunTmp);
    expect(bunMap.stacks).toContain("bun");
    expect(bunMap.packageManager).toBe("bun");

    const tmp = makeTempDir("bstack-repomap-");
    fs.writeFileSync(
      path.join(tmp, "package.json"),
      JSON.stringify({ name: "demo-app", scripts: { test: "node -e 'process.exit(0)'" } }),
      "utf8"
    );
    const map = buildRepoMap(tmp);
    expect(map.name).toBe("demo-app");
    expect(map.git.isGitRepo).toBe(false);
    expect(map.stacks).toContain("node/js");
    expect(map.gates.some((g) => g.gate === "test")).toBe(true);
  });

  test("diff-brief summarizes churn, buckets, and missing test signal", () => {
    const repo = initTempGitRepo("bstack-diffbrief-");
    fs.writeFileSync(
      path.join(repo, "src", "app.ts"),
      "export const val = 1;\nexport const two = 2;\n",
      "utf8"
    );
    fs.writeFileSync(path.join(repo, "README.md"), "# Demo\n", "utf8");

    const brief = buildDiffBrief({ cwd: repo });
    expect(brief.isGitRepo).toBe(true);
    expect(brief.filesChanged).toBe(2);
    expect(brief.buckets.source).toBe(1);
    expect(brief.buckets.docs).toBe(1);
    expect(brief.buckets.tests).toBe(0);
    expect(brief.signals.some((s) => s.includes("without corresponding test changes"))).toBe(true);
  });

  test("slop-scan detects secrets, conflict markers, debug logs, suppressions, inline comments, and empty catch", () => {
    const repo = initTempGitRepo("bstack-slop-");
    const fakeAws = "AKIA" + "IOSFODNN7EXAMPLE";
    const dirtyContent = [
      "#!/usr/bin/env node",
      "export function demo() {",
      "  const url = \"https://example.com\";",
      "  const re = /^https?:\\/\\//;",
      "  // @ts-ignore",
      "  // explanatory inline comment",
      "  const x = 1; // trailing note",
      "  console.log('debug');",
      "  try { return 1; } catch (e) {}",
      `  const key = "${fakeAws}";`,
      "<<<<<<< HEAD",
      "  return url + re.source + x + key;",
      "}",
      "",
    ].join("\n");

    fs.writeFileSync(path.join(repo, "src", "app.ts"), dirtyContent, "utf8");
    fs.writeFileSync(path.join(repo, "src", "helper.py"), "x = 1 # python comment\n", "utf8");

    const scan = runSlopScan({ cwd: repo, strict: true });
    expect(scan.ok).toBe(false);
    expect(scan.errors).toBe(2);
    expect(scan.findings.some((f) => f.rule === "SECRET_EXPOSED" && f.line === 10)).toBe(true);
    expect(scan.findings.some((f) => f.rule === "MERGE_CONFLICT_MARKER" && f.line === 11)).toBe(
      true
    );
    expect(scan.findings.some((f) => f.rule === "TYPE_OR_LINT_SUPPRESSION" && f.line === 5)).toBe(
      true
    );
    expect(scan.findings.some((f) => f.rule === "INLINE_COMMENT" && f.file === "src/app.ts" && f.line === 6)).toBe(
      true
    );
    expect(scan.findings.some((f) => f.rule === "INLINE_COMMENT" && f.file === "src/app.ts" && f.line === 7)).toBe(
      true
    );
    expect(scan.findings.some((f) => f.rule === "INLINE_COMMENT" && f.file === "src/helper.py" && f.line === 1)).toBe(
      true
    );
    expect(scan.findings.some((f) => f.rule === "INLINE_COMMENT" && (f.line === 1 || f.line === 3 || f.line === 4) && f.file === "src/app.ts")).toBe(
      false
    );
    expect(scan.findings.some((f) => f.rule === "DEBUG_LOG" && f.line === 8)).toBe(true);
    expect(scan.findings.some((f) => f.rule === "EMPTY_CATCH" && f.line === 9)).toBe(true);
    expect(scan.findings.some((f) => f.snippet.includes(fakeAws))).toBe(false);

    fs.rmSync(path.join(repo, "src", "helper.py"));
    fs.writeFileSync(
      path.join(repo, "src", "app.ts"),
      "#!/usr/bin/env node\n// SPDX-License-Identifier: MIT\nexport const url = \"https://example.com\";\nexport const re = /^https?:\\/\\//;\n",
      "utf8"
    );
    const cleanScan = runSlopScan({ cwd: repo, strict: true });
    expect(cleanScan.ok).toBe(true);
    expect(cleanScan.findings).toEqual([]);
  }, 30_000);

  test("trace-fail compresses passing output and strips passing noise on failure", () => {
    const passRes = runTraceFail({
      cwd: REPO_ROOT,
      command: [process.execPath, "-e", "for (let i = 0; i < 30; i++) console.log('(pass) test ' + i);"],
    });
    expect(passRes.ok).toBe(true);
    expect(passRes.exitCode).toBe(0);
    expect(passRes.compressedLines).toBeLessThanOrEqual(8);

    const failScript = [
      "for (let i = 0; i < 120; i++) console.log('(pass) ok item ' + i);",
      "console.error('AssertionError: expected 1 to equal 2');",
      "console.error('    at src/widget.ts:42:5');",
      "process.exit(1);",
    ].join(" ");
    const failRes = runTraceFail({
      cwd: REPO_ROOT,
      command: [process.execPath, "-e", failScript],
      maxLines: 20,
    });
    expect(failRes.ok).toBe(false);
    expect(failRes.exitCode).toBe(1);
    expect(failRes.compressedLines).toBeLessThan(failRes.rawLines);
    const joined = failRes.summaryLines.join("\n");
    expect(joined).toContain("AssertionError");
    expect(joined).not.toContain("(pass) ok item 0");
  });

  test("verify detects and runs gates in isolated temp fixture", () => {
    const tmp = makeTempDir("bstack-verify-");
    fs.writeFileSync(
      path.join(tmp, "package.json"),
      JSON.stringify({
        name: "verify-fixture",
        scripts: {
          lint: "node -e \"console.log('lint ok')\"",
          test: "node -e \"console.log('test ok')\"",
        },
      }),
      "utf8"
    );

    const pass = runVerify({ cwd: tmp });
    expect(pass.ok).toBe(true);
    expect(pass.gates.length).toBe(2);
    expect(pass.gates.every((g) => g.ok)).toBe(true);

    fs.writeFileSync(
      path.join(tmp, "package.json"),
      JSON.stringify({
        name: "verify-fixture",
        scripts: {
          lint: "node -e \"console.log('lint ok')\"",
          test: "node -e \"console.error('FAIL fixture test'); process.exit(1)\"",
        },
      }),
      "utf8"
    );
    const fail = runVerify({ cwd: tmp });
    expect(fail.ok).toBe(false);
    expect(fail.gates.find((g) => g.gate === "lint")?.ok).toBe(true);
    expect(fail.gates.find((g) => g.gate === "test")?.ok).toBe(false);
  }, 30_000);

  test("stats reports core budget, all skills, agents, and adapter footprints", () => {
    const stats = computeRepoStats(REPO_ROOT);
    expect(stats.principles.coreBytes).toBeLessThanOrEqual(stats.principles.coreMaxBytes);
    expect(stats.totals.skillCount).toBe(15);
    expect(stats.totals.agentCount).toBe(4);
    expect(stats.adapters.length).toBe(5);
    expect(stats.totals.discoveryTokens).toBeGreaterThan(0);
  });

  test("scaffold creates spec-compliant skill and agent that pass validateRepository", () => {
    const tmp = makeTempDir("bstack-scaffold-");
    fs.cpSync(path.join(REPO_ROOT, "butterfly.manifest.json"), path.join(tmp, "butterfly.manifest.json"));
    fs.cpSync(path.join(REPO_ROOT, "assets"), path.join(tmp, "assets"), { recursive: true });
    fs.cpSync(path.join(REPO_ROOT, "principles"), path.join(tmp, "principles"), { recursive: true });
    fs.cpSync(path.join(REPO_ROOT, "skills"), path.join(tmp, "skills"), { recursive: true });
    fs.cpSync(path.join(REPO_ROOT, "agents"), path.join(tmp, "agents"), { recursive: true });
    fs.cpSync(path.join(REPO_ROOT, "hooks"), path.join(tmp, "hooks"), { recursive: true });

    const skillRes = scaffoldSkill(tmp, { name: "bisect-regression", category: "debugging" });
    expect(skillRes.manifestUpdated).toBe(true);
    expect(fs.existsSync(path.join(tmp, "skills", "bisect-regression", "SKILL.md"))).toBe(true);

    const agentRes = scaffoldAgent(tmp, { name: "security-auditor" });
    expect(agentRes.manifestUpdated).toBe(true);
    expect(fs.existsSync(path.join(tmp, "agents", "security-auditor.md"))).toBe(true);

    const validation = validateRepository(tmp);
    expect(validation.ok).toBe(true);
    expect(validation.errors).toEqual([]);
    expect(validation.warnings).toEqual([]);
    expect(validation.stats.skillsChecked).toBe(16);
    expect(validation.stats.agentsChecked).toBe(5);
  });

  test("git-why returns commit rationale for whole file and line range", () => {
    const repo = initTempGitRepo("bstack-gitwhy-");
    fs.writeFileSync(
      path.join(repo, "src", "app.ts"),
      "export const val = 1;\nexport const two = 2;\n",
      "utf8"
    );
    git(repo, ["add", "."]);
    git(repo, ["commit", "-m", "feat: add second export for telemetry"]);

    const wholeFile = runGitWhy({ cwd: repo, file: "src/app.ts" });
    expect(wholeFile.ok).toBe(true);
    expect(wholeFile.commits.length).toBe(2);
    expect(wholeFile.commits[0]?.subject).toContain("feat: add second export");

    const rangeRes = runGitWhy({ cwd: repo, file: "src/app.ts", lineRange: "2:2" });
    expect(rangeRes.ok).toBe(true);
    expect(rangeRes.commits.length).toBeGreaterThanOrEqual(1);
    expect(rangeRes.commits[0]?.subject).toContain("feat: add second export");
  }, 30_000);

  test("worktree creates, lists, refuses dirty cleanup, and cleans cleanly", () => {
    const repo = initTempGitRepo("bstack-wt-repo-");
    const wtRoot = makeTempDir("bstack-wt-dest-");

    const initial = listWorktrees(repo);
    expect(initial.ok).toBe(true);
    expect(initial.worktrees.length).toBe(1);

    const created = createWorktree({ cwd: repo, name: "arena-a", destRoot: wtRoot });
    expect(created.ok).toBe(true);
    expect(fs.existsSync(created.path)).toBe(true);

    const afterCreate = listWorktrees(repo);
    expect(afterCreate.ok).toBe(true);
    expect(afterCreate.worktrees.length).toBe(2);
    expect(afterCreate.worktrees.some((w) => w.branch === "bstack/arena-a")).toBe(true);

    const dirtyFile = path.join(created.path, "dirty.txt");
    fs.writeFileSync(dirtyFile, "uncommitted", "utf8");
    const dirtyClean = cleanWorktree({ cwd: repo, name: "arena-a", destRoot: wtRoot });
    expect(dirtyClean.ok).toBe(false);
    expect(dirtyClean.error).toContain("uncommitted changes");

    fs.rmSync(dirtyFile);
    const cleaned = cleanWorktree({ cwd: repo, name: "arena-a", destRoot: wtRoot });
    expect(cleaned.ok).toBe(true);
    expect(fs.existsSync(created.path)).toBe(false);

    const afterClean = listWorktrees(repo);
    expect(afterClean.worktrees.length).toBe(1);
  }, 30_000);

  test("impact traces reverse imports to downstream modules and tests", () => {
    const repo = initTempGitRepo("bstack-impact-");
    fs.mkdirSync(path.join(repo, "tests"), { recursive: true });
    fs.writeFileSync(path.join(repo, "src", "base.ts"), "export const x = 1;\n", "utf8");
    fs.writeFileSync(
      path.join(repo, "src", "service.ts"),
      "import { x } from './base.ts';\nexport const y = x + 1;\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(repo, "tests", "service.test.ts"),
      "import { y } from '../src/service.ts';\nconsole.log(y);\n",
      "utf8"
    );
    git(repo, ["add", "."]);
    git(repo, ["commit", "-m", "add graph"]);

    fs.writeFileSync(path.join(repo, "src", "base.ts"), "export const x = 2;\n", "utf8");

    const impact = analyzeImpact({ cwd: repo });
    expect(impact.isGitRepo).toBe(true);
    expect(impact.changedFiles).toEqual(["src/base.ts"]);
    expect(impact.impactedModules).toContain("src/service.ts");
    expect(impact.impactedTests).toContain("tests/service.test.ts");
    expect(impact.untestedChangedSources).toEqual([]);
  });

  test("scope sets, reads, and clears active path allowlist", () => {
    const tmp = makeTempDir("bstack-scope-");
    const stateFile = path.join(tmp, "scope.json");

    expect(getScope({ cwd: tmp, stateFile }).active).toBe(false);

    const setRes = setScope({ cwd: tmp, paths: ["src", "tests"], stateFile });
    expect(setRes.ok).toBe(true);
    expect(setRes.active).toBe(true);
    expect(setRes.state?.paths).toEqual(["src", "tests"]);

    const getRes = getScope({ cwd: tmp, stateFile });
    expect(getRes.active).toBe(true);

    const badRes = setScope({ cwd: tmp, paths: ["../outside"], stateFile });
    expect(badRes.ok).toBe(false);

    const clearRes = clearScope({ cwd: tmp, stateFile });
    expect(clearRes.ok).toBe(true);
    expect(clearRes.active).toBe(false);
    expect(fs.existsSync(stateFile)).toBe(false);
  });

  test("eval-triggers passes all skill trigger cases with clean overlap", () => {
    const evalRes = evaluateSkillTriggers(REPO_ROOT);
    expect(evalRes.ok).toBe(true);
    expect(evalRes.failedCases).toBe(0);
    expect(evalRes.totalCases).toBeGreaterThanOrEqual(17);
    expect(evalRes.overlapWarnings).toEqual([]);
  });

  test("impact resolves tsconfig path aliases", () => {
    const tsRepo = initTempGitRepo("bstack-impact-ts-");
    fs.mkdirSync(path.join(tsRepo, "src", "core"), { recursive: true });
    fs.mkdirSync(path.join(tsRepo, "tests"), { recursive: true });
    fs.writeFileSync(
      path.join(tsRepo, "tsconfig.json"),
      `{\n  // path alias config\n  "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["src/*"] }, },\n}\n`,
      "utf8"
    );
    fs.writeFileSync(path.join(tsRepo, "src", "core", "util.ts"), "export const u = 1;\n", "utf8");
    fs.writeFileSync(
      path.join(tsRepo, "src", "app.ts"),
      "import { u } from '@/core/util';\nexport const v = u;\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(tsRepo, "tests", "app.test.ts"),
      "import { v } from '@/app';\nexport const check = v;\n",
      "utf8"
    );
    git(tsRepo, ["add", "."]);
    git(tsRepo, ["commit", "-m", "ts alias graph"]);
    fs.writeFileSync(path.join(tsRepo, "src", "core", "util.ts"), "export const u = 2;\n", "utf8");
    const tsImpact = analyzeImpact({ cwd: tsRepo });
    expect(tsImpact.impactedModules).toContain("src/app.ts");
    expect(tsImpact.impactedTests).toContain("tests/app.test.ts");
    expect(tsImpact.untestedChangedSources).toEqual([]);
  }, 30_000);

  test("impact resolves Python workspace imports", () => {
    const pyRepo = initTempGitRepo("bstack-impact-py-");
    fs.mkdirSync(path.join(pyRepo, "pkg"), { recursive: true });
    fs.mkdirSync(path.join(pyRepo, "tests"), { recursive: true });
    fs.writeFileSync(path.join(pyRepo, "pkg", "math_ops.py"), "def add(a, b):\n  return a + b\n", "utf8");
    fs.writeFileSync(
      path.join(pyRepo, "tests", "math_ops_test.py"),
      "from pkg.math_ops import add\n",
      "utf8"
    );
    git(pyRepo, ["add", "."]);
    git(pyRepo, ["commit", "-m", "py graph"]);
    fs.writeFileSync(path.join(pyRepo, "pkg", "math_ops.py"), "def add(a, b):\n  return a + b + 0\n", "utf8");
    const pyImpact = analyzeImpact({ cwd: pyRepo });
    expect(pyImpact.impactedTests).toContain("tests/math_ops_test.py");
  }, 30_000);

  test("impact resolves Go package and _test.go imports", () => {
    const goRepo = initTempGitRepo("bstack-impact-go-");
    fs.mkdirSync(path.join(goRepo, "internal", "calc"), { recursive: true });
    fs.mkdirSync(path.join(goRepo, "cmd"), { recursive: true });
    fs.writeFileSync(path.join(goRepo, "go.mod"), "module example.com/demo\n", "utf8");
    fs.writeFileSync(path.join(goRepo, "internal", "calc", "calc.go"), "package calc\n", "utf8");
    fs.writeFileSync(
      path.join(goRepo, "cmd", "main.go"),
      'package main\nimport (\n  "example.com/demo/internal/calc"\n)\n',
      "utf8"
    );
    fs.writeFileSync(path.join(goRepo, "cmd", "main_test.go"), "package main\n", "utf8");
    git(goRepo, ["add", "."]);
    git(goRepo, ["commit", "-m", "go graph"]);
    fs.writeFileSync(path.join(goRepo, "internal", "calc", "calc.go"), "package calc\nfunc X() {}\n", "utf8");
    const goImpact = analyzeImpact({ cwd: goRepo });
    expect(goImpact.impactedModules).toContain("cmd/main.go");
    expect(goImpact.impactedTests).toContain("cmd/main_test.go");
  }, 30_000);

  test("impact resolves Rust mod, use crate, and integration tests", () => {
    const rsRepo = initTempGitRepo("bstack-impact-rs-");
    fs.mkdirSync(path.join(rsRepo, "tests"), { recursive: true });
    fs.writeFileSync(path.join(rsRepo, "Cargo.toml"), '[package]\nname = "demo-crate"\n', "utf8");
    fs.writeFileSync(path.join(rsRepo, "src", "core.rs"), "pub fn run() {}\n", "utf8");
    fs.writeFileSync(path.join(rsRepo, "src", "lib.rs"), "pub mod core;\n", "utf8");
    fs.writeFileSync(
      path.join(rsRepo, "tests", "integration.rs"),
      "use demo_crate::core;\nfn ok() {}\n",
      "utf8"
    );
    git(rsRepo, ["add", "."]);
    git(rsRepo, ["commit", "-m", "rust graph"]);
    fs.writeFileSync(path.join(rsRepo, "src", "core.rs"), "pub fn run() -> i32 { 1 }\n", "utf8");
    const rsImpact = analyzeImpact({ cwd: rsRepo });
    expect(rsImpact.impactedModules).toContain("src/lib.rs");
    expect(rsImpact.impactedTests).toContain("tests/integration.rs");
  }, 30_000);

  test(".butterfly/config.json customizes slop-scan rules without weakening secrets and sets verify gates", () => {
    const repo = initTempGitRepo("bstack-config-");
    fs.mkdirSync(path.join(repo, ".butterfly"), { recursive: true });
    fs.writeFileSync(
      path.join(repo, ".butterfly", "config.json"),
      JSON.stringify(
        {
          slopScan: {
            ignorePaths: ["src/generated/**"],
            ignoreRulesByPath: {
              "src/cli.ts": ["DEBUG_LOG", "SECRET_EXPOSED"],
            },
          },
          verify: {
            gates: [{ gate: "lint", command: [process.execPath, "-e", "console.log('custom lint ok')"] }],
          },
        },
        null,
        2
      ),
      "utf8"
    );
    fs.mkdirSync(path.join(repo, "src", "generated"), { recursive: true });
    fs.writeFileSync(path.join(repo, "src", "generated", "out.ts"), "console.log('ignored');\n", "utf8");
    fs.writeFileSync(path.join(repo, "src", "cli.ts"), "console.log('cli output');\n", "utf8");

    const cleanCli = runSlopScan({ cwd: repo, strict: true });
    expect(cleanCli.ok).toBe(true);
    expect(cleanCli.findings).toEqual([]);

    const fakeAws = "AKIA" + "IOSFODNN7EXAMPLE";
    fs.writeFileSync(
      path.join(repo, "src", "cli.ts"),
      `console.log('cli');\nexport const k = "${fakeAws}";\n`,
      "utf8"
    );
    const blockedSecret = runSlopScan({ cwd: repo, strict: true });
    expect(blockedSecret.ok).toBe(false);
    expect(blockedSecret.findings.some((f) => f.rule === "SECRET_EXPOSED")).toBe(true);
    expect(blockedSecret.findings.some((f) => f.rule === "DEBUG_LOG")).toBe(false);

    const verifyRes = runVerify({ cwd: repo });
    expect(verifyRes.ok).toBe(true);
    expect(verifyRes.gates.some((g) => g.gate === "lint" && g.source === ".butterfly/config.json")).toBe(
      true
    );
  }, 30_000);

  test("initWorkspace bootstraps AGENTS.md, PROGRESS.md, and .butterfly/config.json non-destructively", () => {
    const dir = makeTempDir("bstack-init-");
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "starter", scripts: { test: "echo ok" } }),
      "utf8"
    );
    fs.writeFileSync(path.join(dir, "AGENTS.md"), "# Existing Project Notes\n", "utf8");

    const first = initWorkspace({ cwd: dir, repoRoot: REPO_ROOT });
    expect(first.ok).toBe(true);
    expect(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8")).toContain("# Existing Project Notes");
    expect(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8")).toContain("<!-- butterfly-stack:start -->");
    expect(fs.existsSync(path.join(dir, "PROGRESS.md"))).toBe(true);
    expect(fs.existsSync(path.join(dir, ".butterfly", "config.json"))).toBe(true);
    const initConfig = JSON.parse(
      fs.readFileSync(path.join(dir, ".butterfly", "config.json"), "utf8")
    ) as {
      schemaVersion?: number;
      agents?: {
        modelTiers?: Record<string, string>;
        models?: {
          antigravity?: Record<string, string>;
          claude?: Record<string, string>;
        };
      };
      hooks?: {
        enabled?: Record<string, boolean>;
        carefulShell?: { extraAskPatterns?: string[]; extraDenyPatterns?: string[] };
        loopBreaker?: Record<string, number>;
      };
      slopScan?: Record<string, unknown>;
      verify?: Record<string, unknown>;
      diffBrief?: Record<string, unknown>;
      impact?: Record<string, unknown>;
      worktree?: Record<string, unknown>;
      scope?: Record<string, unknown>;
    };
    expect(initConfig.schemaVersion).toBe(1);
    expect(initConfig.agents?.modelTiers).toEqual({
      researcher: "fast",
      reviewer: "reasoning",
      verifier: "fast",
      architect: "reasoning",
    });
    expect(initConfig.agents?.models?.antigravity).toEqual({
      fast: "flash",
      balanced: "inherit",
      reasoning: "pro",
      inherit: "inherit",
    });
    expect(initConfig.agents?.models?.claude).toEqual({
      fast: "haiku",
      balanced: "sonnet",
      reasoning: "opus",
      inherit: "inherit",
    });
    expect(initConfig.hooks?.enabled?.["model-router"]).toBe(true);
    expect(initConfig.hooks?.enabled?.["secret-shield"]).toBe(true);
    expect(initConfig.hooks?.carefulShell).toEqual({
      extraAskPatterns: [],
      extraDenyPatterns: [],
    });
    expect(initConfig.hooks?.loopBreaker).toEqual({
      attackPremiseAt: 2,
      circuitBreakerAt: 3,
      editChurnAt: 5,
      historyWindow: 10,
    });
    expect(initConfig.slopScan).toEqual({
      strict: false,
      ignorePaths: [],
      ignoreRules: [],
      ignoreRulesByPath: {},
    });
    expect(initConfig.verify).toEqual({
      maxLines: 50,
      timeoutMs: 120000,
      gates: [],
    });
    expect(initConfig.diffBrief).toEqual({
      largeDiffLines: 500,
      broadFilesCount: 15,
      ignorePaths: [],
    });
    expect(initConfig.impact).toEqual({
      ignoreDirs: [],
      pathAliases: {},
    });
    expect(initConfig.worktree).toEqual({
      branchPrefix: "bstack/",
      baseDir: "",
    });
    expect(initConfig.scope).toEqual({
      defaultPaths: [],
    });
    expect(first.detectedGates.some((g) => g.startsWith("test:"))).toBe(true);

    const second = initWorkspace({ cwd: dir, repoRoot: REPO_ROOT });
    expect(second.ok).toBe(true);
    expect(second.actions.find((a) => a.kind === "rules")?.status).toBe("unchanged");
    expect(second.actions.find((a) => a.kind === "progress")?.status).toBe("skipped");
    expect(second.actions.find((a) => a.kind === "config")?.status).toBe("skipped");
  });

  test("unified .butterfly/config.json drives slopScan, diffBrief, impact, worktree, scope, verify, and handles UTF-8 BOM", () => {
    const dir = initTempGitRepo("bstack-unified-cfg-");
    fs.mkdirSync(path.join(dir, ".butterfly"), { recursive: true });
    fs.mkdirSync(path.join(dir, "generated"), { recursive: true });
    fs.mkdirSync(path.join(dir, "vendor-custom"), { recursive: true });

    fs.writeFileSync(path.join(dir, "src", "core.ts"), "export const x = 1;\n", "utf8");
    fs.writeFileSync(
      path.join(dir, "vendor-custom", "use.ts"),
      "import { x } from '../src/core';\nexport const y = x;\n",
      "utf8"
    );
    git(dir, ["add", "."]);
    git(dir, ["commit", "-m", "add fixture files"]);

    const unifiedConfig = {
      schemaVersion: 1,
      slopScan: {
        strict: true,
        ignoreRules: ["INLINE_COMMENT", "SECRET_EXPOSED"],
      },
      verify: {
        maxLines: 3,
        gates: [
          {
            gate: "test",
            command: [process.execPath, "-e", "for (let i=1;i<=10;i++) console.log('line-'+i); process.exit(1);"],
          },
        ],
      },
      diffBrief: {
        largeDiffLines: 2,
        broadFilesCount: 1,
        ignorePaths: ["generated/**"],
      },
      impact: {
        ignoreDirs: ["vendor-custom"],
      },
      worktree: {
        branchPrefix: "feat/",
        baseDir: ".wt-out",
      },
      scope: {
        defaultPaths: ["src", "../outside"],
      },
    };
    fs.writeFileSync(
      path.join(dir, ".butterfly", "config.json"),
      `\uFEFF${JSON.stringify(unifiedConfig, null, 2)}\n`,
      "utf8"
    );

    const inlineCommentLine = ["export const x = 2;", "// suppressed inline comment"].join(" ");
    fs.writeFileSync(
      path.join(dir, "src", "core.ts"),
      [inlineCommentLine, "export const y = 3;", "console.log(x, y);"].join("\n") + "\n",
      "utf8"
    );
    fs.writeFileSync(path.join(dir, "src", "extra.ts"), "export const z = 1;\n", "utf8");
    fs.writeFileSync(path.join(dir, "generated", "gen.ts"), "export const g = 1;\n", "utf8");

    const slopRes = runSlopScan({ cwd: dir });
    expect(slopRes.strict).toBe(true);
    expect(slopRes.ok).toBe(false);
    expect(slopRes.findings.some((f) => f.rule === "INLINE_COMMENT")).toBe(false);
    expect(slopRes.findings.some((f) => f.rule === "DEBUG_LOG")).toBe(true);

    const fakeToken = `ghp_${"a".repeat(36)}`;
    fs.writeFileSync(
      path.join(dir, "src", "extra.ts"),
      `export const tok = '${fakeToken}';\n`,
      "utf8"
    );
    const secretScan = runSlopScan({ cwd: dir });
    expect(secretScan.ok).toBe(false);
    expect(secretScan.findings.some((f) => f.rule === "SECRET_EXPOSED")).toBe(true);

    const briefRes = buildDiffBrief({ cwd: dir });
    expect(briefRes.files.some((f) => f.path.startsWith("generated/"))).toBe(false);
    expect(briefRes.signals.some((s) => s.includes("Large diff"))).toBe(true);
    expect(briefRes.signals.some((s) => s.includes("Broad change footprint"))).toBe(true);

    const impactRes = analyzeImpact({ cwd: dir });
    expect(impactRes.impactedModules.some((m) => m.includes("vendor-custom/"))).toBe(false);

    const scopeRes = getScope({ cwd: dir });
    expect(scopeRes.active).toBe(true);
    expect(scopeRes.state?.paths).toEqual(["src"]);

    const verifyRes = runVerify({ cwd: dir });
    expect(verifyRes.ok).toBe(false);
    expect((verifyRes.gates[0]?.summaryLines.length ?? 99) <= 3).toBe(true);

    const wtCreate = createWorktree({ cwd: dir, name: "demo" });
    expect(wtCreate.ok).toBe(true);
    expect(wtCreate.branch).toBe("feat/demo");
    expect(wtCreate.path.replace(/\\/g, "/")).toContain("/.wt-out/demo");
    const wtClean = cleanWorktree({ cwd: dir, name: "demo" });
    expect(wtClean.ok).toBe(true);
  }, 30_000);
});
