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
  safeRemoveLink,
  uninstallManagedDirectory,
  uninstallManagedFile,
} from "./fs-link.ts";

export { validateRepository } from "./validator.ts";

export {
  SECRET_RULES,
  buildDiffBrief,
  buildRepoMap,
  classifyFileBucket,
  cleanWorktree,
  compressCommandOutput,
  computeRepoStats,
  createWorktree,
  detectInlineComment,
  findSecretRuleMatch,
  listWorktrees,
  runGitWhy,
  runSlopScan,
  runSubprocess,
  runTraceFail,
  runVerify,
  scaffoldAgent,
  scaffoldSkill,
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
  RepoGateCandidate,
  RepoGitInfo,
  RepoMapResult,
  RepoStatsResult,
  ScaffoldResult,
  SecretPatternRule,
  SkillStatsEntry,
  SlopFinding,
  SlopScanResult,
  SubprocessResult,
  TraceFailResult,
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
