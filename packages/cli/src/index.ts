#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ALL_ADAPTERS, resolveAdapters } from "../../adapters/src/index.ts";
import {
  MANIFEST_FILENAME,
  analyzeImpact,
  buildDiffBrief,
  buildRepoMap,
  cleanWorktree,
  clearScope,
  computeRepoStats,
  createWorktree,
  evaluateHook,
  evaluateSkillTriggers,
  findRepoRoot,
  getScope,
  initWorkspace,
  listWorktrees,
  loadManifest,
  resolveEffectiveProjectConfig,
  runGitWhy,
  runSlopScan,
  runTraceFail,
  runVerify,
  scaffoldAgent,
  scaffoldSkill,
  setScope,
  validateRepository,
} from "../../core/src/index.ts";
import type { HookAdapterId, HookName, HooksRegistry } from "../../core/src/index.ts";
import { parseCliArgs } from "./args.ts";
import {
  formatConfigReport,
  formatDiffBrief,
  formatDoctorReports,
  formatGitWhy,
  formatImpact,
  formatInitResult,
  formatInstallResults,
  formatListReport,
  formatRepoMap,
  formatScaffoldResult,
  formatScope,
  formatSlopScan,
  formatStats,
  formatTraceFail,
  formatTriggerEval,
  formatUninstallResults,
  formatUsage,
  formatValidationReport,
  formatVerify,
  formatWorktreeAction,
  formatWorktreeList,
} from "./format.ts";

function resolveButterflyRoot(): string {
  let current = path.resolve(process.cwd());
  while (true) {
    if (fs.existsSync(path.join(current, MANIFEST_FILENAME))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  return findRepoRoot(moduleDir);
}

function resolveDestBase(scope: "project" | "global", explicitDest?: string): string {
  if (explicitDest !== undefined) {
    return path.resolve(explicitDest);
  }
  return scope === "project" ? path.resolve(process.cwd()) : path.resolve(os.homedir());
}

function resolveHookAdapter(raw?: string): HookAdapterId {
  if (!raw) return "generic";
  const key = raw.trim().toLowerCase();
  if (key === "antigravity" || key === "agy") return "antigravity";
  if (key === "claude" || key === "claude-code") return "claude";
  if (key === "cursor") return "cursor";
  if (key === "gemini" || key === "gemini-cli") return "gemini";
  if (key === "generic") return "generic";
  throw new Error(
    `Unknown hook adapter '${raw}'. Expected: antigravity, claude, cursor, gemini, or generic.`
  );
}

function resolveHookName(raw?: string): HookName {
  if (
    raw === "careful-shell" ||
    raw === "secret-shield" ||
    raw === "loop-breaker" ||
    raw === "freeze-scope" ||
    raw === "model-router"
  ) {
    return raw;
  }
  throw new Error(
    `Unknown or missing hook '${String(raw ?? "")}'. Expected: careful-shell, secret-shield, loop-breaker, freeze-scope, or model-router.`
  );
}

function main(argv: readonly string[]): number {
  let parsed;
  try {
    parsed = parseCliArgs(argv);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[FAIL] ${msg}`);
    console.error("Run 'bstack help' for usage.");
    return 1;
  }

  if (parsed.help || parsed.command === "help") {
    console.log(formatUsage());
    return 0;
  }

  const targetCwd = path.resolve(parsed.cwd ?? process.cwd());

  if (parsed.command === "repo-map") {
    const map = buildRepoMap(targetCwd);
    if (parsed.json) {
      console.log(JSON.stringify(map, null, 2));
    } else {
      console.log(formatRepoMap(map));
    }
    return 0;
  }

  if (parsed.command === "diff-brief") {
    const brief = buildDiffBrief({
      cwd: targetCwd,
      base: parsed.base,
      staged: parsed.staged,
    });
    if (parsed.json) {
      console.log(JSON.stringify(brief, null, 2));
    } else {
      console.log(formatDiffBrief(brief));
    }
    return brief.error ? 1 : 0;
  }

  if (parsed.command === "slop-scan") {
    const scan = runSlopScan({
      cwd: targetCwd,
      base: parsed.base,
      staged: parsed.staged,
      strict: parsed.strict ? true : undefined,
    });
    if (parsed.json) {
      console.log(JSON.stringify(scan, null, 2));
    } else {
      console.log(formatSlopScan(scan));
    }
    return scan.ok ? 0 : 1;
  }

  if (parsed.command === "trace-fail") {
    const command =
      parsed.passthroughArgs.length > 0 ? parsed.passthroughArgs : parsed.positionals;
    if (command.length === 0) {
      console.error("[FAIL] trace-fail requires a command after '--'. Example: bstack trace-fail -- bun test");
      return 1;
    }
    const trace = runTraceFail({
      cwd: targetCwd,
      command,
      maxLines: parsed.maxLines,
    });
    if (parsed.json) {
      console.log(JSON.stringify(trace, null, 2));
    } else {
      console.log(formatTraceFail(trace));
    }
    return trace.exitCode;
  }

  if (parsed.command === "verify") {
    const only = parsed.only ? parsed.only.split(",").filter((s) => s.trim().length > 0) : undefined;
    const verify = runVerify({
      cwd: targetCwd,
      only,
      maxLines: parsed.maxLines,
    });
    if (parsed.json) {
      console.log(JSON.stringify(verify, null, 2));
    } else {
      console.log(formatVerify(verify));
    }
    return verify.ok ? 0 : 1;
  }

  if (parsed.command === "hook") {
    let hookName: HookName;
    let adapterId: HookAdapterId;
    try {
      hookName = resolveHookName(parsed.positionals[0]);
      adapterId = resolveHookAdapter(parsed.adapter);
    } catch (err) {
      console.error(`[FAIL] ${err instanceof Error ? err.message : String(err)}`);
      return 1;
    }

    let rawText = parsed.input;
    if (rawText === undefined) {
      try {
        rawText = fs.readFileSync(0, "utf8");
      } catch {
        rawText = "{}";
      }
    }

    let payload: unknown;
    try {
      const cleanedText = rawText.replace(/^\uFEFF/, "");
      payload = cleanedText.trim().length > 0 ? JSON.parse(cleanedText) : {};
    } catch (err) {
      console.error(
        `[FAIL] Invalid hook JSON input: ${err instanceof Error ? err.message : String(err)}`
      );
      return 1;
    }

    const res = evaluateHook({
      hookName,
      adapter: adapterId,
      rawPayload: payload,
      stateFile: parsed.stateFile,
      scopeStateFile: parsed.stateFile,
    });
    console.log(JSON.stringify(res.output));
    return 0;
  }

  if (parsed.command === "impact") {
    const res = analyzeImpact({
      cwd: targetCwd,
      base: parsed.base,
      staged: parsed.staged,
    });
    if (parsed.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(formatImpact(res));
    }
    return res.error ? 1 : 0;
  }

  if (parsed.command === "scope") {
    const sub = parsed.positionals[0] ?? "get";
    let res;
    if (sub === "get") {
      res = getScope({ cwd: targetCwd, stateFile: parsed.stateFile });
    } else if (sub === "set") {
      res = setScope({
        cwd: targetCwd,
        paths: parsed.positionals.slice(1),
        stateFile: parsed.stateFile,
      });
    } else if (sub === "clear") {
      res = clearScope({ cwd: targetCwd, stateFile: parsed.stateFile });
    } else {
      console.error("[FAIL] Usage: bstack scope <get|set|clear> [paths...] [--cwd <dir>] [--state-file <path>]");
      return 1;
    }
    if (parsed.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(formatScope(res));
    }
    return res.ok ? 0 : 1;
  }

  if (parsed.command === "git-why") {
    const fileArg = parsed.positionals[0];
    if (!fileArg) {
      console.error("[FAIL] Usage: bstack git-why <file> [--line <start:end>] [--limit <n>] [--cwd <dir>]");
      return 1;
    }
    const res = runGitWhy({
      cwd: targetCwd,
      file: fileArg,
      lineRange: parsed.line,
      limit: parsed.limit,
    });
    if (parsed.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(formatGitWhy(res));
    }
    return res.ok ? 0 : 1;
  }

  if (parsed.command === "worktree") {
    const sub = parsed.positionals[0];
    if (sub === "list") {
      const res = listWorktrees(targetCwd);
      if (parsed.json) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(formatWorktreeList(res));
      }
      return res.ok ? 0 : 1;
    }
    if (sub === "create") {
      const name = parsed.positionals[1];
      if (!name) {
        console.error("[FAIL] Usage: bstack worktree create <name> [--base <ref>] [--dest <dir>] [--cwd <dir>]");
        return 1;
      }
      const res = createWorktree({
        cwd: targetCwd,
        name,
        base: parsed.base,
        destRoot: parsed.dest,
      });
      if (parsed.json) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(formatWorktreeAction(res));
      }
      return res.ok ? 0 : 1;
    }
    if (sub === "clean") {
      const name = parsed.positionals[1];
      if (!name) {
        console.error("[FAIL] Usage: bstack worktree clean <name> [--dest <dir>] [--cwd <dir>]");
        return 1;
      }
      const res = cleanWorktree({
        cwd: targetCwd,
        name,
        destRoot: parsed.dest,
      });
      if (parsed.json) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(formatWorktreeAction(res));
      }
      return res.ok ? 0 : 1;
    }
    console.error("[FAIL] Usage: bstack worktree <list|create|clean> [name] [--base <ref>] [--dest <dir>] [--cwd <dir>]");
    return 1;
  }

  let repoRoot: string;
  let manifest;
  try {
    repoRoot = resolveButterflyRoot();
    manifest = loadManifest(repoRoot);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[FAIL] ${msg}`);
    return 1;
  }

  if (parsed.version) {
    if (parsed.json) {
      console.log(JSON.stringify({ name: manifest.name, version: manifest.version }, null, 2));
    } else {
      console.log(`${manifest.displayName} v${manifest.version}`);
    }
    return 0;
  }

  if (parsed.command === "init") {
    const res = initWorkspace({
      cwd: targetCwd,
      repoRoot,
      dryRun: parsed.dryRun,
    });
    if (parsed.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(formatInitResult(res));
    }
    return res.ok ? 0 : 1;
  }

  if (parsed.command === "config") {
    const resolved = resolveEffectiveProjectConfig(targetCwd, manifest);
    if (parsed.json) {
      console.log(JSON.stringify(resolved, null, 2));
    } else {
      console.log(formatConfigReport(resolved));
    }
    return 0;
  }

  if (parsed.command === "validate") {
    const result = validateRepository(repoRoot);
    if (parsed.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(formatValidationReport(result));
    }
    return result.ok ? 0 : 1;
  }

  if (parsed.command === "stats") {
    const stats = computeRepoStats(repoRoot);
    if (parsed.json) {
      console.log(JSON.stringify(stats, null, 2));
    } else {
      console.log(formatStats(stats));
    }
    return 0;
  }

  if (parsed.command === "eval-triggers") {
    const evalRes = evaluateSkillTriggers(repoRoot);
    if (parsed.json) {
      console.log(JSON.stringify(evalRes, null, 2));
    } else {
      console.log(formatTriggerEval(evalRes));
    }
    return evalRes.ok ? 0 : 1;
  }

  if (parsed.command === "new") {
    const kind = parsed.positionals[0];
    const name = parsed.positionals[1];
    if ((kind !== "skill" && kind !== "agent") || !name) {
      console.error("[FAIL] Usage: bstack new <skill|agent> <kebab-name> [--category <cat>] [--dry-run]");
      return 1;
    }
    try {
      const scaffoldRes =
        kind === "skill"
          ? scaffoldSkill(repoRoot, { name, category: parsed.category, dryRun: parsed.dryRun })
          : scaffoldAgent(repoRoot, { name, dryRun: parsed.dryRun });
      if (parsed.json) {
        console.log(JSON.stringify(scaffoldRes, null, 2));
      } else {
        console.log(formatScaffoldResult(scaffoldRes));
      }
      return 0;
    } catch (err) {
      console.error(`[FAIL] ${err instanceof Error ? err.message : String(err)}`);
      return 1;
    }
  }

  if (parsed.command === "list") {
    let hookNames: string[] = [];
    const hooksPath = path.resolve(repoRoot, manifest.hooksFile);
    if (fs.existsSync(hooksPath)) {
      try {
        const reg = JSON.parse(fs.readFileSync(hooksPath, "utf8")) as Partial<HooksRegistry>;
        if (Array.isArray(reg.hooks)) {
          hookNames = reg.hooks.map((h) => h.name);
        }
      } catch {
      }
    }

    if (parsed.json) {
      console.log(
        JSON.stringify(
          {
            name: manifest.name,
            displayName: manifest.displayName,
            version: manifest.version,
            skills: manifest.skills,
            agents: manifest.agents,
            hooks: hookNames,
            adapters: ALL_ADAPTERS.map((a) => ({
              id: a.id,
              aliases: a.aliases,
              displayName: a.displayName,
            })),
          },
          null,
          2
        )
      );
    } else {
      console.log(formatListReport(manifest, ALL_ADAPTERS, hookNames));
    }
    return 0;
  }

  if (parsed.command === "install" || parsed.command === "uninstall") {
    if (!parsed.target) {
      console.error(
        `[FAIL] '${parsed.command}' requires --target <adapter[,adapter]|all>. Example: bstack ${parsed.command} --target claude`
      );
      return 1;
    }
  }

  const targetSpec = parsed.target ?? "all";
  let adapters;
  try {
    adapters = resolveAdapters(targetSpec);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[FAIL] ${msg}`);
    return 1;
  }

  const destBase = resolveDestBase(parsed.scope, parsed.dest);
  const ctx = {
    repoRoot,
    manifest,
    scope: parsed.scope,
    mode: parsed.mode,
    profile: parsed.profile,
    destBase,
    dryRun: parsed.dryRun,
    withHooks: parsed.withHooks,
    withMcp: parsed.withMcp,
    runtime: parsed.runtime,
  };

  if (parsed.command === "install") {
    const results = adapters.map((adapter) => adapter.install(ctx));
    const ok = results.every((r) => r.ok);
    if (parsed.json) {
      console.log(JSON.stringify({ ok, results }, null, 2));
    } else {
      console.log(formatInstallResults(results));
    }
    return ok ? 0 : 1;
  }

  if (parsed.command === "uninstall") {
    const results = adapters.map((adapter) => adapter.uninstall(ctx));
    const ok = results.every((r) => r.ok);
    if (parsed.json) {
      console.log(JSON.stringify({ ok, results }, null, 2));
    } else {
      console.log(formatUninstallResults(results));
    }
    return ok ? 0 : 1;
  }

  if (parsed.command === "doctor") {
    const initialReports = adapters.map((adapter) => adapter.doctor(ctx));
    if (!parsed.fix) {
      const ok = initialReports.every((r) => r.ok);
      if (parsed.json) {
        console.log(JSON.stringify({ ok, reports: initialReports }, null, 2));
      } else {
        console.log(formatDoctorReports(initialReports));
      }
      return ok ? 0 : 1;
    }

    const fixTargets = adapters.filter((_, idx) => {
      const rep = initialReports[idx];
      return rep ? !rep.ok : true;
    });
    const fixResults = fixTargets.map((adapter) => adapter.install(ctx));
    const finalReports = parsed.dryRun ? initialReports : adapters.map((adapter) => adapter.doctor(ctx));
    const ok = parsed.dryRun
      ? fixResults.every((r) => r.ok)
      : finalReports.every((r) => r.ok) && fixResults.every((r) => r.ok);

    if (parsed.json) {
      console.log(
        JSON.stringify(
          {
            ok,
            fixed: fixResults.length > 0,
            dryRun: parsed.dryRun,
            fixResults,
            reports: finalReports,
          },
          null,
          2
        )
      );
    } else {
      if (fixResults.length > 0) {
        console.log(formatInstallResults(fixResults));
      }
      console.log(formatDoctorReports(finalReports));
    }
    return ok ? 0 : 1;
  }

  return 1;
}

const exitCode = main(process.argv.slice(2));
process.exitCode = exitCode;
