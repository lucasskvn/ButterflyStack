import fs from "node:fs";
import path from "node:path";
import { loadProjectConfig } from "../config.ts";
import { isPathInside } from "../fs-link.ts";

export interface ScopeState {
  active: boolean;
  cwd: string;
  paths: string[];
  updatedAt: string;
}

export interface ScopeResult {
  action: "get" | "set" | "clear";
  stateFile: string;
  active: boolean;
  state: ScopeState | null;
  ok: boolean;
  detail: string;
  error?: string;
}

function resolveScopeFile(cwd: string, explicitStateFile?: string): string {
  if (explicitStateFile) {
    return path.resolve(explicitStateFile);
  }
  return path.join(path.resolve(cwd), ".butterfly", "scope.json");
}

export function getScope(options: { cwd: string; stateFile?: string }): ScopeResult {
  const absCwd = path.resolve(options.cwd);
  const stateFile = resolveScopeFile(absCwd, options.stateFile);
  if (!fs.existsSync(stateFile)) {
    const defaultPathsRaw = loadProjectConfig(absCwd).scope?.defaultPaths ?? [];
    const defaultPaths: string[] = [];
    for (const raw of defaultPathsRaw) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const resolved = path.isAbsolute(trimmed)
        ? path.resolve(trimmed)
        : path.resolve(absCwd, trimmed);
      if (!isPathInside(resolved, absCwd)) continue;
      const rel = path.relative(absCwd, resolved).replace(/\\/g, "/") || ".";
      if (!defaultPaths.includes(rel)) {
        defaultPaths.push(rel);
      }
    }
    if (defaultPaths.length > 0) {
      return {
        action: "get",
        stateFile,
        active: true,
        state: {
          active: true,
          cwd: absCwd,
          paths: defaultPaths,
          updatedAt: "",
        },
        ok: true,
        detail: `Frozen via .butterfly/config.json: ${defaultPaths.join(", ")}`,
      };
    }
    return {
      action: "get",
      stateFile,
      active: false,
      state: null,
      ok: true,
      detail: "No active scope freeze.",
    };
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(stateFile, "utf8")) as Partial<ScopeState>;
    if (!parsed.active || !Array.isArray(parsed.paths) || typeof parsed.cwd !== "string") {
      return {
        action: "get",
        stateFile,
        active: false,
        state: null,
        ok: true,
        detail: "Scope state is inactive or empty.",
      };
    }
    const state: ScopeState = {
      active: true,
      cwd: parsed.cwd,
      paths: parsed.paths.filter((p): p is string => typeof p === "string"),
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
    };
    return {
      action: "get",
      stateFile,
      active: state.paths.length > 0,
      state,
      ok: true,
      detail: `Frozen to ${state.paths.length} path(s): ${state.paths.join(", ")}`,
    };
  } catch (err) {
    return {
      action: "get",
      stateFile,
      active: false,
      state: null,
      ok: false,
      detail: "Failed to read scope file.",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function setScope(options: {
  cwd: string;
  paths: readonly string[];
  stateFile?: string;
}): ScopeResult {
  const absCwd = path.resolve(options.cwd);
  const stateFile = resolveScopeFile(absCwd, options.stateFile);

  const normalizedPaths: string[] = [];
  for (const raw of options.paths) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const resolved = path.isAbsolute(trimmed)
      ? path.resolve(trimmed)
      : path.resolve(absCwd, trimmed);
    if (!isPathInside(resolved, absCwd)) {
      return {
        action: "set",
        stateFile,
        active: false,
        state: null,
        ok: false,
        detail: "Path outside workspace",
        error: `Scope path '${raw}' resolves outside workspace '${absCwd}'.`,
      };
    }
    const rel = path.relative(absCwd, resolved).replace(/\\/g, "/") || ".";
    if (!normalizedPaths.includes(rel)) {
      normalizedPaths.push(rel);
    }
  }

  if (normalizedPaths.length === 0) {
    return {
      action: "set",
      stateFile,
      active: false,
      state: null,
      ok: false,
      detail: "No paths provided",
      error: "Provide at least one path to freeze scope.",
    };
  }

  const state: ScopeState = {
    active: true,
    cwd: absCwd,
    paths: normalizedPaths,
    updatedAt: new Date().toISOString(),
  };

  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");

  return {
    action: "set",
    stateFile,
    active: true,
    state,
    ok: true,
    detail: `Frozen scope to: ${normalizedPaths.join(", ")}`,
  };
}

export function clearScope(options: { cwd: string; stateFile?: string }): ScopeResult {
  const absCwd = path.resolve(options.cwd);
  const stateFile = resolveScopeFile(absCwd, options.stateFile);
  if (fs.existsSync(stateFile)) {
    fs.unlinkSync(stateFile);
    return {
      action: "clear",
      stateFile,
      active: false,
      state: null,
      ok: true,
      detail: "Cleared active scope freeze.",
    };
  }
  return {
    action: "clear",
    stateFile,
    active: false,
    state: null,
    ok: true,
    detail: "No active scope freeze to clear.",
  };
}

export function isPathAllowedByScope(targetPath: string, scope: ScopeState): boolean {
  const absTarget = path.isAbsolute(targetPath)
    ? path.resolve(targetPath)
    : path.resolve(scope.cwd, targetPath);
  return scope.paths.some((allowed) => {
    const absAllowed = path.resolve(scope.cwd, allowed);
    return isPathInside(absTarget, absAllowed);
  });
}
