export { runSubprocess, stripAnsi } from "./exec.ts";
export type { SubprocessResult } from "./exec.ts";

export { buildRepoMap } from "./repo-map.ts";
export type { RepoGateCandidate, RepoGitInfo, RepoMapResult } from "./repo-map.ts";

export { buildDiffBrief, classifyFileBucket } from "./diff-brief.ts";
export type { DiffBriefResult, DiffFileBucket, DiffFileStat } from "./diff-brief.ts";

export { detectInlineComment, runSlopScan } from "./slop-scan.ts";
export type { SlopFinding, SlopScanResult } from "./slop-scan.ts";

export { compressCommandOutput, runTraceFail } from "./trace-fail.ts";
export type { TraceFailResult } from "./trace-fail.ts";

export { runVerify } from "./verify.ts";
export type { VerifyGateResult, VerifyResult } from "./verify.ts";

export { computeRepoStats } from "./stats.ts";
export type {
  AdapterFootprintEstimate,
  AgentStatsEntry,
  RepoStatsResult,
  SkillStatsEntry,
} from "./stats.ts";

export { scaffoldAgent, scaffoldSkill } from "./scaffold.ts";
export type { ScaffoldResult } from "./scaffold.ts";

export { runGitWhy } from "./git-why.ts";
export type { GitWhyCommit, GitWhyResult } from "./git-why.ts";

export { cleanWorktree, createWorktree, listWorktrees } from "./worktree.ts";
export type {
  WorktreeActionResult,
  WorktreeEntry,
  WorktreeListResult,
} from "./worktree.ts";

export { SECRET_RULES, findSecretRuleMatch } from "./secrets.ts";
export type { SecretPatternRule } from "./secrets.ts";
