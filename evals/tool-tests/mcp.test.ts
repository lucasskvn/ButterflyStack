import {
  AVAILABLE_SCRIPT_RUNTIMES,
  afterEach,
  describe,
  expect,
  resolveRuntimeExecutableForTest,
  test,
} from "../test-kit.ts";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MCP_TOOLS, handleJsonRpcMessage } from "../../packages/mcp/src/server.ts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MCP_INDEX = path.join(REPO_ROOT, "packages", "mcp", "src", "index.ts");
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
});

describe("bstack-mcp JSON-RPC server", () => {
  test("handles initialize, notification, ping, tools/list, and errors", () => {
    const init = handleJsonRpcMessage({ jsonrpc: "2.0", id: 1, method: "initialize" });
    expect(init?.id).toBe(1);
    expect((init?.result as { serverInfo: { name: string } }).serverInfo.name).toBe(
      "butterfly-stack"
    );

    const notif = handleJsonRpcMessage({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(notif).toBeNull();

    const ping = handleJsonRpcMessage({ jsonrpc: "2.0", id: 2, method: "ping" });
    expect(ping?.result).toEqual({});

    const list = handleJsonRpcMessage({ jsonrpc: "2.0", id: 3, method: "tools/list" });
    const tools = (list?.result as { tools: unknown[] }).tools;
    expect(tools.length).toBe(MCP_TOOLS.length);
    expect(tools.length).toBe(8);

    const badMethod = handleJsonRpcMessage({ jsonrpc: "2.0", id: 4, method: "unknown/method" });
    expect(badMethod?.error?.code).toBe(-32601);

    const badTool = handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "nonexistent_tool", arguments: {} },
    });
    expect(badTool?.error?.code).toBe(-32602);
  });

  test("executes butterfly_repo_map, butterfly_scope, and butterfly_hypothesis_log tools", () => {
    const tmp = makeTempDir("bstack-mcp-state-");
    const scopeState = path.join(tmp, "scope.json");
    const hypState = path.join(tmp, "hypotheses.json");

    const mapResp = handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: { name: "butterfly_repo_map", arguments: { cwd: REPO_ROOT } },
    });
    const mapText = (mapResp?.result as { content: Array<{ text: string }> }).content[0]?.text ?? "";
    expect(JSON.parse(mapText).stacks).toContain("typescript");

    const scopeSet = handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: {
        name: "butterfly_scope",
        arguments: { action: "set", cwd: tmp, paths: ["src"], stateFile: scopeState },
      },
    });
    expect((scopeSet?.result as { isError: boolean }).isError).toBe(false);

    const scopeGet = handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 12,
      method: "tools/call",
      params: {
        name: "butterfly_scope",
        arguments: { action: "get", cwd: tmp, stateFile: scopeState },
      },
    });
    const scopeParsed = JSON.parse(
      (scopeGet?.result as { content: Array<{ text: string }> }).content[0]?.text ?? "{}"
    ) as { active: boolean };
    expect(scopeParsed.active).toBe(true);

    handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 13,
      method: "tools/call",
      params: {
        name: "butterfly_scope",
        arguments: { action: "clear", cwd: tmp, stateFile: scopeState },
      },
    });

    const hypAdd = handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 14,
      method: "tools/call",
      params: {
        name: "butterfly_hypothesis_log",
        arguments: {
          action: "add",
          cwd: tmp,
          claim: "Parser drops trailing slash",
          prediction: "Test fails on /foo/",
          stateFile: hypState,
        },
      },
    });
    expect((hypAdd?.result as { isError: boolean }).isError).toBe(false);

    const hypUpdate = handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 15,
      method: "tools/call",
      params: {
        name: "butterfly_hypothesis_log",
        arguments: {
          action: "update",
          cwd: tmp,
          id: "H1",
          status: "confirmed",
          observed: "Repro failed as predicted",
          stateFile: hypState,
        },
      },
    });
    const hypText =
      (hypUpdate?.result as { content: Array<{ text: string }> }).content[0]?.text ?? "{}";
    expect(JSON.parse(hypText).entry.status).toBe("confirmed");
  });

  for (const runtime of AVAILABLE_SCRIPT_RUNTIMES) {
    test(`stdio subprocess works end-to-end under ${runtime}`, () => {
      const stdinPayload = [
        JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
        JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
        JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
        JSON.stringify({
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "butterfly_repo_map", arguments: { cwd: REPO_ROOT } },
        }),
      ].join("\n") + "\n";

      const proc = spawnSync(resolveRuntimeExecutableForTest(runtime), [MCP_INDEX], {
        cwd: REPO_ROOT,
        input: stdinPayload,
        encoding: "utf8",
      });

      expect(proc.status).toBe(0);
      const lines = proc.stdout
        .trim()
        .split(/\r?\n/)
        .map((l) => JSON.parse(l) as { id: number; result: Record<string, unknown> });
      expect(lines.length).toBe(3);
      expect(lines[0]?.id).toBe(1);
      expect(lines[1]?.id).toBe(2);
      expect((lines[1]?.result["tools"] as unknown[]).length).toBe(8);
      expect(lines[2]?.id).toBe(3);
    }, 30_000);
  }
});
