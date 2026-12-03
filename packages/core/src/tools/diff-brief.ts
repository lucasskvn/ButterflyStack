import path from "node:path";
import { loadProjectConfig, matchesConfigPath } from "../config.ts";
import { runSubprocess } from "./exec.ts";

export type DiffFileBucket = "source" | "tests" | "docs" | "config";

export interface DiffFileStat {
  path: string;
  bucket: DiffFileBucket;
  insertions: number;
  deletions: number;
  untracked?: boolean;
}

export interface DiffBriefResult {
  cwd: string;
  isGitRepo: boolean;
  mode: "working-tree" | "staged" | "base";
  baseRef?: string;
  filesChanged: number;
  insertions: number;
  deletions: number;
  buckets: Record<DiffFileBucket, number>;
  files: DiffFileStat[];
  signals: string[];
  error?: string;
}

export function classifyFileBucket(filePath: string): DiffFileBucket {
  const norm = filePath.replace(/\\/g, "/").toLowerCase();
  const base = path.posix.basename(norm);

  if (
    norm.includes("/test/") ||
    norm.includes("/tests/") ||
    norm.includes("/evals/") ||
    norm.startsWith("evals/") ||
    norm.startsWith("test/") ||
    norm.startsWith("tests/") ||
    /\.(test|spec)\.[a-z0-9]+$/.test(base) ||
    /_test\.(go|py)$/.test(base)
  ) {
    return "tests";
  }

  if (norm.endsWith(".md") || norm.endsWith(".mdx") || norm.startsWith("docs/")) {
    return "docs";
  }

  if (
    norm.endsWith(".json") ||
    norm.endsWith(".yaml") ||
    norm.endsWith(".yml") ||
    norm.endsWith(".toml") ||
    norm.endsWith(".lock") ||
    base.startsWith(".")
  ) {
    return "config";
  }

  return "source";
}

export function buildDiffBrief(options: {
  cwd: string;
  base?: string;
  staged?: boolean;
}): DiffBriefResult {
  const absCwd = path.resolve(options.cwd);
  const inside = runSubprocess("git", ["rev-parse", "--is-inside-work-tree"], { cwd: absCwd });
  if (inside.exitCode !== 0 || inside.stdout.trim() !== "true") {
    return {
      cwd: absCwd,
      isGitRepo: false,
      mode: options.base ? "base" : options.staged ? "staged" : "working-tree",
      baseRef: options.base,
      filesChanged: 0,
      insertions: 0,
      deletions: 0,
      buckets: { source: 0, tests: 0, docs: 0, config: 0 },
      files: [],
      signals: [],
      error: "Not inside a git repository.",
    };
  }

  const mode = options.base ? "base" : options.staged ? "staged" : "working-tree";
  const diffArgs = ["diff", "--numstat"];
  if (options.base) {
    diffArgs.push(`${options.base}...HEAD`);
  } else if (options.staged) {
    diffArgs.push("--cached");
  } else {
    const hasHead = runSubprocess("git", ["rev-parse", "--verify", "HEAD"], { cwd: absCwd });
    if (hasHead.exitCode === 0) {
      diffArgs.push("HEAD");
    }
  }

  const diffRes = runSubprocess("git", diffArgs, { cwd: absCwd });
  if (diffRes.exitCode !== 0) {
    return {
      cwd: absCwd,
      isGitRepo: true,
      mode,
      baseRef: options.base,
      filesChanged: 0,
      insertions: 0,
      deletions: 0,
      buckets: { source: 0, tests: 0, docs: 0, config: 0 },
      files: [],
      signals: [],
      error: diffRes.stderr.trim() || "git diff failed.",
    };
  }

  const diffConfig = loadProjectConfig(absCwd).diffBrief;
  const ignorePatterns = diffConfig?.ignorePaths ?? [];
  const shouldIgnore = (filePath: string): boolean => {
    const norm = filePath.replace(/\\/g, "/");
    return ignorePatterns.some((pat) => matchesConfigPath(norm, pat));
  };

  const filesMap = new Map<string, DiffFileStat>();
  for (const line of diffRes.stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split("\t");
    if (parts.length < 3) continue;
    const ins = parts[0] === "-" ? 0 : Number.parseInt(parts[0] ?? "0", 10) || 0;
    const del = parts[1] === "-" ? 0 : Number.parseInt(parts[1] ?? "0", 10) || 0;
    const filePath = parts.slice(2).join("\t");
    if (shouldIgnore(filePath)) continue;
    filesMap.set(filePath, {
      path: filePath,
      bucket: classifyFileBucket(filePath),
      insertions: ins,
      deletions: del,
    });
  }

  if (mode === "working-tree") {
    const statusRes = runSubprocess("git", ["status", "--porcelain"], { cwd: absCwd });
    if (statusRes.exitCode === 0) {
      for (const line of statusRes.stdout.split(/\r?\n/)) {
        if (!line.startsWith("?? ")) continue;
        const filePath = line.slice(3).trim();
        if (filePath.length > 0 && !filesMap.has(filePath) && !shouldIgnore(filePath)) {
          filesMap.set(filePath, {
            path: filePath,
            bucket: classifyFileBucket(filePath),
            insertions: 0,
            deletions: 0,
            untracked: true,
          });
        }
      }
    }
  }

  const files = [...filesMap.values()].sort(
    (a, b) => b.insertions + b.deletions - (a.insertions + a.deletions)
  );
  const buckets: Record<DiffFileBucket, number> = { source: 0, tests: 0, docs: 0, config: 0 };
  let insertions = 0;
  let deletions = 0;

  for (const f of files) {
    buckets[f.bucket]++;
    insertions += f.insertions;
    deletions += f.deletions;
  }

  const largeDiffLines = diffConfig?.largeDiffLines ?? 500;
  const broadFilesCount = diffConfig?.broadFilesCount ?? 15;
  const signals: string[] = [];
  if (buckets.source > 0 && buckets.tests === 0) {
    signals.push("Source files changed without corresponding test changes.");
  }
  if (insertions + deletions > largeDiffLines) {
    signals.push(`Large diff (${insertions + deletions} lines changed); consider splitting or careful review.`);
  }
  if (files.length > broadFilesCount) {
    signals.push(`Broad change footprint (${files.length} files touched).`);
  }
  if (files.some((f) => f.untracked)) {
    signals.push("Untracked files present in working tree.");
  }

  return {
    cwd: absCwd,
    isGitRepo: true,
    mode,
    baseRef: options.base,
    filesChanged: files.length,
    insertions,
    deletions,
    buckets,
    files,
    signals,
  };
}
