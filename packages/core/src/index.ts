export { parseFrontmatter } from "./frontmatter.ts";
export type { FrontmatterValue, ParsedFrontmatter } from "./frontmatter.ts";

export { MANIFEST_FILENAME, findRepoRoot, loadManifest } from "./manifest.ts";

export {
  BLOCK_END,
  BLOCK_START,
  hasManagedBlock,
  removeManagedBlock,
  upsertManagedBlock,
} from "./managed-block.ts";

export {
  MANAGED_MARKER_FILE,
  inspectManagedDirectory,
  inspectManagedFile,
  installDirectory,
  installFile,
  isPathInside,
  pathsEqual,
  resolveRealpath,
  safeRemoveLink,
  uninstallManagedDirectory,
  uninstallManagedFile,
} from "./fs-link.ts";

export { validateRepository } from "./validator.ts";

export { loadProjectConfig, matchesConfigPath } from "./config.ts";
export type {
  ButterflyProjectConfig,
  ImpactConfig,
  SlopScanConfig,
  VerifyConfig,
  VerifyGateConfig,
  VerifyGateName,
} from "./config.ts";

export {
  SECRET_RULES,
  analyzeImpact,
  buildDiffBrief,
  buildRepoMap,
  classifyFileBucket,
  cleanWorktree,
  clearScope,
  compressCommandOutput,
  computeRepoStats,
  createWorktree,
  detectInlineComment,
  evaluateSkillTriggers,
  findSecretRuleMatch,
  getScope,
  initWorkspace,
  isPathAllowedByScope,
  listWorktrees,
  manageHypothesisLog,
  runGitWhy,
  runSlopScan,
  runSubprocess,
  runTraceFail,
  runVerify,
  scaffoldAgent,
  scaffoldSkill,
  setScope,
  stripAnsi,
} from "./tools/index.ts";
export type {
  AdapterFootprintEstimate,
  AgentStatsEntry,
  DiffBriefResult,
  DiffFileBucket,
  DiffFileStat,
  GitWhyCommit,
  GitWhyResult,
  HypothesisEntry,
  HypothesisLogResult,
  HypothesisStatus,
  ImpactResult,
  InitFileAction,
  InitWorkspaceResult,
  RepoGateCandidate,
  RepoGitInfo,
  RepoMapResult,
  RepoStatsResult,
  ScaffoldResult,
  ScopeResult,
  ScopeState,
  SecretPatternRule,
  SkillOverlapWarning,
  SkillStatsEntry,
  SlopFinding,
  SlopScanResult,
  SubprocessResult,
  TraceFailResult,
  TriggerCase,
  TriggerCaseResult,
  TriggerEvalResult,
  TriggerScoreEntry,
  VerifyGateResult,
  VerifyResult,
  WorktreeActionResult,
  WorktreeEntry,
  WorktreeListResult,
} from "./tools/index.ts";

export { evaluateHook, formatHookOutput, normalizeHookInput } from "./hooks/index.ts";
export type {
  CanonicalHookDecision,
  CanonicalHookInput,
  HookAdapterId,
  HookDecision,
  HookName,
} from "./hooks/index.ts";

export type {
  AdapterId,
  AgentManifestEntry,
  BudgetConfig,
  ButterflyManifest,
  DoctorCheck,
  DoctorCheckStatus,
  DoctorReport,
  HookDefinition,
  HooksRegistry,
  InstallAction,
  InstallActionStatus,
  InstallMode,
  InstallProfile,
  InstallResult,
  InstallScope,
  SkillFrontmatter,
  SkillManifestEntry,
  UninstallResult,
  ValidationIssue,
  ValidationResult,
  ValidationSeverity,
  ValidationStats,
} from "./types.ts";
