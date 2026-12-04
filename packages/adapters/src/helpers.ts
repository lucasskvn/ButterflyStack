import fs from "node:fs";
import path from "node:path";
import {
  VALID_AGENT_MODEL_TIERS,
  hasManagedBlock,
  inspectManagedDirectory,
  installDirectory,
  isPathInside,
  isRuntimeExecutable,
  loadProjectConfig,
  parseFrontmatter,
  removeManagedBlock,
  resolveConfiguredAgentModel,
  resolveScriptRuntime,
  safeRemoveLink,
  uninstallManagedDirectory,
  uninstallManagedFile,
  upsertManagedBlock,
} from "../../core/src/index.ts";
import type {
  AgentManifestEntry,
  AgentModelTier,
  ButterflyManifest,
  ButterflyProjectConfig,
  DoctorCheck,
  InstallAction,
  InstallMode,
  InstallProfile,
  RuntimePreference,
  ScriptRuntime,
  SkillManifestEntry,
} from "../../core/src/index.ts";

export type AgentCompileTarget = "antigravity" | "claude";

export interface AgentCompileOptions {
  target?: AgentCompileTarget;
  configRoot?: string;
}

const VALID_TIER_SET = new Set<string>(VALID_AGENT_MODEL_TIERS);

export const MANAGED_FILE_MARKER = "<!-- butterfly-stack:managed -->";

export function normalizeComparablePath(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

export interface RuntimeValidationResult {
  ok: boolean;
  status: "ok" | "warn" | "fail";
  detail?: string;
}

export function validateConfiguredRuntime(
  configuredRuntime: ScriptRuntime,
  runtimePreference: RuntimePreference,
  subject: "hook" | "MCP"
): RuntimeValidationResult {
  if (runtimePreference !== "auto" && configuredRuntime !== runtimePreference) {
    return {
      ok: false,
      status: "warn",
      detail: `Configured ${subject} runtime '${configuredRuntime}' differs from requested '${runtimePreference}'; run 'bstack doctor --fix --runtime ${runtimePreference}'`,
    };
  }

  if (!isRuntimeExecutable(configuredRuntime)) {
    const recommended = resolveScriptRuntime("auto");
    const fixHint =
      recommended !== configuredRuntime
        ? `run 'bstack doctor --fix --runtime ${recommended}' to switch to '${recommended}'`
        : `install '${configuredRuntime}' or run 'bstack doctor --fix --runtime <bun|node>'`;
    return {
      ok: false,
      status: "fail",
      detail: `Configured ${subject} runtime '${configuredRuntime}' is not available on PATH; ${fixHint}`,
    };
  }

  return { ok: true, status: "ok" };
}

export function composeRulesMarkdown(repoRoot: string, manifest: ButterflyManifest): string {
  const core = fs.readFileSync(path.join(repoRoot, manifest.principles.core), "utf8").trim();
  const safety = fs.readFileSync(path.join(repoRoot, manifest.principles.safety), "utf8").trim();
  return `${core}\n\n${safety}\n`;
}

export function selectSkills(
  manifest: ButterflyManifest,
  profile: InstallProfile
): SkillManifestEntry[] {
  return manifest.skills.filter((s) => s.profiles.includes(profile));
}

export function selectAgents(
  manifest: ButterflyManifest,
  profile: InstallProfile
): AgentManifestEntry[] {
  return manifest.agents.filter((a) => a.profiles.includes(profile));
}

export function installManagedRulesBlock(
  destFile: string,
  rulesBody: string,
  dryRun: boolean
): InstallAction {
  const absDest = path.resolve(destFile);
  const exists = fs.existsSync(absDest);
  const existing = exists ? fs.readFileSync(absDest, "utf8") : null;

  let updated: { content: string; changed: boolean; action: "create" | "update" | "unchanged" };
  try {
    updated = upsertManagedBlock(existing, rulesBody);
  } catch (err) {
    return {
      kind: "rules",
      target: absDest,
      status: "conflict",
      detail: err instanceof Error ? err.message : String(err),
    };
  }

  if (!updated.changed) {
    return {
      kind: "rules",
      target: absDest,
      status: "unchanged",
      detail: "Managed rules block already up to date",
    };
  }

  if (dryRun) {
    return {
      kind: "rules",
      target: absDest,
      status: "planned",
      detail: exists ? "Would update managed rules block" : "Would create rules file",
    };
  }

  fs.mkdirSync(path.dirname(absDest), { recursive: true });
  fs.writeFileSync(absDest, updated.content, "utf8");
  return {
    kind: "rules",
    target: absDest,
    status: updated.action === "create" ? "created" : "updated",
    detail: exists ? "Updated managed rules block" : "Created rules file with managed block",
  };
}

export function uninstallManagedRulesBlock(destFile: string, dryRun: boolean): InstallAction {
  const absDest = path.resolve(destFile);
  if (!fs.existsSync(absDest)) {
    return {
      kind: "rules",
      target: absDest,
      status: "skipped",
      detail: "Rules file not present",
    };
  }

  const existing = fs.readFileSync(absDest, "utf8");
  let removed: { content: string; changed: boolean; isEmpty: boolean };
  try {
    removed = removeManagedBlock(existing);
  } catch (err) {
    return {
      kind: "rules",
      target: absDest,
      status: "conflict",
      detail: err instanceof Error ? err.message : String(err),
    };
  }

  if (!removed.changed) {
    return {
      kind: "rules",
      target: absDest,
      status: "skipped",
      detail: "No managed block present; file preserved",
    };
  }

  if (dryRun) {
    return {
      kind: "rules",
      target: absDest,
      status: "planned",
      detail: removed.isEmpty
        ? "Would delete empty rules file"
        : "Would remove managed block and preserve user content",
    };
  }

  if (removed.isEmpty) {
    fs.unlinkSync(absDest);
    return {
      kind: "rules",
      target: absDest,
      status: "removed",
      detail: "Removed rules file (contained only ButterflyStack block)",
    };
  }

  fs.writeFileSync(absDest, removed.content, "utf8");
  return {
    kind: "rules",
    target: absDest,
    status: "removed",
    detail: "Removed managed block; user content preserved",
  };
}

export function inspectManagedRulesBlock(name: string, destFile: string): DoctorCheck {
  const absDest = path.resolve(destFile);
  if (!fs.existsSync(absDest)) {
    return {
      name,
      target: absDest,
      status: "fail",
      detail: "Rules file missing",
    };
  }

  const content = fs.readFileSync(absDest, "utf8");
  if (!hasManagedBlock(content)) {
    return {
      name,
      target: absDest,
      status: "fail",
      detail: "Managed ButterflyStack block not found in file",
    };
  }

  return {
    name,
    target: absDest,
    status: "ok",
    detail: "Managed rules block present",
  };
}

export function installSkillsToDir(
  repoRoot: string,
  skills: SkillManifestEntry[],
  destSkillsDir: string,
  mode: InstallMode,
  version: string,
  dryRun: boolean
): InstallAction[] {
  return skills.map((skill) =>
    installDirectory(path.join(repoRoot, skill.path), path.join(destSkillsDir, skill.name), {
      kind: "skill",
      mode,
      dryRun,
      sourceRoot: repoRoot,
      version,
    })
  );
}

export function uninstallSkillsFromDir(
  repoRoot: string,
  skills: SkillManifestEntry[],
  destSkillsDir: string,
  dryRun: boolean
): InstallAction[] {
  return skills.map((skill) =>
    uninstallManagedDirectory(path.join(destSkillsDir, skill.name), repoRoot, "skill", dryRun)
  );
}

export function inspectSkillsInDir(
  repoRoot: string,
  skills: SkillManifestEntry[],
  destSkillsDir: string
): DoctorCheck[] {
  return skills.map((skill) =>
    inspectManagedDirectory(
      `skill:${skill.name}`,
      path.join(destSkillsDir, skill.name),
      path.join(repoRoot, skill.path),
      repoRoot
    )
  );
}

function normalizeTier(value: unknown): AgentModelTier | undefined {
  if (typeof value !== "string") return undefined;
  const candidate = value.trim().toLowerCase();
  return VALID_TIER_SET.has(candidate) ? (candidate as AgentModelTier) : undefined;
}

export function resolveAgentModelTier(
  agent: AgentManifestEntry,
  frontmatterData: Record<string, unknown>,
  config?: ButterflyProjectConfig
): AgentModelTier {
  return (
    normalizeTier(config?.agents?.modelTiers?.[agent.name]) ??
    normalizeTier(frontmatterData["modelTier"]) ??
    normalizeTier(agent.modelTier) ??
    "balanced"
  );
}

export function renderCompiledAgentMarkdown(
  repoRoot: string,
  agent: AgentManifestEntry,
  target: AgentCompileTarget,
  config?: ButterflyProjectConfig
): string {
  const absSrc = path.resolve(repoRoot, agent.path);
  const raw = fs.readFileSync(absSrc, "utf8").replace(/\r\n/g, "\n");
  const parsed = parseFrontmatter(raw);
  const name =
    typeof parsed.data["name"] === "string" && parsed.data["name"].trim().length > 0
      ? parsed.data["name"].trim()
      : agent.name;
  const description =
    typeof parsed.data["description"] === "string" ? parsed.data["description"].trim() : "";
  const mode = typeof parsed.data["mode"] === "string" ? parsed.data["mode"].trim() : undefined;
  const defaultTier =
    normalizeTier(parsed.data["modelTier"]) ?? normalizeTier(agent.modelTier) ?? "balanced";
  const resolved = resolveConfiguredAgentModel({
    agentName: agent.name,
    target,
    defaultTier,
    config,
  })!;
  const body = (parsed.hasFrontmatter ? parsed.body : raw).trim();

  let frontmatterLines: string[];
  if (target === "antigravity") {
    const modelHint = resolved.model !== "inherit" ? resolved.model : undefined;
    const effectiveDescription = modelHint
      ? description.length > 0
        ? `${description} Pass Model "${modelHint}" when invoking unless the user asks for another model.`
        : `Pass Model "${modelHint}" when invoking unless the user asks for another model.`
      : description;

    frontmatterLines = [
      "---",
      `name: ${name}`,
      `description: ${JSON.stringify(effectiveDescription)}`,
      "subagent: true",
      "mainAgent: false",
      ...(mode === "verification" ? ["tools: [read_file, run_command, manage_task]"] : []),
      "---",
    ];
  } else {
    frontmatterLines = [
      "---",
      `name: ${name}`,
      `description: ${JSON.stringify(description)}`,
      `model: ${resolved.model}`,
      "---",
    ];
  }

  const bodySection = body.length > 0 ? `${body}\n\n` : "";
  return `${frontmatterLines.join("\n")}\n\n${bodySection}${MANAGED_FILE_MARKER}\n`;
}

function safeLstat(targetPath: string): fs.Stats | null {
  try {
    return fs.lstatSync(targetPath);
  } catch {
    return null;
  }
}

function readLinkResolvedTarget(linkPath: string): string {
  const rawTarget = fs.readlinkSync(linkPath);
  const cleaned = rawTarget.startsWith("\\\\?\\") ? rawTarget.slice(4) : rawTarget;
  return path.resolve(path.dirname(linkPath), cleaned);
}

function installCompiledAgentFile(
  absSrc: string,
  absDest: string,
  expectedContent: string,
  repoRoot: string,
  dryRun: boolean
): InstallAction {
  const stat = safeLstat(absDest);

  if (stat?.isSymbolicLink()) {
    const existingTarget = readLinkResolvedTarget(absDest);
    if (!isPathInside(existingTarget, repoRoot)) {
      return {
        kind: "agent",
        target: absDest,
        status: "conflict",
        detail: `Existing symlink points to ${existingTarget} outside ButterflyStack; skipped to avoid overwrite`,
      };
    }
    if (dryRun) {
      return {
        kind: "agent",
        target: absDest,
        status: "planned",
        detail: `Would replace agent symlink with compiled copy from ${absSrc}`,
      };
    }
    safeRemoveLink(absDest);
    fs.writeFileSync(absDest, expectedContent, "utf8");
    return {
      kind: "agent",
      target: absDest,
      status: "updated",
      detail: `Compiled role-routed copy from ${absSrc}`,
    };
  }

  if (stat) {
    if (!stat.isFile()) {
      return {
        kind: "agent",
        target: absDest,
        status: "conflict",
        detail: "Existing non-file path preserved; skipped overwrite",
      };
    }
    const existing = fs.readFileSync(absDest, "utf8").replace(/\r\n/g, "\n");
    if (!existing.includes(MANAGED_FILE_MARKER)) {
      return {
        kind: "agent",
        target: absDest,
        status: "conflict",
        detail: "Existing unmanaged file preserved; skipped overwrite",
      };
    }
    if (existing === expectedContent) {
      return {
        kind: "agent",
        target: absDest,
        status: "unchanged",
        detail: "Compiled agent copy already up to date",
      };
    }
    if (dryRun) {
      return {
        kind: "agent",
        target: absDest,
        status: "planned",
        detail: `Would update compiled agent copy from ${absSrc}`,
      };
    }
    fs.writeFileSync(absDest, expectedContent, "utf8");
    return {
      kind: "agent",
      target: absDest,
      status: "updated",
      detail: `Compiled role-routed copy from ${absSrc}`,
    };
  }

  if (dryRun) {
    return {
      kind: "agent",
      target: absDest,
      status: "planned",
      detail: `Would install compiled agent copy from ${absSrc}`,
    };
  }

  fs.mkdirSync(path.dirname(absDest), { recursive: true });
  fs.writeFileSync(absDest, expectedContent, "utf8");
  return {
    kind: "agent",
    target: absDest,
    status: "created",
    detail: `Compiled role-routed copy from ${absSrc}`,
  };
}

function inspectCompiledAgentFile(
  name: string,
  absDest: string,
  expectedContent: string,
  repoRoot: string
): DoctorCheck {
  const stat = safeLstat(absDest);

  if (!stat) {
    return {
      name,
      target: absDest,
      status: "fail",
      detail: "Missing",
    };
  }

  if (stat.isSymbolicLink()) {
    const existingTarget = readLinkResolvedTarget(absDest);
    if (!fs.existsSync(absDest)) {
      return {
        name,
        target: absDest,
        status: "fail",
        detail: `Broken file link -> ${existingTarget}`,
      };
    }
    if (!isPathInside(existingTarget, repoRoot)) {
      return {
        name,
        target: absDest,
        status: "warn",
        detail: "Unmanaged symlink exists at target",
      };
    }
    return {
      name,
      target: absDest,
      status: "warn",
      detail: "Managed agent symlink should be compiled; run 'bstack doctor --fix' to refresh",
    };
  }

  if (stat.isFile()) {
    const content = fs.readFileSync(absDest, "utf8").replace(/\r\n/g, "\n");
    if (!content.includes(MANAGED_FILE_MARKER)) {
      return {
        name,
        target: absDest,
        status: "warn",
        detail: "Unmanaged file exists at target",
      };
    }
    if (content !== expectedContent) {
      return {
        name,
        target: absDest,
        status: "warn",
        detail: "Compiled agent copy is out of date; run 'bstack doctor --fix' to refresh",
      };
    }
    return {
      name,
      target: absDest,
      status: "ok",
      detail: "Compiled agent copy up to date",
    };
  }

  return {
    name,
    target: absDest,
    status: "warn",
    detail: "Unexpected filesystem entry at target",
  };
}

export function installAgentsToDir(
  repoRoot: string,
  agents: AgentManifestEntry[],
  destAgentsDir: string,
  _mode: InstallMode,
  dryRun: boolean,
  options?: AgentCompileOptions
): InstallAction[] {
  const target = options?.target ?? "claude";
  const config = options?.configRoot ? loadProjectConfig(options.configRoot) : undefined;
  return agents.map((agent) => {
    const absSrc = path.resolve(repoRoot, agent.path);
    const absDest = path.resolve(destAgentsDir, `${agent.name}.md`);
    const expected = renderCompiledAgentMarkdown(repoRoot, agent, target, config);
    return installCompiledAgentFile(absSrc, absDest, expected, repoRoot, dryRun);
  });
}

export function uninstallAgentsFromDir(
  repoRoot: string,
  agents: AgentManifestEntry[],
  destAgentsDir: string,
  dryRun: boolean
): InstallAction[] {
  return agents.map((agent) =>
    uninstallManagedFile(
      path.join(destAgentsDir, `${agent.name}.md`),
      repoRoot,
      "agent",
      MANAGED_FILE_MARKER,
      dryRun
    )
  );
}

export function inspectAgentsInDir(
  repoRoot: string,
  agents: AgentManifestEntry[],
  destAgentsDir: string,
  options?: AgentCompileOptions
): DoctorCheck[] {
  const target = options?.target ?? "claude";
  const config = options?.configRoot ? loadProjectConfig(options.configRoot) : undefined;
  return agents.map((agent) => {
    const absDest = path.resolve(destAgentsDir, `${agent.name}.md`);
    const expected = renderCompiledAgentMarkdown(repoRoot, agent, target, config);
    return inspectCompiledAgentFile(`agent:${agent.name}`, absDest, expected, repoRoot);
  });
}
