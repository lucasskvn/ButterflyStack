import path from "node:path";
import type { DoctorCheck, InstallAction } from "../../core/src/index.ts";
import {
  composeRulesMarkdown,
  inspectAgentsInDir,
  inspectManagedRulesBlock,
  inspectSkillsInDir,
  installAgentsToDir,
  installManagedRulesBlock,
  installSkillsToDir,
  selectAgents,
  selectSkills,
  uninstallAgentsFromDir,
  uninstallManagedRulesBlock,
  uninstallSkillsFromDir,
} from "./helpers.ts";
import {
  inspectClaudeHooks,
  installClaudeHooks,
  uninstallClaudeHooks,
} from "./hooks-config.ts";
import {
  inspectMcpServerConfig,
  installMcpServerConfig,
  uninstallMcpServerConfig,
} from "./mcp-config.ts";
import type { AdapterContext, AgentAdapter } from "./types.ts";

function getClaudePaths(ctx: AdapterContext): {
  skillsDir: string;
  agentsDir: string;
  rulesFile: string;
  settingsFile: string;
  mcpFile: string;
} {
  const claudeDir = path.join(ctx.destBase, ".claude");
  return {
    skillsDir: path.join(claudeDir, "skills"),
    agentsDir: path.join(claudeDir, "agents"),
    rulesFile:
      ctx.scope === "project"
        ? path.join(ctx.destBase, "CLAUDE.md")
        : path.join(claudeDir, "CLAUDE.md"),
    settingsFile: path.join(claudeDir, "settings.json"),
    mcpFile:
      ctx.scope === "project"
        ? path.join(ctx.destBase, ".mcp.json")
        : path.join(claudeDir, "mcp.json"),
  };
}

export const claudeAdapter: AgentAdapter = {
  id: "claude",
  aliases: ["claude-code"],
  displayName: "Claude Code",

  install(ctx) {
    const paths = getClaudePaths(ctx);
    const skills = selectSkills(ctx.manifest, ctx.profile);
    const agents = selectAgents(ctx.manifest, ctx.profile);
    const rulesBody = composeRulesMarkdown(ctx.repoRoot, ctx.manifest);

    const actions: InstallAction[] = [
      ...installSkillsToDir(
        ctx.repoRoot,
        skills,
        paths.skillsDir,
        ctx.mode,
        ctx.manifest.version,
        ctx.dryRun
      ),
      ...installAgentsToDir(
        ctx.repoRoot,
        agents,
        paths.agentsDir,
        ctx.mode,
        ctx.dryRun,
        { target: "claude", configRoot: ctx.destBase }
      ),
      installManagedRulesBlock(paths.rulesFile, rulesBody, ctx.dryRun),
      ...(ctx.withHooks
        ? [installClaudeHooks(paths.settingsFile, ctx.repoRoot, ctx.dryRun, ctx.runtime)]
        : []),
      ...(ctx.withMcp
        ? [
            installMcpServerConfig(
              paths.mcpFile,
              ctx.repoRoot,
              ctx.dryRun,
              "Claude MCP config",
              ctx.runtime
            ),
          ]
        : []),
    ];

    return {
      adapter: "claude",
      scope: ctx.scope,
      mode: ctx.mode,
      profile: ctx.profile,
      destBase: path.resolve(ctx.destBase),
      dryRun: ctx.dryRun,
      ok: actions.every((a) => a.status !== "conflict"),
      actions,
    };
  },

  uninstall(ctx) {
    const paths = getClaudePaths(ctx);
    const skills = selectSkills(ctx.manifest, ctx.profile);
    const agents = selectAgents(ctx.manifest, ctx.profile);

    const actions: InstallAction[] = [
      ...uninstallSkillsFromDir(ctx.repoRoot, skills, paths.skillsDir, ctx.dryRun),
      ...uninstallAgentsFromDir(ctx.repoRoot, agents, paths.agentsDir, ctx.dryRun),
      uninstallManagedRulesBlock(paths.rulesFile, ctx.dryRun),
      uninstallClaudeHooks(paths.settingsFile, ctx.dryRun),
      uninstallMcpServerConfig(paths.mcpFile, ctx.dryRun, "Claude MCP config"),
    ];

    return {
      adapter: "claude",
      scope: ctx.scope,
      destBase: path.resolve(ctx.destBase),
      dryRun: ctx.dryRun,
      ok: actions.every((a) => a.status !== "conflict"),
      actions,
    };
  },

  doctor(ctx) {
    const paths = getClaudePaths(ctx);
    const skills = selectSkills(ctx.manifest, ctx.profile);
    const agents = selectAgents(ctx.manifest, ctx.profile);

    const checks: DoctorCheck[] = [
      ...inspectSkillsInDir(ctx.repoRoot, skills, paths.skillsDir),
      ...inspectAgentsInDir(ctx.repoRoot, agents, paths.agentsDir, {
        target: "claude",
        configRoot: ctx.destBase,
      }),
      inspectManagedRulesBlock("rules:CLAUDE.md", paths.rulesFile),
      ...(ctx.withHooks ? [inspectClaudeHooks(paths.settingsFile, ctx.repoRoot, ctx.runtime)] : []),
      ...(ctx.withMcp
        ? [inspectMcpServerConfig(paths.mcpFile, ctx.repoRoot, "Claude MCP config", ctx.runtime)]
        : []),
    ];

    return {
      adapter: "claude",
      scope: ctx.scope,
      destBase: path.resolve(ctx.destBase),
      ok: checks.every((c) => c.status === "ok"),
      checks,
    };
  },
};
