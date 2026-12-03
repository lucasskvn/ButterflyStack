export type InstallMode = "link" | "copy";

export type InstallScope = "project" | "global";

export type InstallProfile = "core" | "full";

export type AdapterId = "antigravity" | "claude" | "cursor" | "codex" | "gemini";

export interface BudgetConfig {
  corePrinciplesMaxBytes: number;
  skillMaxLines: number;
  skillNameMaxChars: number;
  skillDescriptionMaxChars: number;
}

export interface SkillManifestEntry {
  name: string;
  path: string;
  category: string;
  profiles: InstallProfile[];
}

export type AgentModelTier = "fast" | "balanced" | "reasoning" | "inherit";

export const VALID_AGENT_MODEL_TIERS: readonly AgentModelTier[] = [
  "fast",
  "balanced",
  "reasoning",
  "inherit",
];

export interface AgentManifestEntry {
  name: string;
  path: string;
  profiles: InstallProfile[];
  modelTier?: AgentModelTier;
}

export interface HookDefinition {
  name: string;
  event: string;
  matcher?: string;
  enabled?: boolean;
  description?: string;
}

export interface HooksRegistry {
  schemaVersion: number;
  hooks: HookDefinition[];
}

export interface ButterflyManifest {
  schemaVersion: number;
  name: string;
  displayName: string;
  version: string;
  description: string;
  author: {
    name: string;
    url?: string;
  };
  repository: string;
  logo: string;
  suggestedPrompts: string[];
  budgets: BudgetConfig;
  principles: {
    core: string;
    safety: string;
  };
  skills: SkillManifestEntry[];
  agents: AgentManifestEntry[];
  hooksFile: string;
}

export interface SkillFrontmatter {
  name?: string;
  description?: string;
  license?: string;
  compatibility?: string;
  metadata?: Record<string, string>;
  [key: string]: string | Record<string, string> | undefined;
}

export type ValidationSeverity = "error" | "warning";

export interface ValidationIssue {
  severity: ValidationSeverity;
  code: string;
  file: string;
  message: string;
}

export interface ValidationStats {
  corePrinciplesBytes: number;
  corePrinciplesMaxBytes: number;
  skillsChecked: number;
  agentsChecked: number;
  hooksChecked: number;
}

export interface ValidationResult {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  stats: ValidationStats;
}

export type InstallActionStatus =
  | "created"
  | "updated"
  | "unchanged"
  | "removed"
  | "skipped"
  | "conflict"
  | "planned";

export interface InstallAction {
  kind: "skill" | "agent" | "rules" | "manifest" | "asset" | "doc" | "dir" | "hooks" | "mcp";
  target: string;
  status: InstallActionStatus;
  detail: string;
}

export interface InstallResult {
  adapter: AdapterId;
  scope: InstallScope;
  mode: InstallMode;
  profile: InstallProfile;
  destBase: string;
  dryRun: boolean;
  ok: boolean;
  actions: InstallAction[];
}

export interface UninstallResult {
  adapter: AdapterId;
  scope: InstallScope;
  destBase: string;
  dryRun: boolean;
  ok: boolean;
  actions: InstallAction[];
}

export type DoctorCheckStatus = "ok" | "warn" | "fail";

export interface DoctorCheck {
  name: string;
  target: string;
  status: DoctorCheckStatus;
  detail: string;
}

export interface DoctorReport {
  adapter: AdapterId;
  scope: InstallScope;
  destBase: string;
  ok: boolean;
  checks: DoctorCheck[];
}
