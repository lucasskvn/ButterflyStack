import fs from "node:fs";
import path from "node:path";
import type { DoctorCheck, InstallAction } from "../../core/src/index.ts";

export const MCP_SERVER_NAME = "butterfly-stack";

function buildMcpServerEntry(repoRoot: string): { command: string; args: string[] } {
  const mcpEntry = path.join(repoRoot, "packages", "mcp", "src", "index.ts").replace(/\\/g, "/");
  return {
    command: "bun",
    args: [mcpEntry],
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
  label: string = "MCP config"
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

  const existingServers = asPlainObject(rootObj["mcpServers"]) ?? {};
  const nextServers: Record<string, unknown> = {
    ...existingServers,
    [MCP_SERVER_NAME]: buildMcpServerEntry(repoRoot),
  };
  rootObj["mcpServers"] = nextServers;

  const desired = `${JSON.stringify(rootObj, null, 2)}\n`;
  const current = existed ? fs.readFileSync(absDest, "utf8").replace(/\r\n/g, "\n") : null;
  if (current === desired) {
    return {
      kind: "mcp",
      target: absDest,
      status: "unchanged",
      detail: `${label} already up to date`,
    };
  }

  if (dryRun) {
    return {
      kind: "mcp",
      target: absDest,
      status: "planned",
      detail: existed ? `Would update ${label}` : `Would create ${label}`,
    };
  }

  fs.mkdirSync(path.dirname(absDest), { recursive: true });
  fs.writeFileSync(absDest, desired, "utf8");
  return {
    kind: "mcp",
    target: absDest,
    status: existed ? "updated" : "created",
    detail: existed ? `Updated ${label}` : `Created ${label}`,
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
  label: string = "MCP config"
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
    const expected = buildMcpServerEntry(repoRoot);
    if (
      !entry ||
      entry["command"] !== expected.command ||
      !Array.isArray(entry["args"]) ||
      entry["args"][0] !== expected.args[0]
    ) {
      return {
        name: `mcp:${path.basename(absDest)}`,
        target: absDest,
        status: "fail",
        detail: `Missing or mismatched '${MCP_SERVER_NAME}' server entry`,
      };
    }
    return {
      name: `mcp:${path.basename(absDest)}`,
      target: absDest,
      status: "ok",
      detail: `Configured '${MCP_SERVER_NAME}' MCP server`,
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
