import path from "node:path";
import { loadProjectConfig } from "../config.ts";
import { buildRepoMap } from "./repo-map.ts";
import { runTraceFail } from "./trace-fail.ts";

export interface VerifyGateResult {
  gate: string;
  command: string[];
  source: string;
  ok: boolean;
  exitCode: number;
  durationMs: number;
  summaryLines: string[];
}

export interface VerifyResult {
  cwd: string;
  ok: boolean;
  durationMs: number;
  gates: VerifyGateResult[];
  message?: string;
}

export function runVerify(options: {
  cwd: string;
  only?: readonly string[];
  maxLines?: number;
}): VerifyResult {
  const absCwd = path.resolve(options.cwd);
  const start = Date.now();
  const verifyConfig = loadProjectConfig(absCwd).verify;
  const repoMap = buildRepoMap(absCwd);

  const onlySet =
    options.only && options.only.length > 0
      ? new Set(options.only.map((g) => g.trim().toLowerCase()))
      : null;

  const selected = repoMap.gates.filter((g) => (onlySet ? onlySet.has(g.gate) : true));

  if (selected.length === 0) {
    return {
      cwd: absCwd,
      ok: false,
      durationMs: Date.now() - start,
      gates: [],
      message: onlySet
        ? `No matching verification gates found for: ${[...onlySet].join(", ")}`
        : "No standard verification scripts (validate, typecheck, lint, test, build) detected.",
    };
  }

  const gates: VerifyGateResult[] = [];
  for (const candidate of selected) {
    const trace = runTraceFail({
      cwd: absCwd,
      command: candidate.command,
      maxLines: options.maxLines ?? verifyConfig?.maxLines ?? 50,
      timeoutMs: verifyConfig?.timeoutMs,
    });
    gates.push({
      gate: candidate.gate,
      command: candidate.command,
      source: candidate.source,
      ok: trace.ok,
      exitCode: trace.exitCode,
      durationMs: trace.durationMs,
      summaryLines: trace.summaryLines,
    });
  }

  return {
    cwd: absCwd,
    ok: gates.every((g) => g.ok),
    durationMs: Date.now() - start,
    gates,
  };
}
