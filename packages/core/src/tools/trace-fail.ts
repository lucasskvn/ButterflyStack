import path from "node:path";
import { loadProjectConfig } from "../config.ts";
import { runSubprocess, stripAnsi } from "./exec.ts";

export interface TraceFailResult {
  ok: boolean;
  exitCode: number;
  command: string[];
  durationMs: number;
  rawLines: number;
  compressedLines: number;
  summaryLines: string[];
}

const PASS_NOISE_RE = /^\s*(\(pass\)|PASS\b|ok\s+|✓|✔)/;
const INTERNAL_FRAME_RE = /^\s*at\s+.*(node_modules[\\/]|node:internal\/|internal\/modules\/)/;

export function compressCommandOutput(
  combinedOutput: string,
  exitCode: number,
  maxLines: number = 80
): { rawLinesCount: number; summaryLines: string[] } {
  const cleaned = stripAnsi(combinedOutput).replace(/\r\n/g, "\n");
  const allLines = cleaned
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l, idx, arr) => !(idx === arr.length - 1 && l === ""));

  if (exitCode === 0) {
    const tail = allLines.filter((l) => l.trim().length > 0).slice(-Math.min(8, maxLines));
    return {
      rawLinesCount: allLines.length,
      summaryLines: tail,
    };
  }

  const kept: string[] = [];
  for (const line of allLines) {
    if (PASS_NOISE_RE.test(line)) continue;
    if (INTERNAL_FRAME_RE.test(line)) continue;
    if (line.trim().length === 0 && kept[kept.length - 1] === "") continue;
    kept.push(line);
  }

  if (kept.length <= maxLines) {
    return {
      rawLinesCount: allLines.length,
      summaryLines: kept,
    };
  }

  const headCount = Math.floor(maxLines * 0.65);
  const tailCount = maxLines - headCount - 1;
  const truncatedCount = kept.length - headCount - tailCount;
  return {
    rawLinesCount: allLines.length,
    summaryLines: [
      ...kept.slice(0, headCount),
      `... (${truncatedCount} lines omitted) ...`,
      ...kept.slice(kept.length - tailCount),
    ],
  };
}

export function runTraceFail(options: {
  cwd: string;
  command: readonly string[];
  maxLines?: number;
  timeoutMs?: number;
}): TraceFailResult {
  const absCwd = path.resolve(options.cwd);
  const cmd = options.command[0];
  if (!cmd) {
    return {
      ok: false,
      exitCode: 1,
      command: [],
      durationMs: 0,
      rawLines: 0,
      compressedLines: 1,
      summaryLines: ["No command provided to trace-fail."],
    };
  }

  const args = options.command.slice(1);
  const verifyConfig = loadProjectConfig(absCwd).verify;
  const effectiveMaxLines = options.maxLines ?? verifyConfig?.maxLines ?? 80;
  const effectiveTimeoutMs = options.timeoutMs ?? verifyConfig?.timeoutMs;
  const res = runSubprocess(cmd, args, { cwd: absCwd, timeoutMs: effectiveTimeoutMs });

  if (res.spawnError) {
    return {
      ok: false,
      exitCode: res.exitCode || 1,
      command: [...options.command],
      durationMs: res.durationMs,
      rawLines: 1,
      compressedLines: 1,
      summaryLines: [`Failed to start '${cmd}': ${res.spawnError}`],
    };
  }

  const combined = [res.stdout, res.stderr].filter((s) => s.length > 0).join("\n");
  const { rawLinesCount, summaryLines } = compressCommandOutput(
    combined,
    res.exitCode,
    effectiveMaxLines
  );

  return {
    ok: res.exitCode === 0,
    exitCode: res.exitCode,
    command: [...options.command],
    durationMs: res.durationMs,
    rawLines: rawLinesCount,
    compressedLines: summaryLines.length,
    summaryLines,
  };
}
