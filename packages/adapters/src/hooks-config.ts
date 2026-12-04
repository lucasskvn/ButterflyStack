import fs from "node:fs";
import path from "node:path";
import { parseScriptRuntime, resolveScriptRuntime } from "../../core/src/index.ts";
import type {
  DoctorCheck,
  HookDefinition,
  HooksRegistry,
  InstallAction,
  RuntimePreference,
  ScriptRuntime,
} from "../../core/src/index.ts";
import { normalizeComparablePath, validateConfiguredRuntime } from "./helpers.ts";

const BSTACK_HOOK_SIGNATURE = 'packages/cli/src/index.ts" hook ';

function buildCliEntryPath(repoRoot: string): string {
  return path.join(repoRoot, "packages", "cli", "src", "index.ts").replace(/\\/g, "/");
}

function buildHookCommand(
  repoRoot: string,
  hookName: string,
  adapter: string,
  runtime: ScriptRuntime
): string {
  const cliPath = buildCliEntryPath(repoRoot);
  return `${runtime} "${cliPath}" hook ${hookName} --adapter ${adapter}`;
}

function collectCommandsFromEntry(entry: unknown): string[] {
  const obj = asPlainObject(entry);
  if (!obj) return [];
  const commands: string[] = [];
  if (typeof obj["command"] === "string") {
    commands.push(obj["command"]);
  }
  if (Array.isArray(obj["hooks"])) {
    for (const inner of obj["hooks"]) {
      const innerObj = asPlainObject(inner);
      if (innerObj && typeof innerObj["command"] === "string") {
        commands.push(innerObj["command"]);
      }
    }
  }
  return commands;
}

function inspectHookCommands(
  commands: readonly string[],
  repoRoot: string,
  runtimePreference: RuntimePreference
): { ok: true; runtimes: ScriptRuntime[] } | { ok: false; status: "warn" | "fail"; detail: string } {
  if (commands.length === 0) {
    return {
      ok: false,
      status: "fail",
      detail: "ButterflyStack hook entries contain no executable commands",
    };
  }

  const expectedCliPath = normalizeComparablePath(buildCliEntryPath(repoRoot));
  const runtimes = new Set<ScriptRuntime>();

  for (const cmd of commands) {
    const configuredRuntime = parseScriptRuntime(cmd);
    if (!configuredRuntime) {
      return {
        ok: false,
        status: "fail",
        detail: "Unsupported runtime in ButterflyStack hook command",
      };
    }

    const normalizedCmd = normalizeComparablePath(cmd);
    if (!normalizedCmd.includes(`"${expectedCliPath}"`)) {
      return {
        ok: false,
        status: "warn",
        detail: "ButterflyStack hook command points to a different repository path; run 'bstack doctor --fix'",
      };
    }

    const runtimeValidation = validateConfiguredRuntime(
      configuredRuntime,
      runtimePreference,
      "hook"
    );
    if (!runtimeValidation.ok) {
      return {
        ok: false,
        status: runtimeValidation.status === "warn" ? "warn" : "fail",
        detail: runtimeValidation.detail ?? "Invalid hook runtime configuration",
      };
    }

    runtimes.add(configuredRuntime);
  }

  return { ok: true, runtimes: [...runtimes] };
}

function loadEnabledHookDefinitions(repoRoot: string): HookDefinition[] {
  const hooksPath = path.join(repoRoot, "hooks", "definitions.json");
  if (!fs.existsSync(hooksPath)) return [];
  const parsed = JSON.parse(fs.readFileSync(hooksPath, "utf8")) as Partial<HooksRegistry>;
  if (!Array.isArray(parsed.hooks)) return [];
  return parsed.hooks.filter((h) => h.enabled !== false);
}

function asPlainObject(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }
  return raw as Record<string, unknown>;
}

function writeMergedJsonFile(
  absDest: string,
  desiredContent: string,
  existed: boolean,
  dryRun: boolean,
  label: string
): InstallAction {
  const currentContent = existed ? fs.readFileSync(absDest, "utf8").replace(/\r\n/g, "\n") : null;
  if (currentContent === desiredContent) {
    return {
      kind: "hooks",
      target: absDest,
      status: "unchanged",
      detail: `${label} already up to date`,
    };
  }
  if (dryRun) {
    return {
      kind: "hooks",
      target: absDest,
      status: "planned",
      detail: existed ? `Would update ${label}` : `Would create ${label}`,
    };
  }
  fs.mkdirSync(path.dirname(absDest), { recursive: true });
  fs.writeFileSync(absDest, desiredContent, "utf8");
  return {
    kind: "hooks",
    target: absDest,
    status: existed ? "updated" : "created",
    detail: existed ? `Updated ${label}` : `Created ${label}`,
  };
}

function isBstackCommandEntry(entry: unknown): boolean {
  const obj = asPlainObject(entry);
  if (!obj) return false;
  if (typeof obj["command"] === "string" && obj["command"].includes(BSTACK_HOOK_SIGNATURE)) {
    return true;
  }
  if (Array.isArray(obj["hooks"])) {
    return obj["hooks"].some((inner) => {
      const innerObj = asPlainObject(inner);
      return (
        innerObj !== null &&
        typeof innerObj["command"] === "string" &&
        innerObj["command"].includes(BSTACK_HOOK_SIGNATURE)
      );
    });
  }
  return false;
}

export function installAntigravityHooks(
  destFile: string,
  repoRoot: string,
  dryRun: boolean,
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
          kind: "hooks",
          target: absDest,
          status: "conflict",
          detail: "Existing hooks.json is not a JSON object",
        };
      }
      rootObj = { ...parsed };
    } catch {
      return {
        kind: "hooks",
        target: absDest,
        status: "conflict",
        detail: "Existing hooks.json contains invalid JSON",
      };
    }
  }

  for (const key of Object.keys(rootObj)) {
    if (key.startsWith("butterfly-")) {
      delete rootObj[key];
    }
  }

  const runtime = resolveScriptRuntime(runtimePreference);
  const defs = loadEnabledHookDefinitions(repoRoot);
  for (const def of defs) {
    const key = `butterfly-${def.name}`;
    const command = buildHookCommand(repoRoot, def.name, "antigravity", runtime);
    if (def.name === "loop-breaker") {
      rootObj[key] = {
        PostToolUse: [
          {
            matcher: def.matcher ?? "*",
            hooks: [{ type: "command", command }],
          },
        ],
        PreInvocation: [{ type: "command", command }],
      };
    } else {
      rootObj[key] = {
        [def.event]: [
          {
            matcher: def.matcher ?? "*",
            hooks: [{ type: "command", command }],
          },
        ],
      };
    }
  }

  const desired = `${JSON.stringify(rootObj, null, 2)}\n`;
  return writeMergedJsonFile(
    absDest,
    desired,
    existed,
    dryRun,
    `Antigravity hooks.json (${runtime})`
  );
}

export function uninstallAntigravityHooks(destFile: string, dryRun: boolean): InstallAction {
  const absDest = path.resolve(destFile);
  if (!fs.existsSync(absDest)) {
    return {
      kind: "hooks",
      target: absDest,
      status: "skipped",
      detail: "Antigravity hooks.json not present",
    };
  }

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = asPlainObject(JSON.parse(fs.readFileSync(absDest, "utf8")));
  } catch {
    return {
      kind: "hooks",
      target: absDest,
      status: "skipped",
      detail: "Invalid JSON in hooks.json; preserved",
    };
  }
  if (!parsed) {
    return {
      kind: "hooks",
      target: absDest,
      status: "skipped",
      detail: "Unmanaged hooks.json preserved",
    };
  }

  const nextObj: Record<string, unknown> = { ...parsed };
  let removedAny = false;
  for (const key of Object.keys(nextObj)) {
    if (key.startsWith("butterfly-")) {
      delete nextObj[key];
      removedAny = true;
    }
  }

  if (!removedAny) {
    return {
      kind: "hooks",
      target: absDest,
      status: "skipped",
      detail: "No ButterflyStack hooks present; preserved",
    };
  }

  const remainingKeys = Object.keys(nextObj);
  if (dryRun) {
    return {
      kind: "hooks",
      target: absDest,
      status: "planned",
      detail:
        remainingKeys.length === 0
          ? "Would remove Antigravity hooks.json"
          : "Would remove ButterflyStack entries from Antigravity hooks.json",
    };
  }

  if (remainingKeys.length === 0) {
    fs.unlinkSync(absDest);
  } else {
    fs.writeFileSync(absDest, `${JSON.stringify(nextObj, null, 2)}\n`, "utf8");
  }
  return {
    kind: "hooks",
    target: absDest,
    status: "removed",
    detail:
      remainingKeys.length === 0
        ? "Removed Antigravity hooks.json"
        : "Removed ButterflyStack entries from Antigravity hooks.json",
  };
}

export function inspectAntigravityHooks(
  destFile: string,
  repoRoot: string,
  runtimePreference: RuntimePreference = "auto"
): DoctorCheck {
  const absDest = path.resolve(destFile);
  if (!fs.existsSync(absDest)) {
    return {
      name: "hooks:hooks.json",
      target: absDest,
      status: "fail",
      detail: "Missing Antigravity hooks.json",
    };
  }

  try {
    const parsed = asPlainObject(JSON.parse(fs.readFileSync(absDest, "utf8")));
    if (!parsed) {
      return {
        name: "hooks:hooks.json",
        target: absDest,
        status: "fail",
        detail: "hooks.json is not a JSON object",
      };
    }
    const defs = loadEnabledHookDefinitions(repoRoot);
    const missing = defs.filter((d) => parsed[`butterfly-${d.name}`] === undefined);
    if (missing.length > 0) {
      return {
        name: "hooks:hooks.json",
        target: absDest,
        status: "fail",
        detail: `Missing hook entries: ${missing.map((m) => m.name).join(", ")}`,
      };
    }
    const loopDef = defs.find((d) => d.name === "loop-breaker");
    if (loopDef) {
      const loopEntry = asPlainObject(parsed["butterfly-loop-breaker"]);
      const hasPost = Array.isArray(loopEntry?.["PostToolUse"]) && loopEntry["PostToolUse"].length > 0;
      const hasPreInv =
        Array.isArray(loopEntry?.["PreInvocation"]) && loopEntry["PreInvocation"].length > 0;
      if (!hasPost || !hasPreInv) {
        return {
          name: "hooks:hooks.json",
          target: absDest,
          status: "warn",
          detail: "butterfly-loop-breaker missing PostToolUse or PreInvocation handler; run 'bstack doctor --fix'",
        };
      }
    }

    const commands: string[] = [];
    for (const def of defs) {
      const entry = asPlainObject(parsed[`butterfly-${def.name}`]);
      if (!entry) continue;
      for (const value of Object.values(entry)) {
        if (!Array.isArray(value)) continue;
        for (const item of value) {
          commands.push(...collectCommandsFromEntry(item));
        }
      }
    }
    const runtimeCheck = inspectHookCommands(commands, repoRoot, runtimePreference);
    if (!runtimeCheck.ok) {
      return {
        name: "hooks:hooks.json",
        target: absDest,
        status: runtimeCheck.status,
        detail: runtimeCheck.detail,
      };
    }

    return {
      name: "hooks:hooks.json",
      target: absDest,
      status: "ok",
      detail: `Configured ${defs.length} ButterflyStack hook(s) (${runtimeCheck.runtimes.join(", ")})`,
    };
  } catch {
    return {
      name: "hooks:hooks.json",
      target: absDest,
      status: "fail",
      detail: "Invalid JSON in hooks.json",
    };
  }
}

function claudeMatcherForHook(def: HookDefinition): string {
  if (def.name === "careful-shell") return "Bash";
  if (def.name === "freeze-scope") return "Write|Edit|MultiEdit";
  if (def.name === "model-router") return "Agent|Task";
  return "*";
}

export function installClaudeHooks(
  settingsFile: string,
  repoRoot: string,
  dryRun: boolean,
  runtimePreference: RuntimePreference = "auto"
): InstallAction {
  const absDest = path.resolve(settingsFile);
  const existed = fs.existsSync(absDest);
  let rootObj: Record<string, unknown> = {};

  if (existed) {
    try {
      const parsed = asPlainObject(JSON.parse(fs.readFileSync(absDest, "utf8")));
      if (!parsed) {
        return {
          kind: "hooks",
          target: absDest,
          status: "conflict",
          detail: "Existing Claude settings.json is not a JSON object",
        };
      }
      rootObj = { ...parsed };
    } catch {
      return {
        kind: "hooks",
        target: absDest,
        status: "conflict",
        detail: "Existing Claude settings.json contains invalid JSON",
      };
    }
  }

  const existingHooks = asPlainObject(rootObj["hooks"]) ?? {};
  const nextHooks: Record<string, unknown> = { ...existingHooks };
  const preList = Array.isArray(existingHooks["PreToolUse"])
    ? existingHooks["PreToolUse"].filter((e) => !isBstackCommandEntry(e))
    : [];
  const postList = Array.isArray(existingHooks["PostToolUse"])
    ? existingHooks["PostToolUse"].filter((e) => !isBstackCommandEntry(e))
    : [];

  const runtime = resolveScriptRuntime(runtimePreference);
  const defs = loadEnabledHookDefinitions(repoRoot);
  for (const def of defs) {
    const entry = {
      matcher: claudeMatcherForHook(def),
      hooks: [
        {
          type: "command",
          command: buildHookCommand(repoRoot, def.name, "claude", runtime),
        },
      ],
    };
    if (def.event === "PostToolUse") {
      postList.push(entry);
    } else {
      preList.push(entry);
    }
  }

  if (preList.length > 0) nextHooks["PreToolUse"] = preList;
  if (postList.length > 0) nextHooks["PostToolUse"] = postList;
  rootObj["hooks"] = nextHooks;

  const desired = `${JSON.stringify(rootObj, null, 2)}\n`;
  return writeMergedJsonFile(
    absDest,
    desired,
    existed,
    dryRun,
    `Claude settings.json hooks (${runtime})`
  );
}

export function uninstallClaudeHooks(settingsFile: string, dryRun: boolean): InstallAction {
  const absDest = path.resolve(settingsFile);
  if (!fs.existsSync(absDest)) {
    return {
      kind: "hooks",
      target: absDest,
      status: "skipped",
      detail: "Claude settings.json not present",
    };
  }

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = asPlainObject(JSON.parse(fs.readFileSync(absDest, "utf8")));
  } catch {
    return {
      kind: "hooks",
      target: absDest,
      status: "skipped",
      detail: "Invalid JSON in Claude settings.json; preserved",
    };
  }
  if (!parsed) {
    return {
      kind: "hooks",
      target: absDest,
      status: "skipped",
      detail: "Unmanaged Claude settings.json preserved",
    };
  }

  const hooksObj = asPlainObject(parsed["hooks"]);
  if (!hooksObj) {
    return {
      kind: "hooks",
      target: absDest,
      status: "skipped",
      detail: "No ButterflyStack hooks in Claude settings.json",
    };
  }

  const nextHooks: Record<string, unknown> = { ...hooksObj };
  let removedAny = false;

  for (const eventKey of ["PreToolUse", "PostToolUse"]) {
    const arr = nextHooks[eventKey];
    if (!Array.isArray(arr)) continue;
    const filtered = arr.filter((e) => !isBstackCommandEntry(e));
    if (filtered.length !== arr.length) {
      removedAny = true;
      if (filtered.length === 0) {
        delete nextHooks[eventKey];
      } else {
        nextHooks[eventKey] = filtered;
      }
    }
  }

  if (!removedAny) {
    return {
      kind: "hooks",
      target: absDest,
      status: "skipped",
      detail: "No ButterflyStack hooks in Claude settings.json",
    };
  }

  const nextRoot: Record<string, unknown> = { ...parsed };
  if (Object.keys(nextHooks).length === 0) {
    delete nextRoot["hooks"];
  } else {
    nextRoot["hooks"] = nextHooks;
  }

  const isEmpty = Object.keys(nextRoot).length === 0;
  if (dryRun) {
    return {
      kind: "hooks",
      target: absDest,
      status: "planned",
      detail: isEmpty
        ? "Would remove Claude settings.json"
        : "Would remove ButterflyStack hooks from Claude settings.json",
    };
  }

  if (isEmpty) {
    fs.unlinkSync(absDest);
  } else {
    fs.writeFileSync(absDest, `${JSON.stringify(nextRoot, null, 2)}\n`, "utf8");
  }
  return {
    kind: "hooks",
    target: absDest,
    status: "removed",
    detail: isEmpty
      ? "Removed Claude settings.json"
      : "Removed ButterflyStack hooks from Claude settings.json",
  };
}

export function inspectClaudeHooks(
  settingsFile: string,
  repoRoot: string,
  runtimePreference: RuntimePreference = "auto"
): DoctorCheck {
  const absDest = path.resolve(settingsFile);
  if (!fs.existsSync(absDest)) {
    return {
      name: "hooks:settings.json",
      target: absDest,
      status: "fail",
      detail: "Missing Claude settings.json",
    };
  }

  try {
    const parsed = asPlainObject(JSON.parse(fs.readFileSync(absDest, "utf8")));
    const hooksObj = parsed ? asPlainObject(parsed["hooks"]) : null;
    if (!hooksObj) {
      return {
        name: "hooks:settings.json",
        target: absDest,
        status: "fail",
        detail: "Claude settings.json missing hooks section",
      };
    }
    const defs = loadEnabledHookDefinitions(repoRoot);
    const allEntries = [
      ...(Array.isArray(hooksObj["PreToolUse"]) ? hooksObj["PreToolUse"] : []),
      ...(Array.isArray(hooksObj["PostToolUse"]) ? hooksObj["PostToolUse"] : []),
    ];
    const bstackEntries = allEntries.filter((e) => isBstackCommandEntry(e));
    if (bstackEntries.length < defs.length) {
      return {
        name: "hooks:settings.json",
        target: absDest,
        status: "fail",
        detail: `Expected ${defs.length} ButterflyStack hooks, found ${bstackEntries.length}`,
      };
    }
    const commands = bstackEntries
      .flatMap((entry) => collectCommandsFromEntry(entry))
      .filter((cmd) => cmd.includes(BSTACK_HOOK_SIGNATURE));
    const runtimeCheck = inspectHookCommands(commands, repoRoot, runtimePreference);
    if (!runtimeCheck.ok) {
      return {
        name: "hooks:settings.json",
        target: absDest,
        status: runtimeCheck.status,
        detail: runtimeCheck.detail,
      };
    }
    return {
      name: "hooks:settings.json",
      target: absDest,
      status: "ok",
      detail: `Configured ${bstackEntries.length} ButterflyStack hook(s) (${runtimeCheck.runtimes.join(", ")})`,
    };
  } catch {
    return {
      name: "hooks:settings.json",
      target: absDest,
      status: "fail",
      detail: "Invalid JSON in Claude settings.json",
    };
  }
}

export function installCursorHooks(
  hooksFile: string,
  repoRoot: string,
  dryRun: boolean,
  runtimePreference: RuntimePreference = "auto"
): InstallAction {
  const absDest = path.resolve(hooksFile);
  const existed = fs.existsSync(absDest);
  let rootObj: Record<string, unknown> = { version: 1 };

  if (existed) {
    try {
      const parsed = asPlainObject(JSON.parse(fs.readFileSync(absDest, "utf8")));
      if (!parsed) {
        return {
          kind: "hooks",
          target: absDest,
          status: "conflict",
          detail: "Existing Cursor hooks.json is not a JSON object",
        };
      }
      rootObj = { ...parsed };
      if (rootObj["version"] === undefined) {
        rootObj["version"] = 1;
      }
    } catch {
      return {
        kind: "hooks",
        target: absDest,
        status: "conflict",
        detail: "Existing Cursor hooks.json contains invalid JSON",
      };
    }
  }

  const existingHooks = asPlainObject(rootObj["hooks"]) ?? {};
  const nextHooks: Record<string, unknown> = { ...existingHooks };
  const preList = Array.isArray(existingHooks["preToolUse"])
    ? existingHooks["preToolUse"].filter((e) => !isBstackCommandEntry(e))
    : [];
  const postList = Array.isArray(existingHooks["postToolUse"])
    ? existingHooks["postToolUse"].filter((e) => !isBstackCommandEntry(e))
    : [];

  const runtime = resolveScriptRuntime(runtimePreference);
  const defs = loadEnabledHookDefinitions(repoRoot);
  for (const def of defs) {
    const entry = {
      command: buildHookCommand(repoRoot, def.name, "cursor", runtime),
      matcher: def.matcher ?? "*",
    };
    if (def.event === "PostToolUse") {
      postList.push(entry);
    } else {
      preList.push(entry);
    }
  }

  if (preList.length > 0) nextHooks["preToolUse"] = preList;
  if (postList.length > 0) nextHooks["postToolUse"] = postList;
  rootObj["hooks"] = nextHooks;

  const desired = `${JSON.stringify(rootObj, null, 2)}\n`;
  return writeMergedJsonFile(
    absDest,
    desired,
    existed,
    dryRun,
    `Cursor hooks.json (${runtime})`
  );
}

export function uninstallCursorHooks(hooksFile: string, dryRun: boolean): InstallAction {
  const absDest = path.resolve(hooksFile);
  if (!fs.existsSync(absDest)) {
    return {
      kind: "hooks",
      target: absDest,
      status: "skipped",
      detail: "Cursor hooks.json not present",
    };
  }

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = asPlainObject(JSON.parse(fs.readFileSync(absDest, "utf8")));
  } catch {
    return {
      kind: "hooks",
      target: absDest,
      status: "skipped",
      detail: "Invalid JSON in Cursor hooks.json; preserved",
    };
  }
  if (!parsed) {
    return {
      kind: "hooks",
      target: absDest,
      status: "skipped",
      detail: "Unmanaged Cursor hooks.json preserved",
    };
  }

  const hooksObj = asPlainObject(parsed["hooks"]);
  if (!hooksObj) {
    return {
      kind: "hooks",
      target: absDest,
      status: "skipped",
      detail: "No ButterflyStack hooks in Cursor hooks.json",
    };
  }

  const nextHooks: Record<string, unknown> = { ...hooksObj };
  let removedAny = false;
  for (const eventKey of ["preToolUse", "postToolUse"]) {
    const arr = nextHooks[eventKey];
    if (!Array.isArray(arr)) continue;
    const filtered = arr.filter((e) => !isBstackCommandEntry(e));
    if (filtered.length !== arr.length) {
      removedAny = true;
      if (filtered.length === 0) {
        delete nextHooks[eventKey];
      } else {
        nextHooks[eventKey] = filtered;
      }
    }
  }

  if (!removedAny) {
    return {
      kind: "hooks",
      target: absDest,
      status: "skipped",
      detail: "No ButterflyStack hooks in Cursor hooks.json",
    };
  }

  const nextRoot: Record<string, unknown> = { ...parsed };
  const remainingUserKeys = Object.keys(nextRoot).filter((k) => k !== "version" && k !== "hooks");
  const isEmpty = Object.keys(nextHooks).length === 0 && remainingUserKeys.length === 0;

  if (!isEmpty) {
    if (Object.keys(nextHooks).length === 0) {
      delete nextRoot["hooks"];
    } else {
      nextRoot["hooks"] = nextHooks;
    }
  }

  if (dryRun) {
    return {
      kind: "hooks",
      target: absDest,
      status: "planned",
      detail: isEmpty
        ? "Would remove Cursor hooks.json"
        : "Would remove ButterflyStack entries from Cursor hooks.json",
    };
  }

  if (isEmpty) {
    fs.unlinkSync(absDest);
  } else {
    fs.writeFileSync(absDest, `${JSON.stringify(nextRoot, null, 2)}\n`, "utf8");
  }
  return {
    kind: "hooks",
    target: absDest,
    status: "removed",
    detail: isEmpty
      ? "Removed Cursor hooks.json"
      : "Removed ButterflyStack entries from Cursor hooks.json",
  };
}

export function inspectCursorHooks(
  hooksFile: string,
  repoRoot: string,
  runtimePreference: RuntimePreference = "auto"
): DoctorCheck {
  const absDest = path.resolve(hooksFile);
  if (!fs.existsSync(absDest)) {
    return {
      name: "hooks:hooks.json",
      target: absDest,
      status: "fail",
      detail: "Missing Cursor hooks.json",
    };
  }

  try {
    const parsed = asPlainObject(JSON.parse(fs.readFileSync(absDest, "utf8")));
    const hooksObj = parsed ? asPlainObject(parsed["hooks"]) : null;
    if (!hooksObj) {
      return {
        name: "hooks:hooks.json",
        target: absDest,
        status: "fail",
        detail: "Cursor hooks.json missing hooks object",
      };
    }
    const defs = loadEnabledHookDefinitions(repoRoot);
    const allEntries = [
      ...(Array.isArray(hooksObj["preToolUse"]) ? hooksObj["preToolUse"] : []),
      ...(Array.isArray(hooksObj["postToolUse"]) ? hooksObj["postToolUse"] : []),
    ];
    const bstackEntries = allEntries.filter((e) => isBstackCommandEntry(e));
    if (bstackEntries.length < defs.length) {
      return {
        name: "hooks:hooks.json",
        target: absDest,
        status: "fail",
        detail: `Expected ${defs.length} ButterflyStack hooks, found ${bstackEntries.length}`,
      };
    }
    const commands = bstackEntries
      .flatMap((entry) => collectCommandsFromEntry(entry))
      .filter((cmd) => cmd.includes(BSTACK_HOOK_SIGNATURE));
    const runtimeCheck = inspectHookCommands(commands, repoRoot, runtimePreference);
    if (!runtimeCheck.ok) {
      return {
        name: "hooks:hooks.json",
        target: absDest,
        status: runtimeCheck.status,
        detail: runtimeCheck.detail,
      };
    }
    return {
      name: "hooks:hooks.json",
      target: absDest,
      status: "ok",
      detail: `Configured ${bstackEntries.length} ButterflyStack hook(s) (${runtimeCheck.runtimes.join(", ")})`,
    };
  } catch {
    return {
      name: "hooks:hooks.json",
      target: absDest,
      status: "fail",
      detail: "Invalid JSON in Cursor hooks.json",
    };
  }
}
