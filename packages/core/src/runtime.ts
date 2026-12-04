import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export type ScriptRuntime = "bun" | "node";

export type RuntimePreference = "auto" | ScriptRuntime;

export const SUPPORTED_SCRIPT_RUNTIMES: readonly ScriptRuntime[] = ["bun", "node"];

export interface PathLookupOptions {
  pathEnv?: string;
  platform?: NodeJS.Platform;
  pathext?: string;
}

export interface RuntimeResolutionOptions {
  currentRuntime?: ScriptRuntime;
  isAvailable?: (runtime: ScriptRuntime) => boolean;
}

export function detectCurrentRuntime(): ScriptRuntime {
  const versions = process.versions as Record<string, string | undefined>;
  return typeof versions["bun"] === "string" ? "bun" : "node";
}

function isFileExecutable(candidate: string, platform: NodeJS.Platform): boolean {
  try {
    const stat = fs.statSync(candidate);
    if (!stat.isFile()) return false;
    if (platform === "win32") return true;
    fs.accessSync(candidate, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function splitPathEnv(pathEnv: string, platform: NodeJS.Platform = process.platform): string[] {
  const delimiter = platform === "win32" ? ";" : ":";
  return pathEnv
    .split(delimiter)
    .map((dir) => dir.trim().replace(/^"(.*)"$/, "$1"))
    .filter((dir) => dir.length > 0);
}

export function resolveExecutableOnPath(
  command: string,
  options?: PathLookupOptions
): string | null {
  const trimmed = command.trim();
  if (trimmed.length === 0) return null;

  const platform = options?.platform ?? process.platform;
  if (path.isAbsolute(trimmed) || trimmed.includes("/") || trimmed.includes("\\")) {
    return isFileExecutable(trimmed, platform) ? trimmed : null;
  }

  const dirs = splitPathEnv(options?.pathEnv ?? process.env["PATH"] ?? "", platform);

  if (platform === "win32") {
    const rawExt = options?.pathext ?? process.env["PATHEXT"] ?? ".COM;.EXE;.BAT;.CMD";
    const exts = rawExt
      .split(";")
      .map((ext) => ext.trim().toLowerCase())
      .filter((ext) => ext.length > 0);
    const hasKnownExt = exts.some((ext) => trimmed.toLowerCase().endsWith(ext));
    const candidates = hasKnownExt ? [""] : exts;

    for (const dir of dirs) {
      for (const ext of candidates) {
        const candidate = path.join(dir, `${trimmed}${ext}`);
        if (isFileExecutable(candidate, platform)) {
          return candidate;
        }
      }
    }
    return null;
  }

  for (const dir of dirs) {
    const candidate = path.join(dir, trimmed);
    if (isFileExecutable(candidate, platform)) {
      return candidate;
    }
  }
  return null;
}

export function isExecutableOnPath(command: string, options?: PathLookupOptions): boolean {
  return resolveExecutableOnPath(command, options) !== null;
}

function verifyGenuineRuntimeBinary(executablePath: string, expected: ScriptRuntime): boolean {
  const probe = spawnSync(
    executablePath,
    ["-e", "process.stdout.write(process.versions.bun ? 'bun' : 'node')"],
    { encoding: "utf8", timeout: 5000 }
  );
  return probe.status === 0 && probe.stdout.trim() === expected;
}

export function isRuntimeExecutable(
  runtime: ScriptRuntime,
  options?: PathLookupOptions
): boolean {
  const resolved = resolveExecutableOnPath(runtime, options);
  if (!resolved) return false;
  if (options !== undefined) return true;
  return verifyGenuineRuntimeBinary(resolved, runtime);
}

export function resolveScriptRuntime(
  preference: RuntimePreference = "auto",
  options?: RuntimeResolutionOptions
): ScriptRuntime {
  if (preference === "bun" || preference === "node") {
    return preference;
  }

  const current = options?.currentRuntime ?? detectCurrentRuntime();
  const check = options?.isAvailable ?? ((rt: ScriptRuntime) => isRuntimeExecutable(rt));

  if (check(current)) {
    return current;
  }

  const fallback: ScriptRuntime = current === "bun" ? "node" : "bun";
  if (check(fallback)) {
    return fallback;
  }

  return current;
}

export function parseScriptRuntime(command: string): ScriptRuntime | null {
  const trimmed = command.trim();
  if (trimmed.length === 0) return null;

  let token = "";
  if (trimmed.startsWith('"')) {
    const endQuote = trimmed.indexOf('"', 1);
    token = endQuote === -1 ? trimmed.slice(1) : trimmed.slice(1, endQuote);
  } else if (trimmed.startsWith("'")) {
    const endQuote = trimmed.indexOf("'", 1);
    token = endQuote === -1 ? trimmed.slice(1) : trimmed.slice(1, endQuote);
  } else {
    token = trimmed.split(/\s+/)[0] ?? "";
  }

  const base = token.replace(/\\/g, "/").split("/").pop()?.toLowerCase() ?? "";
  const normalized = base.replace(/\.(exe|cmd|bat|com)$/, "");
  if (normalized === "bun" || normalized === "node") {
    return normalized;
  }
  return null;
}
