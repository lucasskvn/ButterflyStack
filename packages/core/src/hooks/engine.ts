import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findSecretRuleMatch } from "../tools/secrets.ts";
import { getScope, isPathAllowedByScope } from "../tools/scope.ts";

export type HookName = "careful-shell" | "secret-shield" | "loop-breaker" | "freeze-scope";

export type HookAdapterId = "antigravity" | "claude" | "cursor" | "gemini" | "generic";

export type HookDecision = "allow" | "ask" | "deny" | "warn";

export interface CanonicalHookInput {
  adapter: HookAdapterId;
  sessionId: string;
  cwd: string;
  eventName: string;
  toolName: string;
  commandLine: string;
  targetPath: string;
  textContent: string;
  hadError: boolean;
}

export interface CanonicalHookDecision {
  hook: HookName;
  decision: HookDecision;
  rule: string;
  reason: string;
  eventName: string;
}

interface LoopEntry {
  fingerprint: string;
  hadError: boolean;
  isEdit: boolean;
  targetPath: string;
}

interface PendingLoopWarning {
  rule: string;
  reason: string;
}

interface LoopSessionState {
  history: LoopEntry[];
  pendingWarning?: PendingLoopWarning;
}

type LoopStateMap = Record<string, LoopSessionState>;

function asRecord(val: unknown): Record<string, unknown> {
  if (typeof val === "object" && val !== null && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

function firstNonEmptyString(obj: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val;
    }
  }
  return "";
}

export function normalizeHookInput(
  rawPayload: unknown,
  adapter: HookAdapterId
): CanonicalHookInput {
  const root = asRecord(rawPayload);
  const toolCall = asRecord(root["toolCall"]);
  const toolInput = asRecord(root["tool_input"]);
  const genericArgs = asRecord(root["args"]);
  const toolCallArgs = asRecord(toolCall["args"]);

  const mergedArgs: Record<string, unknown> = {
    ...genericArgs,
    ...toolInput,
    ...toolCallArgs,
  };

  const sessionId =
    firstNonEmptyString(root, ["conversationId", "session_id", "conversation_id"]) || "default";

  const cwd = firstNonEmptyString(root, ["cwd"]) || process.cwd();

  const toolName =
    firstNonEmptyString(toolCall, ["name"]) ||
    firstNonEmptyString(root, ["tool_name", "toolName"]) ||
    "unknown";

  const commandLine = firstNonEmptyString(mergedArgs, ["CommandLine", "command", "cmd"]);
  const targetPath = firstNonEmptyString(mergedArgs, [
    "Path",
    "TargetFile",
    "file_path",
    "path",
  ]);

  const toolResponse = asRecord(root["tool_response"]);
  const hadError =
    (typeof root["error"] === "string" && root["error"].trim().length > 0) ||
    root["is_error"] === true ||
    toolResponse["is_error"] === true;

  const eventName =
    firstNonEmptyString(root, ["hookEventName", "hook_event_name"]) ||
    (hadError || root["tool_response"] !== undefined ? "PostToolUse" : "PreToolUse");

  const textParts: string[] = [];
  if (commandLine) textParts.push(commandLine);
  try {
    textParts.push(JSON.stringify(mergedArgs));
  } catch {
  }

  return {
    adapter,
    sessionId,
    cwd,
    eventName,
    toolName,
    commandLine,
    targetPath,
    textContent: textParts.join("\n"),
    hadError,
  };
}

const DENY_SHELL_RULES: ReadonlyArray<{ id: string; regex: RegExp; reason: string }> = [
  {
    id: "RM_RF_ROOT_OR_HOME",
    regex: /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\s+(?:\/\s*$|\/\*|\~(?:\/|\s|$)|\*)/i,
    reason: "Blocked catastrophic recursive delete targeting root, home, or wildcard.",
  },
  {
    id: "RM_FR_ROOT_OR_HOME",
    regex: /\brm\s+-[a-zA-Z]*f[a-zA-Z]*r[a-zA-Z]*\s+(?:\/\s*$|\/\*|\~(?:\/|\s|$)|\*)/i,
    reason: "Blocked catastrophic recursive delete targeting root, home, or wildcard.",
  },
  {
    id: "MKFS_FORMAT",
    regex: /\bmkfs\.[a-z0-9]+\b/i,
    reason: "Blocked filesystem format command.",
  },
  {
    id: "DD_RAW_DEVICE",
    regex: /\bdd\b[^;\n]*\bof=\/dev\//i,
    reason: "Blocked raw disk write with dd.",
  },
  {
    id: "FORK_BOMB",
    regex: /:\(\)\s*\{\s*:\|:\s*&\s*\}\s*;?\s*:/,
    reason: "Blocked fork bomb pattern.",
  },
];

const ASK_SHELL_RULES: ReadonlyArray<{ id: string; regex: RegExp; reason: string }> = [
  {
    id: "RM_RF",
    regex: /\brm\s+(?:-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)\b/i,
    reason: "Recursive forced delete requires explicit user confirmation.",
  },
  {
    id: "POWERSHELL_REMOVE_RECURSE_FORCE",
    regex: /\bRemove-Item\b(?=[^\n]*-Recurse)(?=[^\n]*-Force)/i,
    reason: "Recursive forced Remove-Item requires explicit user confirmation.",
  },
  {
    id: "GIT_FORCE_PUSH",
    regex: /\bgit\s+push\b[^\n]*(?:\s--force(?:\s|$)|\s-f(?:\s|$))/i,
    reason: "Force-pushing git history requires explicit user confirmation.",
  },
  {
    id: "GIT_RESET_HARD",
    regex: /\bgit\s+reset\s+--hard\b/i,
    reason: "Hard git reset discards uncommitted changes and requires confirmation.",
  },
  {
    id: "GIT_CLEAN_FORCE",
    regex: /\bgit\s+clean\s+-[a-zA-Z]*f/i,
    reason: "git clean -f deletes untracked files and requires confirmation.",
  },
  {
    id: "DESTRUCTIVE_SQL",
    regex: /\b(?:DROP\s+(?:TABLE|DATABASE|SCHEMA)|TRUNCATE\s+TABLE)\b/i,
    reason: "Destructive SQL DDL/truncate requires explicit user confirmation.",
  },
  {
    id: "CHMOD_777_RECURSIVE",
    regex: /\bchmod\s+-R\s+777\b/i,
    reason: "Recursive world-writable chmod 777 requires explicit confirmation.",
  },
];

function evaluateCarefulShell(input: CanonicalHookInput): CanonicalHookDecision {
  const cmd = input.commandLine.trim();
  if (!cmd) {
    return {
      hook: "careful-shell",
      decision: "allow",
      rule: "NO_COMMAND",
      reason: "No shell command present.",
      eventName: input.eventName,
    };
  }

  for (const rule of DENY_SHELL_RULES) {
    if (rule.regex.test(cmd)) {
      return {
        hook: "careful-shell",
        decision: "deny",
        rule: rule.id,
        reason: rule.reason,
        eventName: input.eventName,
      };
    }
  }

  for (const rule of ASK_SHELL_RULES) {
    if (rule.regex.test(cmd)) {
      return {
        hook: "careful-shell",
        decision: "ask",
        rule: rule.id,
        reason: rule.reason,
        eventName: input.eventName,
      };
    }
  }

  return {
    hook: "careful-shell",
    decision: "allow",
    rule: "SAFE_COMMAND",
    reason: "No destructive shell pattern detected.",
    eventName: input.eventName,
  };
}

function evaluateSecretShield(input: CanonicalHookInput): CanonicalHookDecision {
  const match = findSecretRuleMatch(input.textContent);
  if (match) {
    return {
      hook: "secret-shield",
      decision: "deny",
      rule: match.id,
      reason: `Blocked tool call containing potential ${match.label} (${match.id}).`,
      eventName: input.eventName,
    };
  }

  return {
    hook: "secret-shield",
    decision: "allow",
    rule: "NO_SECRET",
    reason: "No secret patterns detected in tool arguments.",
    eventName: input.eventName,
  };
}

function isWriteOrEditTool(toolName: string): boolean {
  return /(write|edit|replace|patch)/i.test(toolName);
}

function loadLoopState(stateFile: string): LoopStateMap {
  if (!fs.existsSync(stateFile)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFile, "utf8")) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    const normalized: LoopStateMap = {};
    for (const [sessionId, rawSession] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(rawSession)) {
        normalized[sessionId] = { history: rawSession as LoopEntry[] };
      } else if (typeof rawSession === "object" && rawSession !== null) {
        const rec = rawSession as Record<string, unknown>;
        const history = Array.isArray(rec["history"]) ? (rec["history"] as LoopEntry[]) : [];
        const pendingRaw = rec["pendingWarning"];
        const pendingWarning =
          typeof pendingRaw === "object" &&
          pendingRaw !== null &&
          typeof (pendingRaw as Record<string, unknown>)["rule"] === "string" &&
          typeof (pendingRaw as Record<string, unknown>)["reason"] === "string"
            ? {
                rule: (pendingRaw as Record<string, unknown>)["rule"] as string,
                reason: (pendingRaw as Record<string, unknown>)["reason"] as string,
              }
            : undefined;
        normalized[sessionId] = pendingWarning ? { history, pendingWarning } : { history };
      }
    }
    return normalized;
  } catch {
  }
  return {};
}

function saveLoopState(stateFile: string, state: LoopStateMap): void {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, `${JSON.stringify(state)}\n`, "utf8");
}

function evaluateLoopBreaker(
  input: CanonicalHookInput,
  stateFile: string
): CanonicalHookDecision {
  const state = loadLoopState(stateFile);
  const existingSession = state[input.sessionId] ?? { history: [] };

  if (input.eventName === "PreInvocation") {
    const pending = existingSession.pendingWarning;
    if (pending) {
      delete existingSession.pendingWarning;
      state[input.sessionId] = existingSession;
      saveLoopState(stateFile, state);
      return {
        hook: "loop-breaker",
        decision: "warn",
        rule: pending.rule,
        reason: pending.reason,
        eventName: input.eventName,
      };
    }
    return {
      hook: "loop-breaker",
      decision: "allow",
      rule: "NO_LOOP",
      reason: "No pending loop warning.",
      eventName: input.eventName,
    };
  }

  const subject = input.targetPath || input.commandLine || input.toolName;
  const fingerprint = `${input.toolName}|${subject}|${input.hadError ? "err" : "ok"}`;
  const isEdit = input.targetPath.length > 0 && isWriteOrEditTool(input.toolName);

  const history = [...existingSession.history];
  history.push({
    fingerprint,
    hadError: input.hadError,
    isEdit,
    targetPath: input.targetPath,
  });
  const trimmed = history.slice(-10);

  let failStreak = 0;
  for (let i = trimmed.length - 1; i >= 0; i--) {
    const entry = trimmed[i];
    if (!entry || !entry.hadError || entry.fingerprint !== fingerprint) break;
    failStreak++;
  }
  if (failStreak >= 3) {
    const reason = `Circuit breaker triggered (${failStreak} consecutive identical failures on '${subject}'). Stop immediately, revert failed probes, report root cause and attempts, and ask the user for direction ([circuit-breaker]).`;
    state[input.sessionId] = {
      history: trimmed,
      pendingWarning: { rule: "CIRCUIT_BREAKER_LOOP", reason },
    };
    saveLoopState(stateFile, state);
    return {
      hook: "loop-breaker",
      decision: "warn",
      rule: "CIRCUIT_BREAKER_LOOP",
      reason,
      eventName: input.eventName,
    };
  }
  if (failStreak === 2) {
    const reason = `2 consecutive identical failures on '${subject}'. Attack the premise: list the shared unverified assumption behind attempts 1-2 and run a direct falsification check before attempt 3 ([circuit-breaker]).`;
    state[input.sessionId] = {
      history: trimmed,
      pendingWarning: { rule: "ATTACK_THE_PREMISE", reason },
    };
    saveLoopState(stateFile, state);
    return {
      hook: "loop-breaker",
      decision: "warn",
      rule: "ATTACK_THE_PREMISE",
      reason,
      eventName: input.eventName,
    };
  }

  if (isEdit) {
    let editStreak = 0;
    for (let i = trimmed.length - 1; i >= 0; i--) {
      const entry = trimmed[i];
      if (!entry || !entry.isEdit || entry.targetPath !== input.targetPath) break;
      editStreak++;
    }
    if (editStreak >= 5) {
      const reason = `Loop detected (${editStreak} consecutive edits to '${input.targetPath}' with no verification run). Pause and verify behavior before editing again.`;
      state[input.sessionId] = {
        history: trimmed,
        pendingWarning: { rule: "CONSECUTIVE_EDIT_CHURN", reason },
      };
      saveLoopState(stateFile, state);
      return {
        hook: "loop-breaker",
        decision: "warn",
        rule: "CONSECUTIVE_EDIT_CHURN",
        reason,
        eventName: input.eventName,
      };
    }
  }

  state[input.sessionId] = { history: trimmed };
  saveLoopState(stateFile, state);

  return {
    hook: "loop-breaker",
    decision: "allow",
    rule: "NO_LOOP",
    reason: "No doom-loop detected.",
    eventName: input.eventName,
  };
}

export function formatHookOutput(
  result: CanonicalHookDecision,
  adapter: HookAdapterId
): Record<string, unknown> {
  if (adapter === "antigravity") {
    if (result.eventName === "PostToolUse") {
      return {};
    }
    if (result.eventName === "PreInvocation") {
      return result.decision === "allow"
        ? {}
        : {
            injectSteps: [
              {
                systemMessage: {
                  systemMessage: `[ButterflyStack ${result.rule}] ${result.reason}`,
                },
              },
            ],
          };
    }
    return {
      decision: result.decision === "warn" ? "ask" : result.decision,
      reason: result.reason,
    };
  }

  if (adapter === "claude") {
    if (result.eventName === "PostToolUse") {
      return result.decision === "allow"
        ? {}
        : { decision: "block", reason: result.reason };
    }
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: result.decision === "warn" ? "ask" : result.decision,
        permissionDecisionReason: result.reason,
      },
    };
  }

  return {
    decision: result.decision,
    hook: result.hook,
    rule: result.rule,
    reason: result.reason,
  };
}

function evaluateFreezeScope(
  input: CanonicalHookInput,
  scopeStateFile?: string
): CanonicalHookDecision {
  if (!isWriteOrEditTool(input.toolName) || !input.targetPath) {
    return {
      hook: "freeze-scope",
      decision: "allow",
      rule: "READ_OR_NON_FILE_TOOL",
      reason: "Tool is not a file write/edit operation.",
      eventName: input.eventName,
    };
  }

  const scope = getScope({ cwd: input.cwd, stateFile: scopeStateFile });
  if (!scope.active || !scope.state) {
    return {
      hook: "freeze-scope",
      decision: "allow",
      rule: "NO_ACTIVE_SCOPE",
      reason: "No active scope freeze configured.",
      eventName: input.eventName,
    };
  }

  if (!isPathAllowedByScope(input.targetPath, scope.state)) {
    return {
      hook: "freeze-scope",
      decision: "deny",
      rule: "OUT_OF_FROZEN_SCOPE",
      reason: `Blocked edit to '${input.targetPath}' outside frozen scope [${scope.state.paths.join(", ")}] ([strict-scope]).`,
      eventName: input.eventName,
    };
  }

  return {
    hook: "freeze-scope",
    decision: "allow",
    rule: "WITHIN_FROZEN_SCOPE",
    reason: "Target file is inside frozen scope.",
    eventName: input.eventName,
  };
}

export function evaluateHook(options: {
  hookName: HookName;
  adapter: HookAdapterId;
  rawPayload: unknown;
  stateFile?: string;
  scopeStateFile?: string;
}): { decision: CanonicalHookDecision; output: Record<string, unknown> } {
  const input = normalizeHookInput(options.rawPayload, options.adapter);
  const stateFile =
    options.stateFile ?? path.join(os.tmpdir(), "bstack-loop-breaker.json");

  let decision: CanonicalHookDecision;
  switch (options.hookName) {
    case "careful-shell":
      decision = evaluateCarefulShell(input);
      break;
    case "secret-shield":
      decision = evaluateSecretShield(input);
      break;
    case "loop-breaker":
      decision = evaluateLoopBreaker(input, stateFile);
      break;
    case "freeze-scope":
      decision = evaluateFreezeScope(input, options.scopeStateFile);
      break;
  }

  return {
    decision,
    output: formatHookOutput(decision, options.adapter),
  };
}
