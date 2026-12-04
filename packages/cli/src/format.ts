import type { AgentAdapter } from "../../adapters/src/index.ts";
import type {
  ButterflyManifest,
  DiffBriefResult,
  DoctorCheckStatus,
  DoctorReport,
  GitWhyResult,
  ImpactResult,
  InitWorkspaceResult,
  InstallActionStatus,
  InstallResult,
  RepoMapResult,
  RepoStatsResult,
  ResolvedProjectConfig,
  ScaffoldResult,
  ScopeResult,
  SlopScanResult,
  TraceFailResult,
  TriggerEvalResult,
  UninstallResult,
  ValidationResult,
  VerifyResult,
  WorktreeActionResult,
  WorktreeListResult,
} from "../../core/src/index.ts";

export function formatUsage(): string {
  return [
    "ButterflyStack CLI (bstack)",
    "",
    "Usage:",
    "  bstack <command> [options]",
    "",
    "Registry & Installer Commands:",
    "  validate              Validate manifest, budgets, skills, agents, and links",
    "  list                  List skills, agents, hooks, and supported adapters",
    "  install               Install ButterflyStack into one or more target agents",
    "  uninstall             Remove ButterflyStack-managed assets from target agents",
    "  doctor [--fix]        Inspect installed target health (and refresh/repair with --fix)",
    "  init [--cwd <dir>]    Bootstrap AGENTS.md, PROGRESS.md, and .butterfly/config.json",
    "  config [--cwd <dir>]  Show effective resolved .butterfly/config.json settings",
    "  stats                 Show token & byte budget breakdown across skills and adapters",
    "  eval-triggers         Verify skill trigger accuracy and description overlap",
    "  new <skill|agent> <name> [--category <cat>] [--dry-run]",
    "                        Scaffold a spec-compliant skill or agent and register it",
    "",
    "Deterministic Engineering Tools:",
    "  repo-map [--cwd <dir>]                 Compact repo stack, git state, scripts, and gates",
    "  diff-brief [--cwd <dir>] [--base <ref> | --staged]",
    "                                         Summarize diff churn, buckets, and risk signals",
    "  impact [--cwd <dir>] [--base <ref> | --staged]",
    "                                         Analyze reverse imports to list impacted modules/tests",
    "  slop-scan [--cwd <dir>] [--base <ref> | --staged] [--strict]",
    "                                         Scan diff for secrets, inline comments, debug logs, TODOs",
    "  git-why <file> [--line <start:end>] [--limit <n>] [--cwd <dir>]",
    "                                         Show commit rationale & history for a file or lines",
    "  worktree <list|create|clean> [name] [--base <ref>] [--dest <dir>] [--cwd <dir>]",
    "                                         Manage isolated git worktrees for arena / swarm-slice",
    "  scope <get|set|clear> [paths...] [--cwd <dir>] [--state-file <path>]",
    "                                         Manage freeze-scope edit path allowlist",
    "  trace-fail [--max-lines <n>] -- <cmd>  Run command and compress passing noise / frames",
    "  verify [--cwd <dir>] [--only <gates>]  Auto-detect and run validate/typecheck/lint/test/build",
    "  hook <name> [--adapter <id>] [--input <json>] [--state-file <path>]",
    "                                         Run cross-agent guardrail hook (stdin or --input)",
    "  help                  Show this help message",
    "",
    "Common Options:",
    "  --target <list>       Adapter(s): antigravity, claude, cursor, codex, gemini, or all",
    "  --scope <scope>       Installation scope: project (default) or global",
    "  --mode <mode>         Installation mode: link (default) or copy",
    "  --profile <profile>   Content profile: core (default) or full",
    "  --runtime <runtime>   Hook/MCP runtime: auto (default), bun, or node",
    "  --dest <path>         Override install destination base directory",
    "  --with-hooks          Wire guardrail hook configs on antigravity, claude, and cursor",
    "  --with-mcp            Wire bstack-mcp server config on antigravity, claude, cursor, gemini",
    "  --fix                 Refresh drifted copies or missing hooks/MCP during doctor",
    "  --dry-run             Preview changes without writing to disk",
    "  --json                Emit machine-readable JSON output",
    "  -v, --version         Print version",
    "  -h, --help            Print help",
  ].join("\n");
}

export function formatValidationReport(result: ValidationResult): string {
  const lines: string[] = [];
  const statusTag = result.ok ? "[OK]" : "[FAIL]";
  lines.push(
    `${statusTag} ButterflyStack validation: ${result.errors.length} errors, ${result.warnings.length} warnings`
  );
  lines.push(
    `  core principles: ${result.stats.corePrinciplesBytes}/${result.stats.corePrinciplesMaxBytes} bytes`
  );
  lines.push(
    `  checked: ${result.stats.skillsChecked} skill(s), ${result.stats.agentsChecked} agent(s), ${result.stats.hooksChecked} hook(s)`
  );

  for (const warn of result.warnings) {
    lines.push(`  [WARN] ${warn.file} (${warn.code}): ${warn.message}`);
  }
  for (const err of result.errors) {
    lines.push(`  [FAIL] ${err.file} (${err.code}): ${err.message}`);
  }

  return lines.join("\n");
}

export function formatListReport(
  manifest: ButterflyManifest,
  adapters: readonly AgentAdapter[],
  hookNames: readonly string[] = []
): string {
  const lines: string[] = [];
  lines.push(`${manifest.displayName} v${manifest.version}`);
  lines.push("");
  lines.push("Skills:");
  for (const skill of manifest.skills) {
    lines.push(`  - ${skill.name} [${skill.category}] (${skill.profiles.join(", ")}) -> ${skill.path}`);
  }
  lines.push("");
  lines.push("Agents:");
  for (const agent of manifest.agents) {
    const tierSuffix = agent.modelTier ? ` [${agent.modelTier}]` : "";
    lines.push(
      `  - ${agent.name} (${agent.profiles.join(", ")})${tierSuffix} -> ${agent.path}`
    );
  }
  if (hookNames.length > 0) {
    lines.push("");
    lines.push("Hooks:");
    for (const hook of hookNames) {
      lines.push(`  - ${hook}`);
    }
  }
  lines.push("");
  lines.push("Adapters:");
  for (const adapter of adapters) {
    const aliasText = adapter.aliases.length > 0 ? ` (aliases: ${adapter.aliases.join(", ")})` : "";
    lines.push(`  - ${adapter.id}${aliasText}: ${adapter.displayName}`);
  }
  return lines.join("\n");
}

function actionTag(status: InstallActionStatus): string {
  switch (status) {
    case "created":
    case "updated":
    case "removed":
    case "unchanged":
      return "[OK]";
    case "planned":
      return "[DRY-RUN]";
    case "skipped":
      return "[SKIP]";
    case "conflict":
      return "[FAIL]";
  }
}

export function formatInstallResults(results: readonly InstallResult[]): string {
  const lines: string[] = [];
  for (const res of results) {
    const headerTag = res.ok ? (res.dryRun ? "[DRY-RUN]" : "[OK]") : "[FAIL]";
    lines.push(
      `${headerTag} install ${res.adapter} (scope=${res.scope}, mode=${res.mode}, profile=${res.profile}) -> ${res.destBase}`
    );
    for (const action of res.actions) {
      lines.push(
        `  ${actionTag(action.status)} ${action.kind}: ${action.target} (${action.status}: ${action.detail})`
      );
    }
  }
  return lines.join("\n");
}

export function formatUninstallResults(results: readonly UninstallResult[]): string {
  const lines: string[] = [];
  for (const res of results) {
    const headerTag = res.ok ? (res.dryRun ? "[DRY-RUN]" : "[OK]") : "[FAIL]";
    lines.push(
      `${headerTag} uninstall ${res.adapter} (scope=${res.scope}) -> ${res.destBase}`
    );
    for (const action of res.actions) {
      lines.push(
        `  ${actionTag(action.status)} ${action.kind}: ${action.target} (${action.status}: ${action.detail})`
      );
    }
  }
  return lines.join("\n");
}

function doctorTag(status: DoctorCheckStatus): string {
  switch (status) {
    case "ok":
      return "[OK]";
    case "warn":
      return "[WARN]";
    case "fail":
      return "[FAIL]";
  }
}

export function formatDoctorReports(reports: readonly DoctorReport[]): string {
  const lines: string[] = [];
  for (const rep of reports) {
    const headerTag = rep.ok ? "[OK]" : "[FAIL]";
    lines.push(`${headerTag} doctor ${rep.adapter} (scope=${rep.scope}) -> ${rep.destBase}`);
    for (const check of rep.checks) {
      lines.push(`  ${doctorTag(check.status)} ${check.name}: ${check.target} (${check.detail})`);
    }
  }
  return lines.join("\n");
}

export function formatRepoMap(map: RepoMapResult): string {
  const lines: string[] = [];
  lines.push(`Repo Map: ${map.name} (${map.cwd})`);
  lines.push(`  Stacks: ${map.stacks.length > 0 ? map.stacks.join(", ") : "none detected"}`);
  lines.push(`  Package manager: ${map.packageManager ?? "none"}`);
  if (map.git.isGitRepo) {
    lines.push(
      `  Git: branch=${map.git.branch ?? "?"} sha=${map.git.headSha ?? "none"} dirty=${map.git.dirtyCount} untracked=${map.git.untrackedCount}`
    );
  } else {
    lines.push("  Git: not a git repository");
  }
  lines.push(`  Top entries: ${map.topEntries.join(", ") || "(empty)"}`);
  if (map.entryPoints.length > 0) {
    lines.push(`  Entry points: ${map.entryPoints.join(", ")}`);
  }
  if (map.gates.length > 0) {
    lines.push("  Detected gates:");
    for (const g of map.gates) {
      lines.push(`    - ${g.gate}: ${g.command.join(" ")} (${g.source})`);
    }
  }
  return lines.join("\n");
}

export function formatDiffBrief(brief: DiffBriefResult): string {
  if (brief.error) {
    return `[FAIL] diff-brief: ${brief.error}`;
  }
  const lines: string[] = [];
  lines.push(
    `[OK] diff-brief (${brief.mode}${brief.baseRef ? `:${brief.baseRef}` : ""}): ${brief.filesChanged} file(s), +${brief.insertions} / -${brief.deletions}`
  );
  lines.push(
    `  buckets: source=${brief.buckets.source} tests=${brief.buckets.tests} docs=${brief.buckets.docs} config=${brief.buckets.config}`
  );
  if (brief.signals.length > 0) {
    lines.push("  signals:");
    for (const s of brief.signals) {
      lines.push(`    - ${s}`);
    }
  }
  if (brief.files.length > 0) {
    lines.push("  files:");
    for (const f of brief.files.slice(0, 20)) {
      const tag = f.untracked ? "untracked" : `+${f.insertions}/-${f.deletions}`;
      lines.push(`    - [${f.bucket}] ${f.path} (${tag})`);
    }
    if (brief.files.length > 20) {
      lines.push(`    ... (${brief.files.length - 20} more)`);
    }
  }
  return lines.join("\n");
}

export function formatSlopScan(scan: SlopScanResult): string {
  if (scan.error) {
    return `[FAIL] slop-scan: ${scan.error}`;
  }
  const lines: string[] = [];
  const tag = scan.ok ? "[OK]" : "[FAIL]";
  lines.push(
    `${tag} slop-scan: ${scan.errors} error(s), ${scan.warnings} warning(s) across ${scan.scannedLines} added line(s)`
  );
  for (const f of scan.findings) {
    const level = f.severity === "error" ? "[FAIL]" : "[WARN]";
    lines.push(`  ${level} ${f.file}:${f.line} (${f.rule}): ${f.message}`);
    if (f.snippet) {
      lines.push(`         ${f.snippet}`);
    }
  }
  return lines.join("\n");
}

export function formatTraceFail(trace: TraceFailResult): string {
  const tag = trace.ok ? "[OK]" : "[FAIL]";
  const lines: string[] = [];
  lines.push(
    `${tag} trace-fail (${trace.command.join(" ")}) exit=${trace.exitCode} in ${trace.durationMs}ms (lines: ${trace.rawLines} -> ${trace.compressedLines})`
  );
  for (const line of trace.summaryLines) {
    lines.push(`  ${line}`);
  }
  return lines.join("\n");
}

export function formatVerify(verify: VerifyResult): string {
  const tag = verify.ok ? "[OK]" : "[FAIL]";
  const lines: string[] = [];
  lines.push(`${tag} verify (${verify.cwd}) in ${verify.durationMs}ms`);
  if (verify.message) {
    lines.push(`  ${verify.message}`);
  }
  for (const gate of verify.gates) {
    const gTag = gate.ok ? "[OK]" : "[FAIL]";
    lines.push(
      `  ${gTag} ${gate.gate}: ${gate.command.join(" ")} (exit=${gate.exitCode}, ${gate.durationMs}ms)`
    );
    if (!gate.ok) {
      for (const line of gate.summaryLines.slice(0, 15)) {
        lines.push(`       ${line}`);
      }
    }
  }
  return lines.join("\n");
}

export function formatStats(stats: RepoStatsResult): string {
  const lines: string[] = [];
  lines.push(`ButterflyStack v${stats.version} Token & Byte Stats`);
  lines.push(
    `  Core principles: ${stats.principles.coreBytes}/${stats.principles.coreMaxBytes} bytes (${stats.principles.coreUtilizationPct}%, ~${stats.principles.coreTokens} tokens)`
  );
  lines.push(
    `  Safety rules:    ${stats.principles.safetyBytes} bytes (~${stats.principles.safetyTokens} tokens)`
  );
  lines.push("");
  lines.push(`Skills (${stats.totals.skillCount}):`);
  for (const s of stats.skills) {
    lines.push(
      `  - ${s.name} [${s.category}]: discovery ~${s.discoveryTokens}t | SKILL.md ${s.skillMdLines}L (~${s.skillMdTokens}t) | aux ~${s.auxTokens}t`
    );
  }
  lines.push("");
  lines.push(`Agents (${stats.totals.agentCount}):`);
  for (const a of stats.agents) {
    lines.push(`  - ${a.name}: ${a.lines}L (${a.bytes}B, ~${a.tokens}t)`);
  }
  lines.push("");
  lines.push("Estimated Always-On Footprint per Adapter (rules + skill discovery):");
  for (const ad of stats.adapters) {
    lines.push(`  - ${ad.adapter}: ${ad.alwaysOnBytes} bytes (~${ad.alwaysOnTokens} tokens)`);
  }
  return lines.join("\n");
}

export function formatScaffoldResult(res: ScaffoldResult): string {
  const tag = res.dryRun ? "[DRY-RUN]" : "[OK]";
  const lines: string[] = [];
  lines.push(`${tag} scaffold ${res.kind} '${res.name}'`);
  for (const f of res.filesCreated) {
    lines.push(`  ${res.dryRun ? "[DRY-RUN]" : "[OK]"} ${f}`);
  }
  lines.push(`  manifest updated: ${res.manifestUpdated ? "yes" : "no"}`);
  return lines.join("\n");
}

export function formatGitWhy(res: GitWhyResult): string {
  if (!res.ok) {
    return `[FAIL] git-why: ${res.error ?? "Unknown error"}`;
  }
  const rangeNote = res.lineRange ? ` (lines ${res.lineRange})` : "";
  const lines: string[] = [
    `[OK] git-why ${res.file}${rangeNote}: ${res.commits.length} commit(s)`,
  ];
  for (const c of res.commits) {
    lines.push(`  - ${c.shortSha} (${c.date}, ${c.author}): ${c.subject}`);
    if (c.body) {
      const firstBodyLine = c.body.split(/\r?\n/)[0]?.trim() ?? "";
      if (firstBodyLine) {
        lines.push(`      ${firstBodyLine}`);
      }
    }
  }
  return lines.join("\n");
}

export function formatWorktreeList(res: WorktreeListResult): string {
  if (!res.ok) {
    return `[FAIL] worktree list: ${res.error ?? "Unknown error"}`;
  }
  const lines: string[] = [
    `[OK] worktrees (${res.repoRoot}): ${res.worktrees.length} active`,
  ];
  for (const wt of res.worktrees) {
    const label = wt.branch ? `branch=${wt.branch}` : wt.detached ? "detached" : "bare";
    lines.push(`  - ${wt.path} [${label}] (${wt.head.slice(0, 7)})`);
  }
  return lines.join("\n");
}

export function formatWorktreeAction(res: WorktreeActionResult): string {
  if (!res.ok) {
    return `[FAIL] worktree ${res.action} '${res.name}': ${res.error ?? res.detail}`;
  }
  return `[OK] worktree ${res.action} '${res.name}': ${res.detail}`;
}

export function formatImpact(res: ImpactResult): string {
  if (res.error) {
    return `[FAIL] impact: ${res.error}`;
  }
  const lines: string[] = [
    `[OK] impact (${res.cwd}): ${res.changedFiles.length} changed, ${res.impactedModules.length} impacted module(s), ${res.impactedTests.length} impacted test(s)`,
  ];
  if (res.impactedModules.length > 0) {
    lines.push("  impacted modules:");
    for (const m of res.impactedModules) lines.push(`    - ${m}`);
  }
  if (res.impactedTests.length > 0) {
    lines.push("  impacted tests:");
    for (const t of res.impactedTests) lines.push(`    - ${t}`);
  }
  if (res.untestedChangedSources.length > 0) {
    lines.push("  untested changed sources:");
    for (const u of res.untestedChangedSources) lines.push(`    - [WARN] ${u}`);
  }
  return lines.join("\n");
}

export function formatScope(res: ScopeResult): string {
  const tag = res.ok ? "[OK]" : "[FAIL]";
  return `${tag} scope ${res.action}: ${res.error ?? res.detail}`;
}

export function formatTriggerEval(res: TriggerEvalResult): string {
  const tag = res.ok ? "[OK]" : "[FAIL]";
  const lines: string[] = [
    `${tag} eval-triggers: ${res.passedCases}/${res.totalCases} passed, ${res.overlapWarnings.length} overlap warning(s)`,
  ];
  for (const w of res.overlapWarnings) {
    lines.push(`  [WARN] overlap ${w.skillA} <-> ${w.skillB}: jaccard=${w.jaccard}`);
  }
  for (const c of res.cases) {
    if (!c.ok) {
      lines.push(`  [FAIL] ${c.id}: ${c.reason}`);
    }
  }
  return lines.join("\n");
}

export function formatInitResult(res: InitWorkspaceResult): string {
  const tag = res.dryRun ? "[DRY-RUN]" : res.ok ? "[OK]" : "[FAIL]";
  const lines: string[] = [`${tag} init (${res.cwd})`];
  for (const a of res.actions) {
    lines.push(`  ${actionTag(a.status)} ${a.kind}: ${a.path} (${a.status}: ${a.detail})`);
  }
  if (res.detectedGates.length > 0) {
    lines.push(`  detected gates: ${res.detectedGates.join(", ")}`);
  }
  if (res.recommendedGate) {
    lines.push(`  next: ${res.recommendedGate}`);
  }
  return lines.join("\n");
}

export function formatConfigReport(resolved: ResolvedProjectConfig): string {
  const { config } = resolved;
  const tiers = Object.entries(config.agents.modelTiers)
    .map(([name, tier]) => `${name}=${tier}`)
    .join(", ");
  const hooks = Object.entries(config.hooks.enabled)
    .map(([name, enabled]) => `${name}:${enabled ? "on" : "off"}`)
    .join(", ");
  return [
    `[OK] config (${resolved.configPath}) [${resolved.exists ? "file" : "defaults"}]`,
    `  schemaVersion: ${config.schemaVersion}`,
    `  agents.modelTiers: ${tiers || "(none)"}`,
    `  agents.models.antigravity: ${JSON.stringify(config.agents.models.antigravity)}`,
    `  agents.models.claude: ${JSON.stringify(config.agents.models.claude)}`,
    `  hooks.enabled: ${hooks}`,
    `  hooks.loopBreaker: attack=${config.hooks.loopBreaker.attackPremiseAt}, circuit=${config.hooks.loopBreaker.circuitBreakerAt}, editChurn=${config.hooks.loopBreaker.editChurnAt}, window=${config.hooks.loopBreaker.historyWindow}`,
    `  slopScan: strict=${config.slopScan.strict}, ignorePaths=${config.slopScan.ignorePaths.length}, ignoreRules=${config.slopScan.ignoreRules.length}`,
    `  verify: maxLines=${config.verify.maxLines}, timeoutMs=${config.verify.timeoutMs}, customGates=${config.verify.gates.length}`,
    `  diffBrief: largeDiffLines=${config.diffBrief.largeDiffLines}, broadFilesCount=${config.diffBrief.broadFilesCount}, ignorePaths=${config.diffBrief.ignorePaths.length}`,
    `  impact: ignoreDirs=${config.impact.ignoreDirs.length}, pathAliases=${Object.keys(config.impact.pathAliases).length}`,
    `  worktree: branchPrefix=${config.worktree.branchPrefix}, baseDir=${config.worktree.baseDir || "(default)"}`,
    `  scope.defaultPaths: ${config.scope.defaultPaths.join(", ") || "(none)"}`,
  ].join("\n");
}
