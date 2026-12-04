import type {
  InstallMode,
  InstallProfile,
  InstallScope,
  RuntimePreference,
} from "../../core/src/index.ts";

export type CliCommand =
  | "validate"
  | "list"
  | "install"
  | "uninstall"
  | "doctor"
  | "repo-map"
  | "diff-brief"
  | "slop-scan"
  | "trace-fail"
  | "verify"
  | "stats"
  | "new"
  | "hook"
  | "git-why"
  | "worktree"
  | "impact"
  | "scope"
  | "eval-triggers"
  | "init"
  | "config"
  | "help";

export interface ParsedCliArgs {
  command: CliCommand;
  positionals: string[];
  passthroughArgs: string[];
  target?: string;
  scope: InstallScope;
  mode: InstallMode;
  profile: InstallProfile;
  runtime: RuntimePreference;
  dest?: string;
  cwd?: string;
  base?: string;
  staged: boolean;
  strict: boolean;
  maxLines?: number;
  line?: string;
  limit?: number;
  only?: string;
  category?: string;
  adapter?: string;
  input?: string;
  stateFile?: string;
  withHooks: boolean;
  withMcp: boolean;
  fix: boolean;
  dryRun: boolean;
  json: boolean;
  help: boolean;
  version: boolean;
}

const VALID_COMMANDS = new Set<CliCommand>([
  "validate",
  "list",
  "install",
  "uninstall",
  "doctor",
  "repo-map",
  "diff-brief",
  "slop-scan",
  "trace-fail",
  "verify",
  "stats",
  "new",
  "hook",
  "git-why",
  "worktree",
  "impact",
  "scope",
  "eval-triggers",
  "init",
  "config",
  "help",
]);

function readOptionValue(
  argv: readonly string[],
  index: number,
  flag: string,
  inlineValue: string | undefined,
  allowDashPrefix: boolean = false
): { value: string; nextIndex: number } {
  if (inlineValue !== undefined) {
    if (inlineValue.length === 0) {
      throw new Error(`Option '${flag}' requires a non-empty value.`);
    }
    return { value: inlineValue, nextIndex: index };
  }
  const next = argv[index + 1];
  if (next === undefined || (!allowDashPrefix && next.startsWith("-"))) {
    throw new Error(`Option '${flag}' requires a value.`);
  }
  return { value: next, nextIndex: index + 1 };
}

export function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  const result: ParsedCliArgs = {
    command: "help",
    positionals: [],
    passthroughArgs: [],
    scope: "project",
    mode: "link",
    profile: "core",
    runtime: "auto",
    staged: false,
    strict: false,
    withHooks: false,
    withMcp: false,
    fix: false,
    dryRun: false,
    json: false,
    help: false,
    version: false,
  };

  let commandSet = false;

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i] ?? "";

    if (token === "--") {
      result.passthroughArgs = argv.slice(i + 1);
      break;
    }

    if (token === "-h" || token === "--help") {
      result.help = true;
      continue;
    }
    if (token === "-v" || token === "--version") {
      result.version = true;
      continue;
    }
    if (token === "--dry-run") {
      result.dryRun = true;
      continue;
    }
    if (token === "--json") {
      result.json = true;
      continue;
    }
    if (token === "--staged") {
      result.staged = true;
      continue;
    }
    if (token === "--strict") {
      result.strict = true;
      continue;
    }
    if (token === "--with-hooks") {
      result.withHooks = true;
      continue;
    }
    if (token === "--with-mcp") {
      result.withMcp = true;
      continue;
    }
    if (token === "--fix") {
      result.fix = true;
      continue;
    }

    if (token.startsWith("-")) {
      const eqIdx = token.indexOf("=");
      const flag = eqIdx === -1 ? token : token.slice(0, eqIdx);
      const inlineValue = eqIdx === -1 ? undefined : token.slice(eqIdx + 1);

      if (flag === "--target") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        result.target = read.value;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--scope") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        if (read.value !== "project" && read.value !== "global") {
          throw new Error(`Invalid --scope '${read.value}'. Expected 'project' or 'global'.`);
        }
        result.scope = read.value;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--mode") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        if (read.value !== "link" && read.value !== "copy") {
          throw new Error(`Invalid --mode '${read.value}'. Expected 'link' or 'copy'.`);
        }
        result.mode = read.value;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--profile") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        if (read.value !== "core" && read.value !== "full") {
          throw new Error(`Invalid --profile '${read.value}'. Expected 'core' or 'full'.`);
        }
        result.profile = read.value;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--runtime") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        if (read.value !== "auto" && read.value !== "bun" && read.value !== "node") {
          throw new Error(
            `Invalid --runtime '${read.value}'. Expected 'auto', 'bun', or 'node'.`
          );
        }
        result.runtime = read.value;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--dest") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        result.dest = read.value;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--cwd") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        result.cwd = read.value;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--base") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        result.base = read.value;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--max-lines") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        const num = Number.parseInt(read.value, 10);
        if (!Number.isFinite(num) || num <= 0) {
          throw new Error(`Invalid --max-lines '${read.value}'. Expected a positive integer.`);
        }
        result.maxLines = num;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--only") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        result.only = read.value;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--category") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        result.category = read.value;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--adapter") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        result.adapter = read.value;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--input") {
        const read = readOptionValue(argv, i, flag, inlineValue, true);
        result.input = read.value;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--state-file") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        result.stateFile = read.value;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--line") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        result.line = read.value;
        i = read.nextIndex;
        continue;
      }

      if (flag === "--limit") {
        const read = readOptionValue(argv, i, flag, inlineValue);
        const num = Number.parseInt(read.value, 10);
        if (!Number.isFinite(num) || num <= 0) {
          throw new Error(`Invalid --limit '${read.value}'. Expected a positive integer.`);
        }
        result.limit = num;
        i = read.nextIndex;
        continue;
      }

      throw new Error(`Unknown option '${flag}'. Run 'bstack help' for usage.`);
    }

    if (!commandSet) {
      if (!VALID_COMMANDS.has(token as CliCommand)) {
        throw new Error(
          `Unknown command '${token}'. Available commands: validate, list, install, uninstall, doctor, init, repo-map, diff-brief, slop-scan, trace-fail, verify, stats, new, hook, git-why, worktree, impact, scope, eval-triggers, help.`
        );
      }
      result.command = token as CliCommand;
      commandSet = true;
      continue;
    }

    result.positionals.push(token);
  }

  return result;
}
