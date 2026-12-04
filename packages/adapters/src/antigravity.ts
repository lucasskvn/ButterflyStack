import fs from "node:fs";
import path from "node:path";
import { safeRemoveLink } from "../../core/src/index.ts";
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
  inspectAntigravityHooks,
  installAntigravityHooks,
  uninstallAntigravityHooks,
} from "./hooks-config.ts";
import {
  inspectMcpServerConfig,
  installMcpServerConfig,
  uninstallMcpServerConfig,
} from "./mcp-config.ts";
import type { AdapterContext, AgentAdapter } from "./types.ts";

function buildAntigravityPluginJson(ctx: AdapterContext): string {
  const payload = {
    name: ctx.manifest.name,
    displayName: ctx.manifest.displayName,
    version: ctx.manifest.version,
    description: ctx.manifest.description,
    author: ctx.manifest.author,
    repository: ctx.manifest.repository,
    logo: "assets/logo.svg",
    suggestedPrompts: ctx.manifest.suggestedPrompts.slice(0, 3),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

function writeManagedBundleFile(
  destFile: string,
  content: string,
  kind: InstallAction["kind"],
  dryRun: boolean
): InstallAction {
  const absDest = path.resolve(destFile);
  if (fs.existsSync(absDest)) {
    const existing = fs.readFileSync(absDest, "utf8").replace(/\r\n/g, "\n");
    if (existing === content.replace(/\r\n/g, "\n")) {
      return {
        kind,
        target: absDest,
        status: "unchanged",
        detail: "Up to date",
      };
    }
    if (dryRun) {
      return {
        kind,
        target: absDest,
        status: "planned",
        detail: "Would update file",
      };
    }
    fs.writeFileSync(absDest, content, "utf8");
    return {
      kind,
      target: absDest,
      status: "updated",
      detail: "Updated file",
    };
  }

  if (dryRun) {
    return {
      kind,
      target: absDest,
      status: "planned",
      detail: "Would create file",
    };
  }

  fs.mkdirSync(path.dirname(absDest), { recursive: true });
  fs.writeFileSync(absDest, content, "utf8");
  return {
    kind,
    target: absDest,
    status: "created",
    detail: "Created file",
  };
}

function copyAssetFile(
  srcFile: string,
  destFile: string,
  dryRun: boolean
): InstallAction {
  const absDest = path.resolve(destFile);
  const srcBytes = fs.readFileSync(srcFile);
  if (fs.existsSync(absDest)) {
    const destBytes = fs.readFileSync(absDest);
    if (srcBytes.equals(destBytes)) {
      return {
        kind: "asset",
        target: absDest,
        status: "unchanged",
        detail: "Asset up to date",
      };
    }
    if (dryRun) {
      return {
        kind: "asset",
        target: absDest,
        status: "planned",
        detail: "Would update asset",
      };
    }
    fs.writeFileSync(absDest, srcBytes);
    return {
      kind: "asset",
      target: absDest,
      status: "updated",
      detail: "Updated asset",
    };
  }

  if (dryRun) {
    return {
      kind: "asset",
      target: absDest,
      status: "planned",
      detail: "Would copy asset",
    };
  }

  fs.mkdirSync(path.dirname(absDest), { recursive: true });
  fs.writeFileSync(absDest, srcBytes);
  return {
    kind: "asset",
    target: absDest,
    status: "created",
    detail: "Copied asset",
  };
}

function stripAnyRemainingLinks(dirPath: string): void {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    const stat = fs.lstatSync(full);
    if (stat.isSymbolicLink()) {
      safeRemoveLink(full);
    } else if (stat.isDirectory()) {
      stripAnyRemainingLinks(full);
    }
  }
}

function getGlobalPluginDir(destBase: string, pluginName: string): string {
  return path.join(destBase, ".gemini", "config", "plugins", pluginName);
}

export const antigravityAdapter: AgentAdapter = {
  id: "antigravity",
  aliases: ["agy"],
  displayName: "Antigravity",

  install(ctx) {
    const skills = selectSkills(ctx.manifest, ctx.profile);
    const agents = selectAgents(ctx.manifest, ctx.profile);
    const rulesBody = composeRulesMarkdown(ctx.repoRoot, ctx.manifest);
    const actions: InstallAction[] = [];

    if (ctx.scope === "project") {
      actions.push(
        ...installSkillsToDir(
          ctx.repoRoot,
          skills,
          path.join(ctx.destBase, ".agents", "skills"),
          ctx.mode,
          ctx.manifest.version,
          ctx.dryRun
        )
      );
      actions.push(
        installManagedRulesBlock(
          path.join(ctx.destBase, "AGENTS.md"),
          rulesBody,
          ctx.dryRun
        )
      );
      if (ctx.withHooks) {
        actions.push(
          installAntigravityHooks(
            path.join(ctx.destBase, ".agents", "hooks.json"),
            ctx.repoRoot,
            ctx.dryRun,
            ctx.runtime
          )
        );
      }
      if (ctx.withMcp) {
        actions.push(
          installMcpServerConfig(
            path.join(ctx.destBase, ".agents", "mcp_config.json"),
            ctx.repoRoot,
            ctx.dryRun,
            "Antigravity mcp_config.json",
            ctx.runtime
          )
        );
      }
    } else {
      const pluginDir = getGlobalPluginDir(ctx.destBase, ctx.manifest.name);
      const pluginJsonPath = path.join(pluginDir, "plugin.json");

      if (fs.existsSync(pluginDir) && !fs.existsSync(pluginJsonPath)) {
        actions.push({
          kind: "dir",
          target: path.resolve(pluginDir),
          status: "conflict",
          detail: "Existing directory without plugin.json prevents overwrite",
        });
      } else {
        if (fs.existsSync(pluginJsonPath)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(pluginJsonPath, "utf8")) as {
              name?: string;
            };
            if (parsed.name !== ctx.manifest.name) {
              actions.push({
                kind: "manifest",
                target: path.resolve(pluginJsonPath),
                status: "conflict",
                detail: `Existing plugin.json belongs to '${String(parsed.name ?? "")}'`,
              });
              return {
                adapter: "antigravity",
                scope: ctx.scope,
                mode: ctx.mode,
                profile: ctx.profile,
                destBase: path.resolve(ctx.destBase),
                dryRun: ctx.dryRun,
                ok: false,
                actions,
              };
            }
          } catch {
            actions.push({
              kind: "manifest",
              target: path.resolve(pluginJsonPath),
              status: "conflict",
              detail: "Existing plugin.json is invalid JSON",
            });
            return {
              adapter: "antigravity",
              scope: ctx.scope,
              mode: ctx.mode,
              profile: ctx.profile,
              destBase: path.resolve(ctx.destBase),
              dryRun: ctx.dryRun,
              ok: false,
              actions,
            };
          }
        }

        actions.push(
          writeManagedBundleFile(
            pluginJsonPath,
            buildAntigravityPluginJson(ctx),
            "manifest",
            ctx.dryRun
          )
        );
        actions.push(
          copyAssetFile(
            path.join(ctx.repoRoot, ctx.manifest.logo),
            path.join(pluginDir, "assets", "logo.svg"),
            ctx.dryRun
          )
        );
        actions.push(
          writeManagedBundleFile(
            path.join(pluginDir, "rules", "AGENTS.md"),
            rulesBody,
            "rules",
            ctx.dryRun
          )
        );
        actions.push(
          writeManagedBundleFile(
            path.join(pluginDir, "README.md"),
            `# ${ctx.manifest.displayName}\n\n${ctx.manifest.description}\n\nInstalled from ButterflyStack v${ctx.manifest.version}.\n`,
            "doc",
            ctx.dryRun
          )
        );
        const effectiveSkillMode = process.platform === "win32" ? "copy" : ctx.mode;
        actions.push(
          ...installSkillsToDir(
            ctx.repoRoot,
            skills,
            path.join(pluginDir, "skills"),
            effectiveSkillMode,
            ctx.manifest.version,
            ctx.dryRun
          )
        );
        actions.push(
          ...installAgentsToDir(
            ctx.repoRoot,
            agents,
            path.join(pluginDir, "agents"),
            ctx.mode,
            ctx.dryRun,
            { target: "antigravity", configRoot: ctx.destBase }
          )
        );
        if (ctx.withHooks) {
          actions.push(
            installAntigravityHooks(
              path.join(pluginDir, "hooks.json"),
              ctx.repoRoot,
              ctx.dryRun,
              ctx.runtime
            )
          );
        }
        if (ctx.withMcp) {
          actions.push(
            installMcpServerConfig(
              path.join(pluginDir, "mcp_config.json"),
              ctx.repoRoot,
              ctx.dryRun,
              "Antigravity plugin mcp_config.json",
              ctx.runtime
            )
          );
        }
      }
    }

    const ok = actions.every((a) => a.status !== "conflict");
    return {
      adapter: "antigravity",
      scope: ctx.scope,
      mode: ctx.mode,
      profile: ctx.profile,
      destBase: path.resolve(ctx.destBase),
      dryRun: ctx.dryRun,
      ok,
      actions,
    };
  },

  uninstall(ctx) {
    const skills = selectSkills(ctx.manifest, ctx.profile);
    const agents = selectAgents(ctx.manifest, ctx.profile);
    const actions: InstallAction[] = [];

    if (ctx.scope === "project") {
      actions.push(
        ...uninstallSkillsFromDir(
          ctx.repoRoot,
          skills,
          path.join(ctx.destBase, ".agents", "skills"),
          ctx.dryRun
        )
      );
      actions.push(
        uninstallManagedRulesBlock(path.join(ctx.destBase, "AGENTS.md"), ctx.dryRun)
      );
      actions.push(
        uninstallAntigravityHooks(path.join(ctx.destBase, ".agents", "hooks.json"), ctx.dryRun)
      );
      actions.push(
        uninstallMcpServerConfig(
          path.join(ctx.destBase, ".agents", "mcp_config.json"),
          ctx.dryRun,
          "Antigravity mcp_config.json"
        )
      );
    } else {
      const pluginDir = getGlobalPluginDir(ctx.destBase, ctx.manifest.name);
      const pluginJsonPath = path.join(pluginDir, "plugin.json");

      if (!fs.existsSync(pluginDir)) {
        actions.push({
          kind: "dir",
          target: path.resolve(pluginDir),
          status: "skipped",
          detail: "Antigravity plugin not installed",
        });
      } else if (!fs.existsSync(pluginJsonPath)) {
        actions.push({
          kind: "dir",
          target: path.resolve(pluginDir),
          status: "skipped",
          detail: "Directory missing plugin.json; preserved",
        });
      } else {
        let owned = false;
        try {
          const parsed = JSON.parse(fs.readFileSync(pluginJsonPath, "utf8")) as {
            name?: string;
          };
          owned = parsed.name === ctx.manifest.name;
        } catch {
          owned = false;
        }

        if (!owned) {
          actions.push({
            kind: "dir",
            target: path.resolve(pluginDir),
            status: "skipped",
            detail: "plugin.json does not match butterfly-stack; preserved",
          });
        } else {
          actions.push(
            ...uninstallSkillsFromDir(
              ctx.repoRoot,
              skills,
              path.join(pluginDir, "skills"),
              ctx.dryRun
            )
          );
          actions.push(
            ...uninstallAgentsFromDir(
              ctx.repoRoot,
              agents,
              path.join(pluginDir, "agents"),
              ctx.dryRun
            )
          );
          if (ctx.dryRun) {
            actions.push({
              kind: "dir",
              target: path.resolve(pluginDir),
              status: "planned",
              detail: "Would remove Antigravity plugin bundle directory",
            });
          } else {
            stripAnyRemainingLinks(pluginDir);
            fs.rmSync(pluginDir, { recursive: true, force: true });
            actions.push({
              kind: "dir",
              target: path.resolve(pluginDir),
              status: "removed",
              detail: "Removed Antigravity plugin bundle",
            });
          }
        }
      }
    }

    const ok = actions.every((a) => a.status !== "conflict");
    return {
      adapter: "antigravity",
      scope: ctx.scope,
      destBase: path.resolve(ctx.destBase),
      dryRun: ctx.dryRun,
      ok,
      actions,
    };
  },

  doctor(ctx) {
    const skills = selectSkills(ctx.manifest, ctx.profile);
    const agents = selectAgents(ctx.manifest, ctx.profile);
    const checks: DoctorCheck[] = [];

    if (ctx.scope === "project") {
      checks.push(
        ...inspectSkillsInDir(
          ctx.repoRoot,
          skills,
          path.join(ctx.destBase, ".agents", "skills")
        )
      );
      checks.push(
        inspectManagedRulesBlock(
          "rules:AGENTS.md",
          path.join(ctx.destBase, "AGENTS.md")
        )
      );
      if (ctx.withHooks) {
        checks.push(
          inspectAntigravityHooks(
            path.join(ctx.destBase, ".agents", "hooks.json"),
            ctx.repoRoot,
            ctx.runtime
          )
        );
      }
      if (ctx.withMcp) {
        checks.push(
          inspectMcpServerConfig(
            path.join(ctx.destBase, ".agents", "mcp_config.json"),
            ctx.repoRoot,
            "Antigravity mcp_config.json",
            ctx.runtime
          )
        );
      }
    } else {
      const pluginDir = getGlobalPluginDir(ctx.destBase, ctx.manifest.name);
      const pluginJsonPath = path.join(pluginDir, "plugin.json");
      if (!fs.existsSync(pluginJsonPath)) {
        checks.push({
          name: "plugin:plugin.json",
          target: path.resolve(pluginJsonPath),
          status: "fail",
          detail: "Missing plugin.json",
        });
      } else {
        try {
          const parsed = JSON.parse(fs.readFileSync(pluginJsonPath, "utf8")) as {
            name?: string;
          };
          checks.push({
            name: "plugin:plugin.json",
            target: path.resolve(pluginJsonPath),
            status: parsed.name === ctx.manifest.name ? "ok" : "warn",
            detail:
              parsed.name === ctx.manifest.name
                ? "Valid ButterflyStack plugin.json"
                : `Unexpected plugin name '${String(parsed.name ?? "")}'`,
          });
        } catch {
          checks.push({
            name: "plugin:plugin.json",
            target: path.resolve(pluginJsonPath),
            status: "fail",
            detail: "Invalid JSON in plugin.json",
          });
        }
      }

      const rulesPath = path.join(pluginDir, "rules", "AGENTS.md");
      checks.push({
        name: "rules:AGENTS.md",
        target: path.resolve(rulesPath),
        status: fs.existsSync(rulesPath) ? "ok" : "fail",
        detail: fs.existsSync(rulesPath) ? "Present" : "Missing",
      });

      const logoPath = path.join(pluginDir, "assets", "logo.svg");
      checks.push({
        name: "asset:logo.svg",
        target: path.resolve(logoPath),
        status: fs.existsSync(logoPath) ? "ok" : "fail",
        detail: fs.existsSync(logoPath) ? "Present" : "Missing",
      });

      checks.push(
        ...inspectSkillsInDir(ctx.repoRoot, skills, path.join(pluginDir, "skills"))
      );
      checks.push(
        ...inspectAgentsInDir(ctx.repoRoot, agents, path.join(pluginDir, "agents"), {
          target: "antigravity",
          configRoot: ctx.destBase,
        })
      );
      if (ctx.withHooks) {
        checks.push(
          inspectAntigravityHooks(path.join(pluginDir, "hooks.json"), ctx.repoRoot, ctx.runtime)
        );
      }
      if (ctx.withMcp) {
        checks.push(
          inspectMcpServerConfig(
            path.join(pluginDir, "mcp_config.json"),
            ctx.repoRoot,
            "Antigravity plugin mcp_config.json",
            ctx.runtime
          )
        );
      }
    }

    const ok = checks.every((c) => c.status === "ok");
    return {
      adapter: "antigravity",
      scope: ctx.scope,
      destBase: path.resolve(ctx.destBase),
      ok,
      checks,
    };
  },
};
