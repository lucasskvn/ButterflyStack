import fs from "node:fs";
import path from "node:path";
import { parseScriptRuntime, resolveScriptRuntime } from "../../core/src/index.ts";
import type {
  DoctorCheck,
  InstallAction,
  RuntimePreference,
  ScriptRuntime,
} from "../../core/src/index.ts";
import { normalizeComparablePath, validateConfiguredRuntime } from "./helpers.ts";

export const MCP_SERVER_NAME = "butterfly-stack";

function buildMcpEntryPath(repoRoot: string): string {
  return path.join(repoRoot, "packages", "mcp", "src", "index.ts").replace(/\\/g, "/");
}

function buildMcpServerEntry(
  repoRoot: string,
  runtime: ScriptRuntime
): { command: string; args: string[] } {
  return {
    command: runtime,
    args: [buildMcpEntryPath(repoRoot)],
  };
}

function asPlainObject(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }
  return raw as Record<string, unknown>;
}

export function installMcpServerConfig(
  destFile: string,
  repoRoot: string,
  dryRun: boolean,
  label: string = "MCP config",
  runtimePreference: RuntimePreference = "auto"
): InstallAction {
  const absDest = path.resolve(destFile);
  const existed = fs.existsSync(absDest);
  let rootObj: Record<string, unknown> = {};

  if (existed) {
    try {
      const parsed = asPlainObject(JSON.parse(fs.readFileSync(absDest, "utf8")));
      if (!parsed) {
        return {
          kind: "mcp",
          target: absDest,
          status: "conflict",
          detail: `Existing ${label} is not a JSON object`,
        };
      }
      rootObj = { ...parsed };
    } catch {
      return {
        kind: "mcp",
        target: absDest,
        status: "conflict",
        detail: `Existing ${label} contains invalid JSON`,
      };
    }
  }

  const runtime = resolveScriptRuntime(runtimePreference);
  const existingServers = asPlainObject(rootObj["mcpServers"]) ?? {};
  const nextServers: Record<string, unknown> = {
    ...existingServers,
    [MCP_SERVER_NAME]: buildMcpServerEntry(repoRoot, runtime),
  };
  rootObj["mcpServers"] = nextServers;

  const desired = `${JSON.stringify(rootObj, null, 2)}\n`;
  const current = existed ? fs.readFileSync(absDest, "utf8").replace(/\r\n/g, "\n") : null;
  if (current === desired) {
    return {
      kind: "mcp",
      target: absDest,
      status: "unchanged",
      detail: `${label} already up to date (${runtime})`,
    };
  }

  if (dryRun) {
    return {
      kind: "mcp",
      target: absDest,
      status: "planned",
      detail: existed ? `Would update ${label} (${runtime})` : `Would create ${label} (${runtime})`,
    };
  }

  fs.mkdirSync(path.dirname(absDest), { recursive: true });
  fs.writeFileSync(absDest, desired, "utf8");
  return {
    kind: "mcp",
    target: absDest,
    status: existed ? "updated" : "created",
    detail: existed ? `Updated ${label} (${runtime})` : `Created ${label} (${runtime})`,
  };
}

export function uninstallMcpServerConfig(
  destFile: string,
  dryRun: boolean,
  label: string = "MCP config"
): InstallAction {
  const absDest = path.resolve(destFile);
  if (!fs.existsSync(absDest)) {
    return {
      kind: "mcp",
      target: absDest,
      status: "skipped",
      detail: `${label} not present`,
    };
  }

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = asPlainObject(JSON.parse(fs.readFileSync(absDest, "utf8")));
  } catch {
    return {
      kind: "mcp",
      target: absDest,
      status: "skipped",
      detail: `Invalid JSON in ${label}; preserved`,
    };
  }
  if (!parsed) {
    return {
      kind: "mcp",
      target: absDest,
      status: "skipped",
      detail: `Unmanaged ${label} preserved`,
    };
  }

  const servers = asPlainObject(parsed["mcpServers"]);
  if (!servers || servers[MCP_SERVER_NAME] === undefined) {
    return {
      kind: "mcp",
      target: absDest,
      status: "skipped",
      detail: `No ButterflyStack MCP entry in ${label}`,
    };
  }

  const nextServers: Record<string, unknown> = { ...servers };
  delete nextServers[MCP_SERVER_NAME];

  const nextRoot: Record<string, unknown> = { ...parsed };
  if (Object.keys(nextServers).length === 0) {
    delete nextRoot["mcpServers"];
  } else {
    nextRoot["mcpServers"] = nextServers;
  }

  const isEmpty = Object.keys(nextRoot).length === 0;
  if (dryRun) {
    return {
      kind: "mcp",
      target: absDest,
      status: "planned",
      detail: isEmpty
        ? `Would remove ${label}`
        : `Would remove ButterflyStack MCP entry from ${label}`,
    };
  }

  if (isEmpty) {
    fs.unlinkSync(absDest);
  } else {
    fs.writeFileSync(absDest, `${JSON.stringify(nextRoot, null, 2)}\n`, "utf8");
  }
  return {
    kind: "mcp",
    target: absDest,
    status: "removed",
    detail: isEmpty
      ? `Removed ${label}`
      : `Removed ButterflyStack MCP entry from ${label}`,
  };
}

export function inspectMcpServerConfig(
  destFile: string,
  repoRoot: string,
  label: string = "MCP config",
  runtimePreference: RuntimePreference = "auto"
): DoctorCheck {
  const absDest = path.resolve(destFile);
  if (!fs.existsSync(absDest)) {
    return {
      name: `mcp:${path.basename(absDest)}`,
      target: absDest,
      status: "fail",
      detail: `Missing ${label}`,
    };
  }

  try {
    const parsed = asPlainObject(JSON.parse(fs.readFileSync(absDest, "utf8")));
    const servers = parsed ? asPlainObject(parsed["mcpServers"]) : null;
    const entry = servers ? asPlainObject(servers[MCP_SERVER_NAME]) : null;
    const expectedEntryPath = normalizeComparablePath(buildMcpEntryPath(repoRoot));
    const configuredArg =
      entry && Array.isArray(entry["args"]) && typeof entry["args"][0] === "string"
        ? normalizeComparablePath(entry["args"][0])
        : null;
    const configuredRuntime =
      entry && typeof entry["command"] === "string"
        ? parseScriptRuntime(entry["command"])
        : null;

    if (!entry || !configuredRuntime || configuredArg !== expectedEntryPath) {
      return {
        name: `mcp:${path.basename(absDest)}`,
        target: absDest,
        status: "fail",
        detail: `Missing or mismatched '${MCP_SERVER_NAME}' server entry`,
      };
    }

    const runtimeValidation = validateConfiguredRuntime(
      configuredRuntime,
      runtimePreference,
      "MCP"
    );
    if (!runtimeValidation.ok) {
      return {
        name: `mcp:${path.basename(absDest)}`,
        target: absDest,
        status: runtimeValidation.status,
        detail: runtimeValidation.detail ?? "Invalid MCP runtime configuration",
      };
    }

    return {
      name: `mcp:${path.basename(absDest)}`,
      target: absDest,
      status: "ok",
      detail: `Configured '${MCP_SERVER_NAME}' MCP server (${configuredRuntime})`,
    };
  } catch {
    return {
      name: `mcp:${path.basename(absDest)}`,
      target: absDest,
      status: "fail",
      detail: `Invalid JSON in ${label}`,
    };
  }
}
