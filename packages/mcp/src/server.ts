import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  analyzeImpact,
  buildDiffBrief,
  buildRepoMap,
  clearScope,
  findRepoRoot,
  getScope,
  loadManifest,
  manageHypothesisLog,
  runGitWhy,
  runSlopScan,
  runVerify,
  setScope,
} from "../../core/src/index.ts";
import type { HypothesisStatus } from "../../core/src/index.ts";

function resolveServerVersion(): string {
  try {
    const repoRoot = findRepoRoot(path.dirname(fileURLToPath(import.meta.url)));
    return loadManifest(repoRoot).version;
  } catch {
    return "0.6.0";
  }
}

const SERVER_VERSION = resolveServerVersion();

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
  };
}

export const MCP_PROTOCOL_VERSION = "2024-11-05";

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: "butterfly_repo_map",
    description:
      "Inspect a repository in one call: git branch/dirty state, detected stacks, package manager, scripts, entry points, and quality gates.",
    inputSchema: {
      type: "object",
      properties: {
        cwd: { type: "string", description: "Workspace directory path" },
      },
    },
  },
  {
    name: "butterfly_diff_brief",
    description:
      "Summarize git diff churn across source, tests, docs, and config buckets with actionable risk signals.",
    inputSchema: {
      type: "object",
      properties: {
        cwd: { type: "string" },
        base: { type: "string" },
        staged: { type: "boolean" },
      },
    },
  },
  {
    name: "butterfly_slop_scan",
    description:
      "Scan added lines in git diffs (and untracked text files) for secrets, merge conflict markers, debug logs, suppressions, inline comments, empty catches, and TODOs.",
    inputSchema: {
      type: "object",
      properties: {
        cwd: { type: "string" },
        base: { type: "string" },
        staged: { type: "boolean" },
        strict: { type: "boolean" },
      },
    },
  },
  {
    name: "butterfly_git_why",
    description:
      "Retrieve git commit rationale and history for a file or line range before modifying legacy code or invariants.",
    inputSchema: {
      type: "object",
      required: ["file"],
      properties: {
        cwd: { type: "string" },
        file: { type: "string" },
        lineRange: { type: "string" },
        limit: { type: "number" },
      },
    },
  },
  {
    name: "butterfly_verify",
    description:
      "Auto-detect and run repository verification gates (validate, typecheck, lint, test, build) with compressed failure output.",
    inputSchema: {
      type: "object",
      properties: {
        cwd: { type: "string" },
        only: { type: "array", items: { type: "string" } },
        maxLines: { type: "number" },
      },
    },
  },
  {
    name: "butterfly_impact",
    description:
      "Analyze static import dependencies from the current git diff to list impacted downstream modules, impacted tests, and untested changed sources.",
    inputSchema: {
      type: "object",
      properties: {
        cwd: { type: "string" },
        base: { type: "string" },
        staged: { type: "boolean" },
      },
    },
  },
  {
    name: "butterfly_scope",
    description:
      "Manage the active freeze-scope path allowlist (.butterfly/scope.json) used by the freeze-scope guardrail hook.",
    inputSchema: {
      type: "object",
      required: ["action"],
      properties: {
        action: { type: "string", enum: ["get", "set", "clear"] },
        cwd: { type: "string" },
        paths: { type: "array", items: { type: "string" } },
        stateFile: { type: "string" },
      },
    },
  },
  {
    name: "butterfly_hypothesis_log",
    description:
      "Record, update, list, or clear structured debugging hypotheses and probe-reversion status.",
    inputSchema: {
      type: "object",
      required: ["action"],
      properties: {
        action: { type: "string", enum: ["list", "add", "update", "clear"] },
        cwd: { type: "string" },
        id: { type: "string" },
        claim: { type: "string" },
        prediction: { type: "string" },
        observed: { type: "string" },
        status: { type: "string", enum: ["open", "confirmed", "disproved"] },
        probeReverted: { type: "boolean" },
        stateFile: { type: "string" },
      },
    },
  },
];

function asRecord(val: unknown): Record<string, unknown> {
  if (typeof val === "object" && val !== null && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

function asOptionalString(val: unknown): string | undefined {
  return typeof val === "string" && val.length > 0 ? val : undefined;
}

function asOptionalBoolean(val: unknown): boolean | undefined {
  return typeof val === "boolean" ? val : undefined;
}

function asOptionalNumber(val: unknown): number | undefined {
  return typeof val === "number" && Number.isFinite(val) ? val : undefined;
}

function asStringArray(val: unknown): string[] | undefined {
  if (!Array.isArray(val)) return undefined;
  return val.filter((item): item is string => typeof item === "string");
}

function executeToolCall(
  name: string,
  args: Record<string, unknown>,
  defaultCwd: string
): { result: unknown; isError: boolean } {
  const cwd = path.resolve(asOptionalString(args["cwd"]) ?? defaultCwd);

  switch (name) {
    case "butterfly_repo_map": {
      const data = buildRepoMap(cwd);
      return { result: data, isError: false };
    }
    case "butterfly_diff_brief": {
      const data = buildDiffBrief({
        cwd,
        base: asOptionalString(args["base"]),
        staged: asOptionalBoolean(args["staged"]),
      });
      return { result: data, isError: Boolean(data.error) };
    }
    case "butterfly_slop_scan": {
      const data = runSlopScan({
        cwd,
        base: asOptionalString(args["base"]),
        staged: asOptionalBoolean(args["staged"]),
        strict: asOptionalBoolean(args["strict"]),
      });
      return { result: data, isError: Boolean(data.error) };
    }
    case "butterfly_git_why": {
      const file = asOptionalString(args["file"]);
      if (!file) {
        return { result: { ok: false, error: "Missing required argument 'file'." }, isError: true };
      }
      const data = runGitWhy({
        cwd,
        file,
        lineRange: asOptionalString(args["lineRange"]),
        limit: asOptionalNumber(args["limit"]),
      });
      return { result: data, isError: !data.ok };
    }
    case "butterfly_verify": {
      const data = runVerify({
        cwd,
        only: asStringArray(args["only"]),
        maxLines: asOptionalNumber(args["maxLines"]),
      });
      return { result: data, isError: !data.ok };
    }
    case "butterfly_impact": {
      const data = analyzeImpact({
        cwd,
        base: asOptionalString(args["base"]),
        staged: asOptionalBoolean(args["staged"]),
      });
      return { result: data, isError: Boolean(data.error) };
    }
    case "butterfly_scope": {
      const action = asOptionalString(args["action"]);
      const stateFile = asOptionalString(args["stateFile"]);
      if (action === "get") {
        const data = getScope({ cwd, stateFile });
        return { result: data, isError: !data.ok };
      }
      if (action === "set") {
        const paths = asStringArray(args["paths"]) ?? [];
        const data = setScope({ cwd, paths, stateFile });
        return { result: data, isError: !data.ok };
      }
      if (action === "clear") {
        const data = clearScope({ cwd, stateFile });
        return { result: data, isError: !data.ok };
      }
      return {
        result: { ok: false, error: "Invalid 'action'. Expected 'get', 'set', or 'clear'." },
        isError: true,
      };
    }
    case "butterfly_hypothesis_log": {
      const action = asOptionalString(args["action"]);
      if (
        action !== "list" &&
        action !== "add" &&
        action !== "update" &&
        action !== "clear"
      ) {
        return {
          result: { ok: false, error: "Invalid 'action'. Expected 'list', 'add', 'update', or 'clear'." },
          isError: true,
        };
      }
      const statusRaw = asOptionalString(args["status"]);
      const status =
        statusRaw === "open" || statusRaw === "confirmed" || statusRaw === "disproved"
          ? (statusRaw as HypothesisStatus)
          : undefined;

      const data = manageHypothesisLog({
        cwd,
        action,
        id: asOptionalString(args["id"]),
        claim: asOptionalString(args["claim"]),
        prediction: asOptionalString(args["prediction"]),
        observed: asOptionalString(args["observed"]),
        status,
        probeReverted: asOptionalBoolean(args["probeReverted"]),
        stateFile: asOptionalString(args["stateFile"]),
      });
      return { result: data, isError: !data.ok };
    }
    default:
      return { result: { error: `Unknown tool '${name}'.` }, isError: true };
  }
}

export function handleJsonRpcMessage(
  raw: unknown,
  options?: { defaultCwd?: string }
): JsonRpcResponse | null {
  const req = asRecord(raw) as JsonRpcRequest;
  const method = typeof req.method === "string" ? req.method : "";
  const hasId = req.id !== undefined;
  const id = req.id ?? null;

  if (!method) {
    if (!hasId) return null;
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32600, message: "Invalid Request: missing 'method'." },
    };
  }

  if (method.startsWith("notifications/") || !hasId) {
    return null;
  }

  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: {
          name: "butterfly-stack",
          version: SERVER_VERSION,
        },
      },
    };
  }

  if (method === "ping") {
    return {
      jsonrpc: "2.0",
      id,
      result: {},
    };
  }

  if (method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: MCP_TOOLS,
      },
    };
  }

  if (method === "tools/call") {
    const params = asRecord(req.params);
    const name = typeof params["name"] === "string" ? params["name"] : "";
    if (!name) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: "Invalid params: missing tool 'name'." },
      };
    }

    const known = MCP_TOOLS.some((t) => t.name === name);
    if (!known) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: `Unknown tool '${name}'.` },
      };
    }

    const args = asRecord(params["arguments"]);
    const defaultCwd = options?.defaultCwd ?? process.cwd();
    const { result, isError } = executeToolCall(name, args, defaultCwd);

    return {
      jsonrpc: "2.0",
      id,
      result: {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2),
          },
        ],
        isError,
      },
    };
  }

  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: '${method}'.` },
  };
}
