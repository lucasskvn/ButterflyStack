import fs from "node:fs";
import path from "node:path";
import {
  hasManagedBlock,
  inspectManagedDirectory,
  inspectManagedFile,
  installDirectory,
  installFile,
  removeManagedBlock,
  uninstallManagedDirectory,
  uninstallManagedFile,
  upsertManagedBlock,
} from "../../core/src/index.ts";
import type {
  AgentManifestEntry,
  ButterflyManifest,
  DoctorCheck,
  InstallAction,
  InstallMode,
  InstallProfile,
  SkillManifestEntry,
} from "../../core/src/index.ts";

export const MANAGED_FILE_MARKER = "<!-- butterfly-stack:managed -->";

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

export function installAgentsToDir(
  repoRoot: string,
  agents: AgentManifestEntry[],
  destAgentsDir: string,
  mode: InstallMode,
  dryRun: boolean
): InstallAction[] {
  return agents.map((agent) =>
    installFile(path.join(repoRoot, agent.path), path.join(destAgentsDir, `${agent.name}.md`), {
      kind: "agent",
      mode,
      dryRun,
      sourceRoot: repoRoot,
      managedMarkerSuffix: MANAGED_FILE_MARKER,
    })
  );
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
  destAgentsDir: string
): DoctorCheck[] {
  return agents.map((agent) =>
    inspectManagedFile(
      `agent:${agent.name}`,
      path.join(destAgentsDir, `${agent.name}.md`),
      path.join(repoRoot, agent.path),
      repoRoot,
      MANAGED_FILE_MARKER
    )
  );
}
