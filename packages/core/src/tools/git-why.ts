import fs from "node:fs";
import path from "node:path";
import { resolveRealpath } from "../fs-link.ts";
import { runSubprocess } from "./exec.ts";

export interface GitWhyCommit {
  sha: string;
  shortSha: string;
  date: string;
  author: string;
  subject: string;
  body: string;
}

export interface GitWhyResult {
  cwd: string;
  file: string;
  lineRange?: string;
  ok: boolean;
  commits: GitWhyCommit[];
  error?: string;
}

function normalizeLineRange(raw: string): string {
  const cleaned = raw.trim();
  const single = /^(\d+)$/.exec(cleaned);
  if (single && single[1]) {
    const n = Number.parseInt(single[1], 10);
    if (n <= 0) throw new Error(`Invalid line number '${raw}'. Expected positive integer.`);
    return `${n},${n}`;
  }
  const pair = /^(\d+)[:,-](\d+)$/.exec(cleaned);
  if (pair && pair[1] && pair[2]) {
    const start = Number.parseInt(pair[1], 10);
    const end = Number.parseInt(pair[2], 10);
    if (start <= 0 || end < start) {
      throw new Error(`Invalid line range '${raw}'. Expected start <= end with positive integers.`);
    }
    return `${start},${end}`;
  }
  throw new Error(`Invalid --line '${raw}'. Expected '<line>' or '<start>:<end>'.`);
}

function parseGitWhyRecords(stdout: string): GitWhyCommit[] {
  const commits: GitWhyCommit[] = [];
  for (const record of stdout.split("\x1e")) {
    const trimmed = record.trim();
    if (!trimmed) continue;
    const fields = trimmed.split("\x1f");
    if (fields.length < 5) continue;
    const sha = (fields[0] ?? "").trim();
    if (!sha) continue;
    commits.push({
      sha,
      shortSha: (fields[1] ?? "").trim(),
      date: (fields[2] ?? "").trim(),
      author: (fields[3] ?? "").trim(),
      subject: (fields[4] ?? "").trim(),
      body: (fields[5] ?? "").trim(),
    });
  }
  return commits;
}

export function runGitWhy(options: {
  cwd: string;
  file: string;
  lineRange?: string;
  limit?: number;
}): GitWhyResult {
  const absCwd = path.resolve(options.cwd);
  const absFile = path.resolve(absCwd, options.file);
  const limit = options.limit ?? 10;

  const inside = runSubprocess("git", ["rev-parse", "--is-inside-work-tree"], { cwd: absCwd });
  if (inside.exitCode !== 0 || inside.stdout.trim() !== "true") {
    return {
      cwd: absCwd,
      file: options.file,
      lineRange: options.lineRange,
      ok: false,
      commits: [],
      error: "Not inside a git repository.",
    };
  }

  if (!fs.existsSync(absFile)) {
    return {
      cwd: absCwd,
      file: options.file,
      lineRange: options.lineRange,
      ok: false,
      commits: [],
      error: `File not found: ${absFile}`,
    };
  }

  const topRes = runSubprocess("git", ["rev-parse", "--show-toplevel"], { cwd: absCwd });
  const repoTop = resolveRealpath(topRes.exitCode === 0 ? topRes.stdout.trim() : absCwd);
  const realAbsFile = resolveRealpath(absFile);
  const relFile = path.relative(repoTop, realAbsFile).replace(/\\/g, "/");

  const hasHead = runSubprocess("git", ["rev-parse", "--verify", "HEAD"], { cwd: repoTop });
  if (hasHead.exitCode !== 0) {
    return {
      cwd: absCwd,
      file: relFile,
      lineRange: options.lineRange,
      ok: false,
      commits: [],
      error: "Repository has no commits yet.",
    };
  }

  let normalizedRange: string | undefined;
  if (options.lineRange) {
    try {
      normalizedRange = normalizeLineRange(options.lineRange);
    } catch (err) {
      return {
        cwd: absCwd,
        file: relFile,
        lineRange: options.lineRange,
        ok: false,
        commits: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  const format = "%H%x1f%h%x1f%ad%x1f%an%x1f%s%x1f%b%x1e";
  const args = normalizedRange
    ? [
        "log",
        "--no-patch",
        "-n",
        String(limit),
        "--date=short",
        `--format=${format}`,
        `-L`,
        `${normalizedRange}:${relFile}`,
      ]
    : [
        "log",
        "--follow",
        "-n",
        String(limit),
        "--date=short",
        `--format=${format}`,
        "--",
        relFile,
      ];

  const logRes = runSubprocess("git", args, { cwd: repoTop });
  if (logRes.exitCode !== 0) {
    return {
      cwd: absCwd,
      file: relFile,
      lineRange: options.lineRange,
      ok: false,
      commits: [],
      error: logRes.stderr.trim() || "git log failed.",
    };
  }

  return {
    cwd: absCwd,
    file: relFile,
    lineRange: normalizedRange,
    ok: true,
    commits: parseGitWhyRecords(logRes.stdout),
  };
}
