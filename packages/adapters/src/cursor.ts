import fs from "node:fs";
import path from "node:path";
import type { DoctorCheck, InstallAction } from "../../core/src/index.ts";
import {
  MANAGED_FILE_MARKER,
  composeRulesMarkdown,
  inspectSkillsInDir,
  installSkillsToDir,
  selectSkills,
  uninstallSkillsFromDir,
} from "./helpers.ts";
import {
  inspectCursorHooks,
  installCursorHooks,
  uninstallCursorHooks,
} from "./hooks-config.ts";
import {
  inspectMcpServerConfig,
  installMcpServerConfig,
  uninstallMcpServerConfig,
} from "./mcp-config.ts";
import type { AdapterContext, AgentAdapter } from "./types.ts";

function getCursorPaths(destBase: string): {
  skillsDir: string;
  ruleFile: string;
  hooksFile: string;
  mcpFile: string;
} {
  const cursorDir = path.join(destBase, ".cursor");
  return {
    skillsDir: path.join(cursorDir, "skills"),
    ruleFile: path.join(cursorDir, "rules", "butterfly-core.mdc"),
    hooksFile: path.join(cursorDir, "hooks.json"),
    mcpFile: path.join(cursorDir, "mcp.json"),
  };
}

function buildCursorMdc(rulesBody: string): string {
  return [
    "---",
    "description: ButterflyStack core software engineering principles and safety boundaries",
    "alwaysApply: true",
    "---",
    "",
    rulesBody.trim(),
    "",
    MANAGED_FILE_MARKER,
    "",
  ].join("\n");
}

function installCursorMdc(destFile: string, rulesBody: string, dryRun: boolean): InstallAction {
  const absDest = path.resolve(destFile);
  const desired = buildCursorMdc(rulesBody);

  if (fs.existsSync(absDest)) {
    const current = fs.readFileSync(absDest, "utf8").replace(/\r\n/g, "\n");
    if (!current.includes(MANAGED_FILE_MARKER)) {
      return {
        kind: "rules",
        target: absDest,
        status: "conflict",
        detail: "Existing unmanaged .mdc file prevents overwrite",
      };
    }
    if (current === desired) {
      return {
        kind: "rules",
        target: absDest,
        status: "unchanged",
        detail: "Managed Cursor rule already up to date",
      };
    }
    if (dryRun) {
      return {
        kind: "rules",
        target: absDest,
        status: "planned",
        detail: "Would update Cursor rule",
      };
    }
    fs.writeFileSync(absDest, desired, "utf8");
    return {
      kind: "rules",
      target: absDest,
      status: "updated",
      detail: "Updated Cursor rule",
    };
  }

  if (dryRun) {
    return {
      kind: "rules",
      target: absDest,
      status: "planned",
      detail: "Would create Cursor rule",
    };
  }

  fs.mkdirSync(path.dirname(absDest), { recursive: true });
  fs.writeFileSync(absDest, desired, "utf8");
  return {
    kind: "rules",
    target: absDest,
    status: "created",
    detail: "Created Cursor rule",
  };
}

function uninstallCursorMdc(destFile: string, dryRun: boolean): InstallAction {
  const absDest = path.resolve(destFile);
  if (!fs.existsSync(absDest)) {
    return {
      kind: "rules",
      target: absDest,
      status: "skipped",
      detail: "Cursor rule not installed",
    };
  }

  const current = fs.readFileSync(absDest, "utf8");
  if (!current.includes(MANAGED_FILE_MARKER)) {
    return {
      kind: "rules",
      target: absDest,
      status: "skipped",
      detail: "Unmanaged Cursor rule preserved",
    };
  }

  if (dryRun) {
    return {
      kind: "rules",
      target: absDest,
      status: "planned",
      detail: "Would remove Cursor rule",
    };
  }

  fs.unlinkSync(absDest);
  return {
    kind: "rules",
    target: absDest,
    status: "removed",
    detail: "Removed Cursor rule",
  };
}

function inspectCursorMdc(destFile: string): DoctorCheck {
  const absDest = path.resolve(destFile);
  if (!fs.existsSync(absDest)) {
    return {
      name: "rules:butterfly-core.mdc",
      target: absDest,
      status: "fail",
      detail: "Missing Cursor rule",
    };
  }

  const content = fs.readFileSync(absDest, "utf8");
  if (!content.includes(MANAGED_FILE_MARKER)) {
    return {
      name: "rules:butterfly-core.mdc",
      target: absDest,
      status: "warn",
      detail: "Unmanaged Cursor rule exists at target",
    };
  }

  if (!content.includes("alwaysApply: true")) {
    return {
      name: "rules:butterfly-core.mdc",
      target: absDest,
      status: "warn",
      detail: "Managed Cursor rule missing alwaysApply: true",
    };
  }

  return {
    name: "rules:butterfly-core.mdc",
    target: absDest,
    status: "ok",
    detail: "Managed Cursor rule present",
  };
}

export const cursorAdapter: AgentAdapter = {
  id: "cursor",
  aliases: [],
  displayName: "Cursor",

  install(ctx) {
    const paths = getCursorPaths(ctx.destBase);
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
      installCursorMdc(paths.ruleFile, rulesBody, ctx.dryRun),
      ...(ctx.withHooks
        ? [installCursorHooks(paths.hooksFile, ctx.repoRoot, ctx.dryRun, ctx.runtime)]
        : []),
      ...(ctx.withMcp
        ? [
            installMcpServerConfig(
              paths.mcpFile,
              ctx.repoRoot,
              ctx.dryRun,
              "Cursor mcp.json",
              ctx.runtime
            ),
          ]
        : []),
    ];

    return {
      adapter: "cursor",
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
    const paths = getCursorPaths(ctx.destBase);
    const skills = selectSkills(ctx.manifest, ctx.profile);

    const actions: InstallAction[] = [
      ...uninstallSkillsFromDir(ctx.repoRoot, skills, paths.skillsDir, ctx.dryRun),
      uninstallCursorMdc(paths.ruleFile, ctx.dryRun),
      uninstallCursorHooks(paths.hooksFile, ctx.dryRun),
      uninstallMcpServerConfig(paths.mcpFile, ctx.dryRun, "Cursor mcp.json"),
    ];

    return {
      adapter: "cursor",
      scope: ctx.scope,
      destBase: path.resolve(ctx.destBase),
      dryRun: ctx.dryRun,
      ok: actions.every((a) => a.status !== "conflict"),
      actions,
    };
  },

  doctor(ctx) {
    const paths = getCursorPaths(ctx.destBase);
    const skills = selectSkills(ctx.manifest, ctx.profile);

    const checks: DoctorCheck[] = [
      ...inspectSkillsInDir(ctx.repoRoot, skills, paths.skillsDir),
      inspectCursorMdc(paths.ruleFile),
      ...(ctx.withHooks ? [inspectCursorHooks(paths.hooksFile, ctx.repoRoot, ctx.runtime)] : []),
      ...(ctx.withMcp
        ? [inspectMcpServerConfig(paths.mcpFile, ctx.repoRoot, "Cursor mcp.json", ctx.runtime)]
        : []),
    ];

    return {
      adapter: "cursor",
      scope: ctx.scope,
      destBase: path.resolve(ctx.destBase),
      ok: checks.every((c) => c.status === "ok"),
      checks,
    };
  },
};
