import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter } from "../frontmatter.ts";
import { loadManifest } from "../manifest.ts";

export interface SkillStatsEntry {
  name: string;
  category: string;
  discoveryBytes: number;
  discoveryTokens: number;
  skillMdBytes: number;
  skillMdLines: number;
  skillMdTokens: number;
  auxBytes: number;
  auxTokens: number;
}

export interface AgentStatsEntry {
  name: string;
  bytes: number;
  lines: number;
  tokens: number;
}

export interface AdapterFootprintEstimate {
  adapter: string;
  alwaysOnBytes: number;
  alwaysOnTokens: number;
}

export interface RepoStatsResult {
  repoRoot: string;
  version: string;
  principles: {
    coreBytes: number;
    coreMaxBytes: number;
    coreUtilizationPct: number;
    coreTokens: number;
    safetyBytes: number;
    safetyTokens: number;
  };
  skills: SkillStatsEntry[];
  agents: AgentStatsEntry[];
  totals: {
    skillCount: number;
    agentCount: number;
    discoveryBytes: number;
    discoveryTokens: number;
    allSkillsBytes: number;
    allSkillsTokens: number;
  };
  adapters: AdapterFootprintEstimate[];
}

function estimateTokens(bytes: number): number {
  return Math.ceil(bytes / 4);
}

function sumAuxDirBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += sumAuxDirBytes(full);
    } else if (entry.isFile()) {
      total += fs.statSync(full).size;
    }
  }
  return total;
}

export function computeRepoStats(repoRoot: string): RepoStatsResult {
  const absRoot = path.resolve(repoRoot);
  const manifest = loadManifest(absRoot);

  const coreRaw = fs.readFileSync(path.join(absRoot, manifest.principles.core), "utf8");
  const safetyRaw = fs.readFileSync(path.join(absRoot, manifest.principles.safety), "utf8");
  const coreBytes = Buffer.byteLength(coreRaw.replace(/\r\n/g, "\n"), "utf8");
  const safetyBytes = Buffer.byteLength(safetyRaw.replace(/\r\n/g, "\n"), "utf8");

  const skills: SkillStatsEntry[] = [];
  for (const entry of manifest.skills) {
    const skillDir = path.join(absRoot, entry.path);
    const skillMdRaw = fs.readFileSync(path.join(skillDir, "SKILL.md"), "utf8");
    const parsed = parseFrontmatter(skillMdRaw);
    const desc = typeof parsed.data["description"] === "string" ? parsed.data["description"] : "";
    const discoveryBytes = Buffer.byteLength(`${entry.name}: ${desc}`, "utf8");
    const skillMdBytes = Buffer.byteLength(skillMdRaw, "utf8");
    const skillMdLines = skillMdRaw.replace(/\r\n/g, "\n").split("\n").length;
    const auxBytes =
      sumAuxDirBytes(path.join(skillDir, "references")) +
      sumAuxDirBytes(path.join(skillDir, "playbooks"));

    skills.push({
      name: entry.name,
      category: entry.category,
      discoveryBytes,
      discoveryTokens: estimateTokens(discoveryBytes),
      skillMdBytes,
      skillMdLines,
      skillMdTokens: estimateTokens(skillMdBytes),
      auxBytes,
      auxTokens: estimateTokens(auxBytes),
    });
  }

  const agents: AgentStatsEntry[] = [];
  for (const entry of manifest.agents) {
    const raw = fs.readFileSync(path.join(absRoot, entry.path), "utf8");
    const bytes = Buffer.byteLength(raw, "utf8");
    const lines = raw.replace(/\r\n/g, "\n").split("\n").length;
    agents.push({
      name: entry.name,
      bytes,
      lines,
      tokens: estimateTokens(bytes),
    });
  }

  const discoveryBytes = skills.reduce((sum, s) => sum + s.discoveryBytes, 0);
  const allSkillsBytes = skills.reduce((sum, s) => sum + s.skillMdBytes + s.auxBytes, 0);
  const combinedRulesBytes = coreBytes + safetyBytes;
  const alwaysOnBytes = combinedRulesBytes + discoveryBytes;
  const alwaysOnTokens = estimateTokens(alwaysOnBytes);

  const adapters: AdapterFootprintEstimate[] = [
    "antigravity",
    "claude",
    "cursor",
    "codex",
    "gemini",
  ].map((adapter) => ({
    adapter,
    alwaysOnBytes,
    alwaysOnTokens,
  }));

  return {
    repoRoot: absRoot,
    version: manifest.version,
    principles: {
      coreBytes,
      coreMaxBytes: manifest.budgets.corePrinciplesMaxBytes,
      coreUtilizationPct: Math.round((coreBytes / manifest.budgets.corePrinciplesMaxBytes) * 100),
      coreTokens: estimateTokens(coreBytes),
      safetyBytes,
      safetyTokens: estimateTokens(safetyBytes),
    },
    skills,
    agents,
    totals: {
      skillCount: skills.length,
      agentCount: agents.length,
      discoveryBytes,
      discoveryTokens: estimateTokens(discoveryBytes),
      allSkillsBytes,
      allSkillsTokens: estimateTokens(allSkillsBytes),
    },
    adapters,
  };
}
