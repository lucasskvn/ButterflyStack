import fs from "node:fs";
import path from "node:path";
import { VALID_AGENT_MODEL_TIERS } from "./types.ts";
import type { AgentModelTier, ButterflyManifest } from "./types.ts";

export type VerifyGateName = "validate" | "typecheck" | "lint" | "test" | "build";
export type AgentModelTarget = "antigravity" | "claude";
export type AntigravitySubagentModel = "inherit" | "flash_lite" | "flash" | "pro";

export const VALID_ANTIGRAVITY_MODELS: readonly AntigravitySubagentModel[] = [
  "inherit",
  "flash_lite",
  "flash",
  "pro",
];

export const DEFAULT_AGENT_MODELS: Record<AgentModelTarget, Record<AgentModelTier, string>> = {
  antigravity: {
    fast: "flash",
    balanced: "inherit",
    reasoning: "pro",
    inherit: "inherit",
  },
  claude: {
    fast: "haiku",
    balanced: "sonnet",
    reasoning: "opus",
    inherit: "inherit",
  },
};

export const DEFAULT_LOOP_BREAKER_CONFIG = {
  attackPremiseAt: 2,
  circuitBreakerAt: 3,
  editChurnAt: 5,
  historyWindow: 10,
} as const;

export const DEFAULT_DIFF_BRIEF_CONFIG = {
  largeDiffLines: 500,
  broadFilesCount: 15,
} as const;

export const DEFAULT_VERIFY_CONFIG = {
  maxLines: 50,
  timeoutMs: 120000,
} as const;

export const DEFAULT_WORKTREE_CONFIG = {
  branchPrefix: "bstack/",
  baseDir: "",
} as const;

export const DEFAULT_HOOKS_ENABLED: Record<string, boolean> = {
  "careful-shell": true,
  "secret-shield": true,
  "loop-breaker": true,
  "freeze-scope": true,
  "model-router": true,
};

export interface SlopScanConfig {
  strict?: boolean;
  ignorePaths?: string[];
  ignoreRules?: string[];
  ignoreRulesByPath?: Record<string, string[]>;
}

export interface VerifyGateConfig {
  gate: VerifyGateName;
  command: string[];
}

export interface VerifyConfig {
  maxLines?: number;
  timeoutMs?: number;
  gates?: VerifyGateConfig[];
}

export interface CarefulShellConfig {
  extraAskPatterns?: string[];
  extraDenyPatterns?: string[];
}

export interface LoopBreakerConfig {
  attackPremiseAt?: number;
  circuitBreakerAt?: number;
  editChurnAt?: number;
  historyWindow?: number;
}

export interface HooksConfig {
  enabled?: Record<string, boolean>;
  carefulShell?: CarefulShellConfig;
  loopBreaker?: LoopBreakerConfig;
}

export interface DiffBriefConfig {
  largeDiffLines?: number;
  broadFilesCount?: number;
  ignorePaths?: string[];
}

export interface ImpactConfig {
  ignoreDirs?: string[];
  pathAliases?: Record<string, string[]>;
}

export interface WorktreeConfig {
  branchPrefix?: string;
  baseDir?: string;
}

export interface ScopeConfig {
  defaultPaths?: string[];
}

export interface AgentModelsConfig {
  antigravity?: Record<string, string>;
  claude?: Record<string, string>;
  byAgent?: Record<string, string>;
}

export interface AgentsConfig {
  modelTiers?: Record<string, AgentModelTier>;
  models?: AgentModelsConfig;
}

export interface ResolvedAgentModel {
  tier: AgentModelTier;
  model: string;
  source: "agent-target-override" | "agent-override" | "tier-target-override" | "default";
}

export interface ButterflyProjectConfig {
  schemaVersion?: number;
  agents?: AgentsConfig;
  hooks?: HooksConfig;
  slopScan?: SlopScanConfig;
  verify?: VerifyConfig;
  diffBrief?: DiffBriefConfig;
  impact?: ImpactConfig;
  worktree?: WorktreeConfig;
  scope?: ScopeConfig;
}

export interface ResolvedProjectConfig {
  configPath: string;
  exists: boolean;
  config: {
    schemaVersion: number;
    agents: {
      modelTiers: Record<string, AgentModelTier>;
      models: {
        antigravity: Record<string, string>;
        claude: Record<string, string>;
        byAgent?: Record<string, string>;
      };
    };
    hooks: {
      enabled: Record<string, boolean>;
      carefulShell: {
        extraAskPatterns: string[];
        extraDenyPatterns: string[];
      };
      loopBreaker: {
        attackPremiseAt: number;
        circuitBreakerAt: number;
        editChurnAt: number;
        historyWindow: number;
      };
    };
    slopScan: {
      strict: boolean;
      ignorePaths: string[];
      ignoreRules: string[];
      ignoreRulesByPath: Record<string, string[]>;
    };
    verify: {
      maxLines: number;
      timeoutMs: number;
      gates: VerifyGateConfig[];
    };
    diffBrief: {
      largeDiffLines: number;
      broadFilesCount: number;
      ignorePaths: string[];
    };
    impact: {
      ignoreDirs: string[];
      pathAliases: Record<string, string[]>;
    };
    worktree: {
      branchPrefix: string;
      baseDir: string;
    };
    scope: {
      defaultPaths: string[];
    };
  };
}

const VALID_GATE_NAMES = new Set<string>(["validate", "typecheck", "lint", "test", "build"]);
const VALID_MODEL_TIER_SET = new Set<string>(VALID_AGENT_MODEL_TIERS);
const VALID_ANTIGRAVITY_MODEL_SET = new Set<string>(VALID_ANTIGRAVITY_MODELS);

function isValidModelForTarget(target: AgentModelTarget, value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  if (target === "antigravity") {
    return VALID_ANTIGRAVITY_MODEL_SET.has(trimmed);
  }
  return true;
}

function parseTargetModelsMap(
  raw: unknown,
  target: AgentModelTarget
): Record<string, string> | undefined {
  const obj = asObject(raw);
  if (!obj) return undefined;
  const result: Record<string, string> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (typeof val !== "string") continue;
    const trimmed = val.trim();
    if (isValidModelForTarget(target, trimmed)) {
      result[key] = trimmed;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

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

function asPositiveInt(raw: unknown, min: number): number | undefined {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return undefined;
  const n = Math.floor(raw);
  return n >= min ? n : undefined;
}

export function normalizeWorktreeBranchPrefix(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (
    trimmed.length === 0 ||
    trimmed.includes("..") ||
    trimmed.startsWith("/") ||
    !/^[a-zA-Z0-9/_-]+$/.test(trimmed)
  ) {
    return undefined;
  }
  return trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
}

export function loadProjectConfig(cwd: string): ButterflyProjectConfig {
  const configPath = path.join(path.resolve(cwd), ".butterfly", "config.json");
  if (!fs.existsSync(configPath)) {
    return {};
  }

  let parsed: Record<string, unknown> | null = null;
  try {
    const rawText = fs.readFileSync(configPath, "utf8").replace(/^\uFEFF/, "");
    parsed = asObject(JSON.parse(rawText));
  } catch {
    return {};
  }
  if (!parsed) return {};

  const config: ButterflyProjectConfig = {};
  const schemaVersion = asPositiveInt(parsed["schemaVersion"], 1);
  if (schemaVersion !== undefined) {
    config.schemaVersion = schemaVersion;
  }

  const rawSlop = asObject(parsed["slopScan"]);
  if (rawSlop) {
    const slopConfig: SlopScanConfig = {};
    if (typeof rawSlop["strict"] === "boolean") {
      slopConfig.strict = rawSlop["strict"];
    }
    const ignorePaths = asStringArray(rawSlop["ignorePaths"]);
    if (ignorePaths) {
      slopConfig.ignorePaths = ignorePaths;
    }
    const ignoreRules = asStringArray(rawSlop["ignoreRules"]);
    if (ignoreRules) {
      slopConfig.ignoreRules = ignoreRules;
    }
    const rulesByPath = parseStringArrayMap(rawSlop["ignoreRulesByPath"]);
    if (rulesByPath) {
      slopConfig.ignoreRulesByPath = rulesByPath;
    }
    config.slopScan = slopConfig;
  }

  const rawVerify = asObject(parsed["verify"]);
  if (rawVerify) {
    const verifyConfig: VerifyConfig = {};
    const maxLines = asPositiveInt(rawVerify["maxLines"], 1);
    if (maxLines !== undefined) {
      verifyConfig.maxLines = maxLines;
    }
    const timeoutMs = asPositiveInt(rawVerify["timeoutMs"], 1000);
    if (timeoutMs !== undefined) {
      verifyConfig.timeoutMs = timeoutMs;
    }
    if (Array.isArray(rawVerify["gates"])) {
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
        verifyConfig.gates = gates;
      }
    }
    if (
      verifyConfig.maxLines !== undefined ||
      verifyConfig.timeoutMs !== undefined ||
      verifyConfig.gates !== undefined
    ) {
      config.verify = verifyConfig;
    }
  }

  const rawDiffBrief = asObject(parsed["diffBrief"]);
  if (rawDiffBrief) {
    const diffConfig: DiffBriefConfig = {};
    const largeDiffLines = asPositiveInt(rawDiffBrief["largeDiffLines"], 1);
    if (largeDiffLines !== undefined) {
      diffConfig.largeDiffLines = largeDiffLines;
    }
    const broadFilesCount = asPositiveInt(rawDiffBrief["broadFilesCount"], 1);
    if (broadFilesCount !== undefined) {
      diffConfig.broadFilesCount = broadFilesCount;
    }
    const ignorePaths = asStringArray(rawDiffBrief["ignorePaths"]);
    if (ignorePaths) {
      diffConfig.ignorePaths = ignorePaths;
    }
    if (
      diffConfig.largeDiffLines !== undefined ||
      diffConfig.broadFilesCount !== undefined ||
      diffConfig.ignorePaths !== undefined
    ) {
      config.diffBrief = diffConfig;
    }
  }

  const rawImpact = asObject(parsed["impact"]);
  if (rawImpact) {
    const impactConfig: ImpactConfig = {};
    const ignoreDirs = asStringArray(rawImpact["ignoreDirs"]);
    if (ignoreDirs) {
      impactConfig.ignoreDirs = ignoreDirs;
    }
    const pathAliases = parseStringArrayMap(rawImpact["pathAliases"]);
    if (pathAliases) {
      impactConfig.pathAliases = pathAliases;
    }
    if (impactConfig.ignoreDirs !== undefined || impactConfig.pathAliases !== undefined) {
      config.impact = impactConfig;
    }
  }

  const rawHooks = asObject(parsed["hooks"]);
  if (rawHooks) {
    const hooksConfig: HooksConfig = {};
    const rawEnabled = asObject(rawHooks["enabled"]);
    if (rawEnabled) {
      const enabled: Record<string, boolean> = {};
      for (const [hookName, val] of Object.entries(rawEnabled)) {
        if (typeof val === "boolean") {
          enabled[hookName] = val;
        }
      }
      if (Object.keys(enabled).length > 0) {
        hooksConfig.enabled = enabled;
      }
    }
    const rawCareful = asObject(rawHooks["carefulShell"]);
    if (rawCareful) {
      const carefulConfig: CarefulShellConfig = {};
      const extraAskPatterns = asStringArray(rawCareful["extraAskPatterns"]);
      if (extraAskPatterns) {
        carefulConfig.extraAskPatterns = extraAskPatterns;
      }
      const extraDenyPatterns = asStringArray(rawCareful["extraDenyPatterns"]);
      if (extraDenyPatterns) {
        carefulConfig.extraDenyPatterns = extraDenyPatterns;
      }
      if (carefulConfig.extraAskPatterns || carefulConfig.extraDenyPatterns) {
        hooksConfig.carefulShell = carefulConfig;
      }
    }
    const rawLoop = asObject(rawHooks["loopBreaker"]);
    if (rawLoop) {
      const loopConfig: LoopBreakerConfig = {};
      const attackPremiseAt = asPositiveInt(rawLoop["attackPremiseAt"], 1);
      if (attackPremiseAt !== undefined) {
        loopConfig.attackPremiseAt = attackPremiseAt;
      }
      const circuitBreakerAt = asPositiveInt(rawLoop["circuitBreakerAt"], 2);
      if (circuitBreakerAt !== undefined) {
        loopConfig.circuitBreakerAt = circuitBreakerAt;
      }
      const editChurnAt = asPositiveInt(rawLoop["editChurnAt"], 2);
      if (editChurnAt !== undefined) {
        loopConfig.editChurnAt = editChurnAt;
      }
      const historyWindow = asPositiveInt(rawLoop["historyWindow"], 3);
      if (historyWindow !== undefined) {
        loopConfig.historyWindow = historyWindow;
      }
      if (Object.keys(loopConfig).length > 0) {
        hooksConfig.loopBreaker = loopConfig;
      }
    }
    if (hooksConfig.enabled || hooksConfig.carefulShell || hooksConfig.loopBreaker) {
      config.hooks = hooksConfig;
    }
  }

  const rawWorktree = asObject(parsed["worktree"]);
  if (rawWorktree) {
    const worktreeConfig: WorktreeConfig = {};
    const branchPrefix = normalizeWorktreeBranchPrefix(rawWorktree["branchPrefix"]);
    if (branchPrefix) {
      worktreeConfig.branchPrefix = branchPrefix;
    }
    if (typeof rawWorktree["baseDir"] === "string" && rawWorktree["baseDir"].trim().length > 0) {
      worktreeConfig.baseDir = rawWorktree["baseDir"].trim();
    }
    if (worktreeConfig.branchPrefix !== undefined || worktreeConfig.baseDir !== undefined) {
      config.worktree = worktreeConfig;
    }
  }

  const rawScope = asObject(parsed["scope"]);
  if (rawScope) {
    const defaultPaths = asStringArray(rawScope["defaultPaths"]);
    if (defaultPaths) {
      config.scope = { defaultPaths };
    }
  }

  const rawAgents = asObject(parsed["agents"]);
  if (rawAgents) {
    const agentsConfig: AgentsConfig = {};

    const rawTiers = asObject(rawAgents["modelTiers"]);
    if (rawTiers) {
      const modelTiers: Record<string, AgentModelTier> = {};
      for (const [agentName, tierValue] of Object.entries(rawTiers)) {
        if (typeof tierValue === "string") {
          const normalized = tierValue.trim().toLowerCase();
          if (VALID_MODEL_TIER_SET.has(normalized)) {
            modelTiers[agentName] = normalized as AgentModelTier;
          }
        }
      }
      if (Object.keys(modelTiers).length > 0) {
        agentsConfig.modelTiers = modelTiers;
      }
    }

    const rawModels = asObject(rawAgents["models"]);
    if (rawModels) {
      const modelsConfig: AgentModelsConfig = {};
      const antigravity = parseTargetModelsMap(rawModels["antigravity"], "antigravity");
      if (antigravity) {
        modelsConfig.antigravity = antigravity;
      }
      const claude = parseTargetModelsMap(rawModels["claude"], "claude");
      if (claude) {
        modelsConfig.claude = claude;
      }
      const byAgent: Record<string, string> = {};
      for (const [key, val] of Object.entries(rawModels)) {
        if (key === "antigravity" || key === "claude") continue;
        if (typeof val === "string" && val.trim().length > 0) {
          byAgent[key] = val.trim();
        }
      }
      if (Object.keys(byAgent).length > 0) {
        modelsConfig.byAgent = byAgent;
      }
      if (modelsConfig.antigravity || modelsConfig.claude || modelsConfig.byAgent) {
        agentsConfig.models = modelsConfig;
      }
    }

    if (agentsConfig.modelTiers || agentsConfig.models) {
      config.agents = agentsConfig;
    }
  }

  return config;
}

export function buildDefaultProjectConfig(
  manifest: ButterflyManifest
): ResolvedProjectConfig["config"] {
  const modelTiers: Record<string, AgentModelTier> = {};
  for (const agent of manifest.agents) {
    modelTiers[agent.name] = agent.modelTier ?? "balanced";
  }
  return {
    schemaVersion: 1,
    agents: {
      modelTiers,
      models: {
        antigravity: { ...DEFAULT_AGENT_MODELS.antigravity },
        claude: { ...DEFAULT_AGENT_MODELS.claude },
      },
    },
    hooks: {
      enabled: { ...DEFAULT_HOOKS_ENABLED },
      carefulShell: {
        extraAskPatterns: [],
        extraDenyPatterns: [],
      },
      loopBreaker: { ...DEFAULT_LOOP_BREAKER_CONFIG },
    },
    slopScan: {
      strict: false,
      ignorePaths: [],
      ignoreRules: [],
      ignoreRulesByPath: {},
    },
    verify: {
      maxLines: DEFAULT_VERIFY_CONFIG.maxLines,
      timeoutMs: DEFAULT_VERIFY_CONFIG.timeoutMs,
      gates: [],
    },
    diffBrief: {
      largeDiffLines: DEFAULT_DIFF_BRIEF_CONFIG.largeDiffLines,
      broadFilesCount: DEFAULT_DIFF_BRIEF_CONFIG.broadFilesCount,
      ignorePaths: [],
    },
    impact: {
      ignoreDirs: [],
      pathAliases: {},
    },
    worktree: {
      branchPrefix: DEFAULT_WORKTREE_CONFIG.branchPrefix,
      baseDir: DEFAULT_WORKTREE_CONFIG.baseDir,
    },
    scope: {
      defaultPaths: [],
    },
  };
}

export function resolveEffectiveProjectConfig(
  cwd: string,
  manifest: ButterflyManifest
): ResolvedProjectConfig {
  const configPath = path.join(path.resolve(cwd), ".butterfly", "config.json");
  const exists = fs.existsSync(configPath);
  const loaded = loadProjectConfig(cwd);
  const base = buildDefaultProjectConfig(manifest);

  const mergedEnabled: Record<string, boolean> = {
    ...base.hooks.enabled,
    ...(loaded.hooks?.enabled ?? {}),
    "secret-shield": true,
  };

  return {
    configPath,
    exists,
    config: {
      schemaVersion: loaded.schemaVersion ?? base.schemaVersion,
      agents: {
        modelTiers: {
          ...base.agents.modelTiers,
          ...(loaded.agents?.modelTiers ?? {}),
        },
        models: {
          antigravity: {
            ...base.agents.models.antigravity,
            ...(loaded.agents?.models?.antigravity ?? {}),
          },
          claude: {
            ...base.agents.models.claude,
            ...(loaded.agents?.models?.claude ?? {}),
          },
          ...(loaded.agents?.models?.byAgent
            ? { byAgent: loaded.agents.models.byAgent }
            : {}),
        },
      },
      hooks: {
        enabled: mergedEnabled,
        carefulShell: {
          extraAskPatterns: loaded.hooks?.carefulShell?.extraAskPatterns ?? [],
          extraDenyPatterns: loaded.hooks?.carefulShell?.extraDenyPatterns ?? [],
        },
        loopBreaker: {
          attackPremiseAt:
            loaded.hooks?.loopBreaker?.attackPremiseAt ?? base.hooks.loopBreaker.attackPremiseAt,
          circuitBreakerAt:
            loaded.hooks?.loopBreaker?.circuitBreakerAt ?? base.hooks.loopBreaker.circuitBreakerAt,
          editChurnAt:
            loaded.hooks?.loopBreaker?.editChurnAt ?? base.hooks.loopBreaker.editChurnAt,
          historyWindow:
            loaded.hooks?.loopBreaker?.historyWindow ?? base.hooks.loopBreaker.historyWindow,
        },
      },
      slopScan: {
        strict: loaded.slopScan?.strict ?? base.slopScan.strict,
        ignorePaths: loaded.slopScan?.ignorePaths ?? [],
        ignoreRules: loaded.slopScan?.ignoreRules ?? [],
        ignoreRulesByPath: loaded.slopScan?.ignoreRulesByPath ?? {},
      },
      verify: {
        maxLines: loaded.verify?.maxLines ?? base.verify.maxLines,
        timeoutMs: loaded.verify?.timeoutMs ?? base.verify.timeoutMs,
        gates: loaded.verify?.gates ?? [],
      },
      diffBrief: {
        largeDiffLines: loaded.diffBrief?.largeDiffLines ?? base.diffBrief.largeDiffLines,
        broadFilesCount: loaded.diffBrief?.broadFilesCount ?? base.diffBrief.broadFilesCount,
        ignorePaths: loaded.diffBrief?.ignorePaths ?? [],
      },
      impact: {
        ignoreDirs: loaded.impact?.ignoreDirs ?? [],
        pathAliases: loaded.impact?.pathAliases ?? {},
      },
      worktree: {
        branchPrefix: loaded.worktree?.branchPrefix ?? base.worktree.branchPrefix,
        baseDir: loaded.worktree?.baseDir ?? base.worktree.baseDir,
      },
      scope: {
        defaultPaths: loaded.scope?.defaultPaths ?? [],
      },
    },
  };
}

export function resolveConfiguredAgentModel(options: {
  agentName: string;
  target: AgentModelTarget;
  defaultTier?: AgentModelTier;
  config?: ButterflyProjectConfig;
  requireConfigured?: boolean;
}): ResolvedAgentModel | undefined {
  const configuredTier = options.config?.agents?.modelTiers?.[options.agentName];
  const tier: AgentModelTier = configuredTier ?? options.defaultTier ?? "balanced";
  const models = options.config?.agents?.models;

  const targetAgentOverride = models?.[options.target]?.[options.agentName];
  if (typeof targetAgentOverride === "string" && isValidModelForTarget(options.target, targetAgentOverride)) {
    return {
      tier,
      model: targetAgentOverride.trim(),
      source: "agent-target-override",
    };
  }

  const flatAgentOverride = models?.byAgent?.[options.agentName];
  if (typeof flatAgentOverride === "string" && isValidModelForTarget(options.target, flatAgentOverride)) {
    return {
      tier,
      model: flatAgentOverride.trim(),
      source: "agent-override",
    };
  }

  if (options.requireConfigured && !configuredTier && !options.defaultTier) {
    return undefined;
  }

  const tierTargetOverride = models?.[options.target]?.[tier];
  if (typeof tierTargetOverride === "string" && isValidModelForTarget(options.target, tierTargetOverride)) {
    return {
      tier,
      model: tierTargetOverride.trim(),
      source: "tier-target-override",
    };
  }

  return {
    tier,
    model: DEFAULT_AGENT_MODELS[options.target][tier],
    source: "default",
  };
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
