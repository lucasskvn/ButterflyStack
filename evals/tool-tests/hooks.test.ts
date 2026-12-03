import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { evaluateHook, setScope } from "../../packages/core/src/index.ts";

const tempFiles: string[] = [];

function makeTempStateFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bstack-hook-"));
  const file = path.join(dir, "loop-state.json");
  tempFiles.push(dir);
  return file;
}

afterEach(() => {
  while (tempFiles.length > 0) {
    const dir = tempFiles.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
});

describe("guardrail hook engine", () => {
  test("careful-shell evaluates safe, ask, and deny commands across antigravity and claude schemas", () => {
    const safeAgy = evaluateHook({
      hookName: "careful-shell",
      adapter: "antigravity",
      rawPayload: { toolCall: { name: "run_command", args: { CommandLine: "git status" } } },
    });
    expect(safeAgy.decision.decision).toBe("allow");
    expect(safeAgy.output["decision"]).toBe("allow");

    const forcePushClaude = evaluateHook({
      hookName: "careful-shell",
      adapter: "claude",
      rawPayload: {
        tool_name: "Bash",
        tool_input: { command: "git push --force origin main" },
      },
    });
    expect(forcePushClaude.decision.decision).toBe("ask");
    const claudeOut = forcePushClaude.output["hookSpecificOutput"] as Record<string, unknown>;
    expect(claudeOut["permissionDecision"]).toBe("ask");

    const rmTmpAgy = evaluateHook({
      hookName: "careful-shell",
      adapter: "antigravity",
      rawPayload: { toolCall: { name: "run_command", args: { CommandLine: "rm -rf ./dist" } } },
    });
    expect(rmTmpAgy.decision.decision).toBe("ask");

    const dropSql = evaluateHook({
      hookName: "careful-shell",
      adapter: "generic",
      rawPayload: { args: { command: "psql -c 'DROP TABLE users;'" } },
    });
    expect(dropSql.decision.decision).toBe("ask");

    const rmRoot = evaluateHook({
      hookName: "careful-shell",
      adapter: "antigravity",
      rawPayload: { toolCall: { name: "run_command", args: { CommandLine: "rm -rf /" } } },
    });
    expect(rmRoot.decision.decision).toBe("deny");
    expect(rmRoot.output["decision"]).toBe("deny");
  });

  test("secret-shield blocks secrets without echoing the secret literal", () => {
    const fakeGhp = "ghp_" + "a".repeat(36);
    const blocked = evaluateHook({
      hookName: "secret-shield",
      adapter: "antigravity",
      rawPayload: {
        toolCall: {
          name: "write_file",
          args: { TargetFile: "config.ts", Content: `export const token = "${fakeGhp}";` },
        },
      },
    });
    expect(blocked.decision.decision).toBe("deny");
    expect(blocked.decision.rule).toBe("GITHUB_TOKEN");
    expect(blocked.decision.reason).not.toContain(fakeGhp);

    const fakePem = "-----BEGIN " + "RSA PRIVATE KEY-----";
    const blockedPem = evaluateHook({
      hookName: "secret-shield",
      adapter: "claude",
      rawPayload: {
        tool_name: "Write",
        tool_input: { file_path: "key.pem", content: fakePem },
      },
    });
    expect(blockedPem.decision.decision).toBe("deny");
    expect(blockedPem.decision.rule).toBe("PRIVATE_KEY_HEADER");

    const clean = evaluateHook({
      hookName: "secret-shield",
      adapter: "antigravity",
      rawPayload: {
        toolCall: {
          name: "write_file",
          args: { TargetFile: "app.ts", Content: "export const greeting = 'hello';" },
        },
      },
    });
    expect(clean.decision.decision).toBe("allow");
  });

  test("loop-breaker nudges Attack-the-Premise on 2nd failure, triggers circuit-breaker on 3rd, and resets on success", () => {
    const stateFile = makeTempStateFile();
    const failPayload = {
      conversationId: "sess-1",
      hookEventName: "PostToolUse",
      toolCall: { name: "run_command", args: { CommandLine: "bun test" } },
      error: "exit status 1",
    };

    const first = evaluateHook({
      hookName: "loop-breaker",
      adapter: "antigravity",
      rawPayload: failPayload,
      stateFile,
    });
    expect(first.decision.decision).toBe("allow");
    expect(first.output).toEqual({});

    const second = evaluateHook({
      hookName: "loop-breaker",
      adapter: "antigravity",
      rawPayload: failPayload,
      stateFile,
    });
    expect(second.decision.decision).toBe("warn");
    expect(second.decision.rule).toBe("ATTACK_THE_PREMISE");
    expect(second.output).toEqual({});

    const preInv2 = evaluateHook({
      hookName: "loop-breaker",
      adapter: "antigravity",
      rawPayload: {
        conversationId: "sess-1",
        hookEventName: "PreInvocation",
        invocationNum: 2,
      },
      stateFile,
    });
    expect(preInv2.decision.decision).toBe("warn");
    expect(preInv2.decision.rule).toBe("ATTACK_THE_PREMISE");
    const injected2 = preInv2.output["injectSteps"] as Array<{
      systemMessage: { systemMessage: string };
    }>;
    expect(injected2[0]?.systemMessage.systemMessage).toContain("ATTACK_THE_PREMISE");

    const preInv2Repeat = evaluateHook({
      hookName: "loop-breaker",
      adapter: "antigravity",
      rawPayload: {
        conversationId: "sess-1",
        hookEventName: "PreInvocation",
        invocationNum: 3,
      },
      stateFile,
    });
    expect(preInv2Repeat.decision.decision).toBe("allow");
    expect(preInv2Repeat.output).toEqual({});

    const third = evaluateHook({
      hookName: "loop-breaker",
      adapter: "antigravity",
      rawPayload: failPayload,
      stateFile,
    });
    expect(third.decision.decision).toBe("warn");
    expect(third.decision.rule).toBe("CIRCUIT_BREAKER_LOOP");
    expect(third.output).toEqual({});

    const preInv3 = evaluateHook({
      hookName: "loop-breaker",
      adapter: "antigravity",
      rawPayload: {
        conversationId: "sess-1",
        hookEventName: "PreInvocation",
        invocationNum: 4,
      },
      stateFile,
    });
    const injected3 = preInv3.output["injectSteps"] as Array<{
      systemMessage: { systemMessage: string };
    }>;
    expect(injected3[0]?.systemMessage.systemMessage).toContain("CIRCUIT_BREAKER_LOOP");

    const thirdClaude = evaluateHook({
      hookName: "loop-breaker",
      adapter: "claude",
      rawPayload: {
        session_id: "sess-claude",
        hook_event_name: "PostToolUse",
        tool_name: "Bash",
        tool_input: { command: "bun test" },
        is_error: true,
      },
      stateFile,
    });
    expect(thirdClaude.decision.decision).toBe("allow");

    const okCall = evaluateHook({
      hookName: "loop-breaker",
      adapter: "antigravity",
      rawPayload: {
        conversationId: "sess-1",
        hookEventName: "PostToolUse",
        toolCall: { name: "run_command", args: { CommandLine: "bun run validate" } },
      },
      stateFile,
    });
    expect(okCall.decision.decision).toBe("allow");

    const preInvAfterOk = evaluateHook({
      hookName: "loop-breaker",
      adapter: "antigravity",
      rawPayload: {
        conversationId: "sess-1",
        hookEventName: "PreInvocation",
        invocationNum: 5,
      },
      stateFile,
    });
    expect(preInvAfterOk.output).toEqual({});

    const afterReset = evaluateHook({
      hookName: "loop-breaker",
      adapter: "antigravity",
      rawPayload: failPayload,
      stateFile,
    });
    expect(afterReset.decision.decision).toBe("allow");
  });

  test("freeze-scope allows writes when inactive or inside allowlist and blocks outside writes", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bstack-freeze-"));
    tempFiles.push(dir);
    const scopeFile = path.join(dir, "scope.json");

    const noScope = evaluateHook({
      hookName: "freeze-scope",
      adapter: "antigravity",
      rawPayload: {
        cwd: dir,
        toolCall: { name: "edit_file", args: { TargetFile: "README.md" } },
      },
      scopeStateFile: scopeFile,
    });
    expect(noScope.decision.decision).toBe("allow");
    expect(noScope.decision.rule).toBe("NO_ACTIVE_SCOPE");

    setScope({ cwd: dir, paths: ["packages/core"], stateFile: scopeFile });

    const insideEdit = evaluateHook({
      hookName: "freeze-scope",
      adapter: "antigravity",
      rawPayload: {
        cwd: dir,
        toolCall: { name: "edit_file", args: { TargetFile: "packages/core/src/a.ts" } },
      },
      scopeStateFile: scopeFile,
    });
    expect(insideEdit.decision.decision).toBe("allow");
    expect(insideEdit.decision.rule).toBe("WITHIN_FROZEN_SCOPE");

    const outsideEdit = evaluateHook({
      hookName: "freeze-scope",
      adapter: "claude",
      rawPayload: {
        cwd: dir,
        tool_name: "Edit",
        tool_input: { file_path: "README.md" },
      },
      scopeStateFile: scopeFile,
    });
    expect(outsideEdit.decision.decision).toBe("deny");
    expect(outsideEdit.decision.rule).toBe("OUT_OF_FROZEN_SCOPE");

    const outsideRead = evaluateHook({
      hookName: "freeze-scope",
      adapter: "antigravity",
      rawPayload: {
        cwd: dir,
        toolCall: { name: "read_file", args: { Path: "README.md" } },
      },
      scopeStateFile: scopeFile,
    });
    expect(outsideRead.decision.decision).toBe("allow");
  });
});
