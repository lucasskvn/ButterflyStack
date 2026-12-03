import fs from "node:fs";
import path from "node:path";

export type VerifyGateName = "validate" | "typecheck" | "lint" | "test" | "build";

export interface SlopScanConfig {
  ignorePaths?: string[];
  ignoreRulesByPath?: Record<string, string[]>;
}

export interface VerifyGateConfig {
  gate: VerifyGateName;
  command: string[];
}

export interface VerifyConfig {
  gates?: VerifyGateConfig[];
}

export interface ImpactConfig {
  pathAliases?: Record<string, string[]>;
}

export interface ButterflyProjectConfig {
  slopScan?: SlopScanConfig;
  verify?: VerifyConfig;
  impact?: ImpactConfig;
}

const VALID_GATE_NAMES = new Set<string>(["validate", "typecheck", "lint", "test", "build"]);

function asObject(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }
  return raw as Record<string, unknown>;
}

function asStringArray(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function parseStringArrayMap(raw: unknown): Record<string, string[]> | undefined {
  const obj = asObject(raw);
  if (!obj) return undefined;
  const result: Record<string, string[]> = {};
  for (const [key, val] of Object.entries(obj)) {
    const items = asStringArray(val);
    if (items && items.length > 0) {
      result[key] = items;
    }
  }
  return result;
}

export function loadProjectConfig(cwd: string): ButterflyProjectConfig {
  const configPath = path.join(path.resolve(cwd), ".butterfly", "config.json");
  if (!fs.existsSync(configPath)) {
    return {};
  }

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = asObject(JSON.parse(fs.readFileSync(configPath, "utf8")));
  } catch {
    return {};
  }
  if (!parsed) return {};

  const config: ButterflyProjectConfig = {};

  const rawSlop = asObject(parsed["slopScan"]);
  if (rawSlop) {
    const slopConfig: SlopScanConfig = {};
    const ignorePaths = asStringArray(rawSlop["ignorePaths"]);
    if (ignorePaths) {
      slopConfig.ignorePaths = ignorePaths;
    }
    const rulesByPath = parseStringArrayMap(rawSlop["ignoreRulesByPath"]);
    if (rulesByPath) {
      slopConfig.ignoreRulesByPath = rulesByPath;
    }
    config.slopScan = slopConfig;
  }

  const rawVerify = asObject(parsed["verify"]);
  if (rawVerify && Array.isArray(rawVerify["gates"])) {
    const gates: VerifyGateConfig[] = [];
    for (const item of rawVerify["gates"]) {
      const obj = asObject(item);
      if (!obj) continue;
      const gate = typeof obj["gate"] === "string" ? obj["gate"].trim().toLowerCase() : "";
      const command = asStringArray(obj["command"]);
      if (VALID_GATE_NAMES.has(gate) && command && command.length > 0) {
        gates.push({
          gate: gate as VerifyGateName,
          command,
        });
      }
    }
    if (gates.length > 0) {
      config.verify = { gates };
    }
  }

  const rawImpact = asObject(parsed["impact"]);
  if (rawImpact) {
    const pathAliases = parseStringArrayMap(rawImpact["pathAliases"]);
    if (pathAliases) {
      config.impact = { pathAliases };
    }
  }

  return config;
}

function normalizeRelPath(relPath: string): string {
  return relPath.replace(/\\/g, "/").replace(/^\.\//, "");
}

function globToRegExp(pattern: string): RegExp {
  let regex = "^";
  let i = 0;
  while (i < pattern.length) {
    const ch = pattern[i] ?? "";
    const next = pattern[i + 1] ?? "";
    if (ch === "*" && next === "*") {
      const after = pattern[i + 2] ?? "";
      if (after === "/") {
        regex += "(?:.*/)?";
        i += 3;
      } else {
        regex += ".*";
        i += 2;
      }
      continue;
    }
    if (ch === "*") {
      regex += "[^/]*";
      i += 1;
      continue;
    }
    if (ch === "?") {
      regex += "[^/]";
      i += 1;
      continue;
    }
    if (/[.+^${}()|[\]\\]/.test(ch)) {
      regex += `\\${ch}`;
    } else {
      regex += ch;
    }
    i += 1;
  }
  regex += "$";
  return new RegExp(regex);
}

export function matchesConfigPath(relPath: string, pattern: string): boolean {
  const normFile = normalizeRelPath(relPath);
  const normPattern = normalizeRelPath(pattern.trim());
  if (!normPattern) return false;

  if (normPattern.endsWith("/")) {
    return normFile.startsWith(normPattern);
  }
  if (!normPattern.includes("*") && !normPattern.includes("?")) {
    return normFile === normPattern || normFile.startsWith(`${normPattern}/`);
  }
  return globToRegExp(normPattern).test(normFile);
}
