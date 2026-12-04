import { afterEach, describe, expect, test } from "../test-kit.ts";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { evaluateHook, initWorkspace, setScope } from "../../packages/core/src/index.ts";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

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

  test("model-router applies per-project .butterfly/config.json subagent models and leaves unrelated subagents untouched", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bstack-model-hook-"));
    tempFiles.push(dir);
    expect(initWorkspace({ cwd: dir, repoRoot: REPO_ROOT }).ok).toBe(true);

    const configPath = path.join(dir, ".butterfly", "config.json");
    const cfg = JSON.parse(fs.readFileSync(configPath, "utf8")) as {
      agents: {
        modelTiers: Record<string, string>;
        models: { antigravity: Record<string, string> };
      };
    };
    cfg.agents.modelTiers["researcher"] = "reasoning";
    cfg.agents.models.antigravity["fast"] = "flash_lite";
    cfg.agents.models.antigravity["architect"] = "invalid-model-name";
    fs.writeFileSync(configPath, `${JSON.stringify(cfg, null, 2)}\n`, "utf8");

    const routedResearcher = evaluateHook({
      hookName: "model-router",
      adapter: "antigravity",
      rawPayload: {
        cwd: dir,
        hookEventName: "PreToolUse",
        toolCall: {
          name: "invoke_subagent",
          args: { TypeName: "researcher", Model: "flash" },
        },
      },
    });
    expect(routedResearcher.decision.decision).toBe("allow");
    expect(routedResearcher.decision.rule).toBe("PROJECT_MODEL_ROUTED");
    expect(routedResearcher.output).toEqual({
      decision: "allow",
      reason: routedResearcher.decision.reason,
      overwrite: { Model: "pro" },
    });

    const routedVerifier = evaluateHook({
      hookName: "model-router",
      adapter: "antigravity",
      rawPayload: {
        cwd: dir,
        hookEventName: "PreToolUse",
        toolCall: {
          name: "invoke_subagent",
          args: { TypeName: "verifier", Model: "flash" },
        },
      },
    });
    expect(routedVerifier.output["overwrite"]).toEqual({ Model: "flash_lite" });

    const matchedVerifier = evaluateHook({
      hookName: "model-router",
      adapter: "antigravity",
      rawPayload: {
        cwd: dir,
        hookEventName: "PreToolUse",
        toolCall: {
          name: "invoke_subagent",
          args: { TypeName: "verifier", Model: "flash_lite" },
        },
      },
    });
    expect(matchedVerifier.decision.rule).toBe("MODEL_ALREADY_MATCHES");
    expect(matchedVerifier.output["overwrite"]).toBeUndefined();

    const browserSubagent = evaluateHook({
      hookName: "model-router",
      adapter: "antigravity",
      rawPayload: {
        cwd: dir,
        hookEventName: "PreToolUse",
        toolCall: {
          name: "invoke_subagent",
          args: { TypeName: "browser", Model: "flash" },
        },
      },
    });
    expect(browserSubagent.decision.rule).toBe("UNCONFIGURED_SUBAGENT");
    expect(browserSubagent.output["overwrite"]).toBeUndefined();

    const invalidFallbackArchitect = evaluateHook({
      hookName: "model-router",
      adapter: "antigravity",
      rawPayload: {
        cwd: dir,
        hookEventName: "PreToolUse",
        toolCall: {
          name: "invoke_subagent",
          args: { TypeName: "architect", Model: "flash" },
        },
      },
    });
    expect(invalidFallbackArchitect.output["overwrite"]).toEqual({ Model: "pro" });
  });

  test("hooks section in .butterfly/config.json customizes careful-shell, loop-breaker thresholds, and enablement", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bstack-hooks-cfg-"));
    tempFiles.push(dir);
    fs.mkdirSync(path.join(dir, ".butterfly"), { recursive: true });
    const cfgPath = path.join(dir, ".butterfly", "config.json");

    fs.writeFileSync(
      cfgPath,
      JSON.stringify(
        {
          hooks: {
            enabled: {
              "careful-shell": true,
              "secret-shield": false,
            },
            carefulShell: {
              extraAskPatterns: ["^npm publish"],
              extraDenyPatterns: ["terraform destroy"],
            },
            loopBreaker: {
              attackPremiseAt: 1,
              circuitBreakerAt: 2,
              editChurnAt: 2,
              historyWindow: 5,
            },
          },
        },
        null,
        2
      ),
      "utf8"
    );

    const askRes = evaluateHook({
      hookName: "careful-shell",
      adapter: "antigravity",
      rawPayload: {
        cwd: dir,
        toolCall: { name: "run_command", args: { CommandLine: "npm publish --tag latest" } },
      },
    });
    expect(askRes.decision.decision).toBe("ask");
    expect(askRes.decision.rule).toBe("CUSTOM_ASK_SHELL_PATTERN");

    const denyRes = evaluateHook({
      hookName: "careful-shell",
      adapter: "antigravity",
      rawPayload: {
        cwd: dir,
        toolCall: { name: "run_command", args: { CommandLine: "terraform destroy -auto-approve" } },
      },
    });
    expect(denyRes.decision.decision).toBe("deny");
    expect(denyRes.decision.rule).toBe("CUSTOM_DENY_SHELL_PATTERN");

    const fakeToken = `ghp_${"b".repeat(36)}`;
    const secretStillBlocked = evaluateHook({
      hookName: "secret-shield",
      adapter: "antigravity",
      rawPayload: {
        cwd: dir,
        toolCall: {
          name: "run_command",
          args: { CommandLine: `echo ${fakeToken}` },
        },
      },
    });
    expect(secretStillBlocked.decision.decision).toBe("deny");

    const stateFile = path.join(dir, "loop.json");
    const firstFail = evaluateHook({
      hookName: "loop-breaker",
      adapter: "antigravity",
      stateFile,
      rawPayload: {
        cwd: dir,
        conversationId: "cfg-loop",
        hookEventName: "PostToolUse",
        toolCall: { name: "run_command", args: { CommandLine: "bun test" } },
        error: "failed",
      },
    });
    expect(firstFail.decision.rule).toBe("ATTACK_THE_PREMISE");

    const secondFail = evaluateHook({
      hookName: "loop-breaker",
      adapter: "antigravity",
      stateFile,
      rawPayload: {
        cwd: dir,
        conversationId: "cfg-loop",
        hookEventName: "PostToolUse",
        toolCall: { name: "run_command", args: { CommandLine: "bun test" } },
        error: "failed",
      },
    });
    expect(secondFail.decision.rule).toBe("CIRCUIT_BREAKER_LOOP");

    const edit1 = evaluateHook({
      hookName: "loop-breaker",
      adapter: "antigravity",
      stateFile,
      rawPayload: {
        cwd: dir,
        conversationId: "cfg-edit",
        hookEventName: "PostToolUse",
        toolCall: { name: "edit_file", args: { TargetFile: "src/app.ts" } },
      },
    });
    expect(edit1.decision.rule).toBe("NO_LOOP");
    const edit2 = evaluateHook({
      hookName: "loop-breaker",
      adapter: "antigravity",
      stateFile,
      rawPayload: {
        cwd: dir,
        conversationId: "cfg-edit",
        hookEventName: "PostToolUse",
        toolCall: { name: "edit_file", args: { TargetFile: "src/app.ts" } },
      },
    });
    expect(edit2.decision.rule).toBe("CONSECUTIVE_EDIT_CHURN");

    fs.writeFileSync(
      cfgPath,
      JSON.stringify({ hooks: { enabled: { "careful-shell": false } } }, null, 2),
      "utf8"
    );
    const disabledShell = evaluateHook({
      hookName: "careful-shell",
      adapter: "antigravity",
      rawPayload: {
        cwd: dir,
        toolCall: { name: "run_command", args: { CommandLine: "rm -rf /" } },
      },
    });
    expect(disabledShell.decision.decision).toBe("allow");
    expect(disabledShell.decision.rule).toBe("HOOK_DISABLED_BY_CONFIG");
  });
});
