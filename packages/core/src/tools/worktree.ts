import fs from "node:fs";
import path from "node:path";
import { loadProjectConfig, normalizeWorktreeBranchPrefix } from "../config.ts";
import { pathsEqual, resolveRealpath } from "../fs-link.ts";
import { runSubprocess } from "./exec.ts";

export interface WorktreeEntry {
  path: string;
  head: string;
  branch: string | null;
  detached: boolean;
  bare: boolean;
}

export interface WorktreeListResult {
  cwd: string;
  repoRoot: string;
  ok: boolean;
  worktrees: WorktreeEntry[];
  error?: string;
}

export interface WorktreeActionResult {
  action: "create" | "clean";
  name: string;
  branch: string;
  path: string;
  ok: boolean;
  detail: string;
  error?: string;
}

const WORKTREE_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function assertValidWorktreeName(name: string): void {
  if (!WORKTREE_NAME_RE.test(name) || name.length > 48) {
    throw new Error(
      `Invalid worktree name '${name}'. Expected lowercase kebab-case (1-48 chars, e.g., 'arena-a').`
    );
  }
}

function resolveGitRepoRoot(cwd: string): string | null {
  const res = runSubprocess("git", ["rev-parse", "--show-toplevel"], { cwd: path.resolve(cwd) });
  if (res.exitCode !== 0 || !res.stdout.trim()) {
    return null;
  }
  return resolveRealpath(res.stdout.trim());
}

function defaultWorktreeBase(repoRoot: string): string {
  return path.join(path.dirname(repoRoot), ".butterfly-worktrees", path.basename(repoRoot));
}

function resolveWorktreeConfig(
  repoRoot: string,
  explicitDestRoot?: string
): { branchPrefix: string; destBase: string } {
  const worktreeCfg = loadProjectConfig(repoRoot).worktree;
  const branchPrefix = normalizeWorktreeBranchPrefix(worktreeCfg?.branchPrefix) ?? "bstack/";
  let destBase: string;
  if (explicitDestRoot) {
    destBase = resolveRealpath(explicitDestRoot);
  } else if (worktreeCfg?.baseDir) {
    const rawBase = worktreeCfg.baseDir;
    const candidate = path.isAbsolute(rawBase) ? rawBase : path.resolve(repoRoot, rawBase);
    destBase = resolveRealpath(candidate);
  } else {
    destBase = defaultWorktreeBase(repoRoot);
  }
  return { branchPrefix, destBase };
}

function parsePorcelainWorktrees(stdout: string): WorktreeEntry[] {
  const entries: WorktreeEntry[] = [];
  let current: Partial<WorktreeEntry> | null = null;

  const flush = () => {
    if (current && current.path) {
      entries.push({
        path: path.resolve(current.path),
        head: current.head ?? "",
        branch: current.branch ?? null,
        detached: Boolean(current.detached),
        bare: Boolean(current.bare),
      });
    }
    current = null;
  };

  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      flush();
      continue;
    }
    if (trimmed.startsWith("worktree ")) {
      flush();
      current = { path: trimmed.slice(9).trim(), branch: null, detached: false, bare: false };
      continue;
    }
    if (!current) continue;
    if (trimmed.startsWith("HEAD ")) {
      current.head = trimmed.slice(5).trim();
    } else if (trimmed.startsWith("branch ")) {
      const ref = trimmed.slice(7).trim();
      current.branch = ref.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : ref;
    } else if (trimmed === "detached") {
      current.detached = true;
    } else if (trimmed === "bare") {
      current.bare = true;
    }
  }
  flush();
  return entries;
}

export function listWorktrees(cwd: string): WorktreeListResult {
  const absCwd = path.resolve(cwd);
  const repoRoot = resolveGitRepoRoot(absCwd);
  if (!repoRoot) {
    return {
      cwd: absCwd,
      repoRoot: absCwd,
      ok: false,
      worktrees: [],
      error: "Not inside a git repository.",
    };
  }

  const res = runSubprocess("git", ["worktree", "list", "--porcelain"], { cwd: repoRoot });
  if (res.exitCode !== 0) {
    return {
      cwd: absCwd,
      repoRoot,
      ok: false,
      worktrees: [],
      error: res.stderr.trim() || "git worktree list failed.",
    };
  }

  return {
    cwd: absCwd,
    repoRoot,
    ok: true,
    worktrees: parsePorcelainWorktrees(res.stdout),
  };
}

export function createWorktree(options: {
  cwd: string;
  name: string;
  base?: string;
  destRoot?: string;
}): WorktreeActionResult {
  const defaultBranch = `bstack/${options.name}`;
  try {
    assertValidWorktreeName(options.name);
  } catch (err) {
    return {
      action: "create",
      name: options.name,
      branch: defaultBranch,
      path: "",
      ok: false,
      detail: "Validation failed",
      error: err instanceof Error ? err.message : String(err),
    };
  }

  const repoRoot = resolveGitRepoRoot(options.cwd);
  if (!repoRoot) {
    return {
      action: "create",
      name: options.name,
      branch: defaultBranch,
      path: "",
      ok: false,
      detail: "Not a git repository",
      error: "Not inside a git repository.",
    };
  }

  const resolvedConfig = resolveWorktreeConfig(repoRoot, options.destRoot);
  const branch = `${resolvedConfig.branchPrefix}${options.name}`;

  const hasHead = runSubprocess("git", ["rev-parse", "--verify", "HEAD"], { cwd: repoRoot });
  if (hasHead.exitCode !== 0) {
    return {
      action: "create",
      name: options.name,
      branch,
      path: "",
      ok: false,
      detail: "Missing HEAD commit",
      error: "Cannot create worktree before initial git commit.",
    };
  }

  const destBase = resolvedConfig.destBase;
  const worktreePath = path.join(destBase, options.name);

  if (fs.existsSync(worktreePath)) {
    return {
      action: "create",
      name: options.name,
      branch,
      path: worktreePath,
      ok: false,
      detail: "Path already exists",
      error: `Worktree path already exists: ${worktreePath}`,
    };
  }

  fs.mkdirSync(path.dirname(worktreePath), { recursive: true });
  const baseRef = options.base?.trim() || "HEAD";
  const addRes = runSubprocess(
    "git",
    ["worktree", "add", "-b", branch, worktreePath, baseRef],
    { cwd: repoRoot }
  );

  if (addRes.exitCode !== 0) {
    return {
      action: "create",
      name: options.name,
      branch,
      path: worktreePath,
      ok: false,
      detail: "git worktree add failed",
      error: addRes.stderr.trim() || addRes.stdout.trim() || "git worktree add failed.",
    };
  }

  return {
    action: "create",
    name: options.name,
    branch,
    path: worktreePath,
    ok: true,
    detail: `Created isolated worktree '${worktreePath}' on branch '${branch}' from '${baseRef}'`,
  };
}

export function cleanWorktree(options: {
  cwd: string;
  name: string;
  destRoot?: string;
}): WorktreeActionResult {
  const defaultBranch = `bstack/${options.name}`;
  try {
    assertValidWorktreeName(options.name);
  } catch (err) {
    return {
      action: "clean",
      name: options.name,
      branch: defaultBranch,
      path: "",
      ok: false,
      detail: "Validation failed",
      error: err instanceof Error ? err.message : String(err),
    };
  }

  const listed = listWorktrees(options.cwd);
  if (!listed.ok) {
    return {
      action: "clean",
      name: options.name,
      branch: defaultBranch,
      path: "",
      ok: false,
      detail: "List failed",
      error: listed.error,
    };
  }

  const resolvedConfig = resolveWorktreeConfig(listed.repoRoot, options.destRoot);
  const branch = `${resolvedConfig.branchPrefix}${options.name}`;
  const expectedPath = path.join(resolvedConfig.destBase, options.name);
  const match = listed.worktrees.find(
    (wt) => pathsEqual(wt.path, expectedPath) || wt.branch === branch
  );

  if (!match) {
    return {
      action: "clean",
      name: options.name,
      branch,
      path: expectedPath,
      ok: false,
      detail: "Worktree not found",
      error: `No active worktree found for '${options.name}'.`,
    };
  }

  if (pathsEqual(match.path, listed.repoRoot)) {
    return {
      action: "clean",
      name: options.name,
      branch,
      path: match.path,
      ok: false,
      detail: "Refused main worktree",
      error: "Refusing to remove the primary repository worktree.",
    };
  }

  if (fs.existsSync(match.path)) {
    const statusRes = runSubprocess("git", ["status", "--porcelain"], { cwd: match.path });
    if (statusRes.exitCode === 0 && statusRes.stdout.trim().length > 0) {
      return {
        action: "clean",
        name: options.name,
        branch,
        path: match.path,
        ok: false,
        detail: "Dirty worktree preserved",
        error: `Worktree '${match.path}' has uncommitted changes; commit or discard them before cleaning.`,
      };
    }
  }

  const removeRes = runSubprocess("git", ["worktree", "remove", match.path], {
    cwd: listed.repoRoot,
  });
  if (removeRes.exitCode !== 0) {
    return {
      action: "clean",
      name: options.name,
      branch,
      path: match.path,
      ok: false,
      detail: "git worktree remove failed",
      error: removeRes.stderr.trim() || "git worktree remove failed.",
    };
  }

  const branchTarget = match.branch ?? branch;
  const branchRes = runSubprocess("git", ["branch", "-d", branchTarget], { cwd: listed.repoRoot });
  const branchNote =
    branchRes.exitCode === 0
      ? `and deleted branch '${branchTarget}'`
      : `(branch '${branchTarget}' kept: unmerged or already removed)`;

  return {
    action: "clean",
    name: options.name,
    branch: branchTarget,
    path: match.path,
    ok: true,
    detail: `Removed worktree '${match.path}' ${branchNote}`,
  };
}
