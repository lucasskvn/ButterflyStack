import path from "node:path";
import type { DoctorCheck, InstallAction } from "../../core/src/index.ts";
import {
  composeRulesMarkdown,
  inspectManagedRulesBlock,
  inspectSkillsInDir,
  installManagedRulesBlock,
  installSkillsToDir,
  selectSkills,
  uninstallManagedRulesBlock,
  uninstallSkillsFromDir,
} from "./helpers.ts";
import {
  inspectMcpServerConfig,
  installMcpServerConfig,
  uninstallMcpServerConfig,
} from "./mcp-config.ts";
import type { AdapterContext, AgentAdapter } from "./types.ts";

function getGeminiPaths(ctx: AdapterContext): {
  skillsDir: string;
  rulesFile: string;
  settingsFile: string;
} {
  const geminiDir = path.join(ctx.destBase, ".gemini");
  return {
    skillsDir: path.join(geminiDir, "skills"),
    rulesFile:
      ctx.scope === "project"
        ? path.join(ctx.destBase, "GEMINI.md")
        : path.join(geminiDir, "GEMINI.md"),
    settingsFile: path.join(geminiDir, "settings.json"),
  };
}

export const geminiAdapter: AgentAdapter = {
  id: "gemini",
  aliases: ["gemini-cli"],
  displayName: "Gemini CLI",

  install(ctx) {
    const paths = getGeminiPaths(ctx);
    const skills = selectSkills(ctx.manifest, ctx.profile);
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
      installManagedRulesBlock(paths.rulesFile, rulesBody, ctx.dryRun),
      ...(ctx.withMcp
        ? [
            installMcpServerConfig(
              paths.settingsFile,
              ctx.repoRoot,
              ctx.dryRun,
              "Gemini settings.json MCP",
              ctx.runtime
            ),
          ]
        : []),
    ];

    return {
      adapter: "gemini",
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
    const paths = getGeminiPaths(ctx);
    const skills = selectSkills(ctx.manifest, ctx.profile);

    const actions: InstallAction[] = [
      ...uninstallSkillsFromDir(ctx.repoRoot, skills, paths.skillsDir, ctx.dryRun),
      uninstallManagedRulesBlock(paths.rulesFile, ctx.dryRun),
      uninstallMcpServerConfig(paths.settingsFile, ctx.dryRun, "Gemini settings.json MCP"),
    ];

    return {
      adapter: "gemini",
      scope: ctx.scope,
      destBase: path.resolve(ctx.destBase),
      dryRun: ctx.dryRun,
      ok: actions.every((a) => a.status !== "conflict"),
      actions,
    };
  },

  doctor(ctx) {
    const paths = getGeminiPaths(ctx);
    const skills = selectSkills(ctx.manifest, ctx.profile);

    const checks: DoctorCheck[] = [
      ...inspectSkillsInDir(ctx.repoRoot, skills, paths.skillsDir),
      inspectManagedRulesBlock("rules:GEMINI.md", paths.rulesFile),
      ...(ctx.withMcp
        ? [
            inspectMcpServerConfig(
              paths.settingsFile,
              ctx.repoRoot,
              "Gemini settings.json MCP",
              ctx.runtime
            ),
          ]
        : []),
    ];

    return {
      adapter: "gemini",
      scope: ctx.scope,
      destBase: path.resolve(ctx.destBase),
      ok: checks.every((c) => c.status === "ok"),
      checks,
    };
  },
};
