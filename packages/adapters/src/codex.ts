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
import type { AdapterContext, AgentAdapter } from "./types.ts";

function getCodexPaths(ctx: AdapterContext): { skillsDir: string; rulesFile: string } {
  return {
    skillsDir: path.join(ctx.destBase, ".agents", "skills"),
    rulesFile:
      ctx.scope === "project"
        ? path.join(ctx.destBase, "AGENTS.md")
        : path.join(ctx.destBase, ".codex", "AGENTS.md"),
  };
}

export const codexAdapter: AgentAdapter = {
  id: "codex",
  aliases: [],
  displayName: "Codex",

  install(ctx) {
    const paths = getCodexPaths(ctx);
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
    ];

    return {
      adapter: "codex",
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
    const paths = getCodexPaths(ctx);
    const skills = selectSkills(ctx.manifest, ctx.profile);

    const actions: InstallAction[] = [
      ...uninstallSkillsFromDir(ctx.repoRoot, skills, paths.skillsDir, ctx.dryRun),
      uninstallManagedRulesBlock(paths.rulesFile, ctx.dryRun),
    ];

    return {
      adapter: "codex",
      scope: ctx.scope,
      destBase: path.resolve(ctx.destBase),
      dryRun: ctx.dryRun,
      ok: actions.every((a) => a.status !== "conflict"),
      actions,
    };
  },

  doctor(ctx) {
    const paths = getCodexPaths(ctx);
    const skills = selectSkills(ctx.manifest, ctx.profile);

    const checks: DoctorCheck[] = [
      ...inspectSkillsInDir(ctx.repoRoot, skills, paths.skillsDir),
      inspectManagedRulesBlock("rules:AGENTS.md", paths.rulesFile),
    ];

    return {
      adapter: "codex",
      scope: ctx.scope,
      destBase: path.resolve(ctx.destBase),
      ok: checks.every((c) => c.status === "ok"),
      checks,
    };
  },
};
