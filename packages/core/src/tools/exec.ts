import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export interface SubprocessResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  spawnError?: string;
}

const ANSI_RE = new RegExp(
  `${String.fromCharCode(0x1b)}\\[[0-9;?]*[ -/]*[@-~]`,
  "g"
);

export function stripAnsi(text: string): string {
  return text.replace(ANSI_RE, "");
}

function quoteCmdArg(arg: string): string {
  if (arg.length === 0) return '""';
  if (!/[\s"&|<>^()%!]/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '\\"')}"`;
}

function resolveWindowsBatchWrapper(command: string): string | null {
  if (process.platform !== "win32") return null;
  if (path.isAbsolute(command) || command.includes("\\") || command.includes("/")) {
    const lower = command.toLowerCase();
    return lower.endsWith(".cmd") || lower.endsWith(".bat") ? command : null;
  }

  const pathEnv = process.env["PATH"] ?? "";
  const dirs = pathEnv.split(";").filter((d) => d.length > 0);
  const exts = [".exe", ".com", ".cmd", ".bat"];

  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, `${command}${ext}`);
      if (fs.existsSync(candidate)) {
        if (ext === ".cmd" || ext === ".bat") {
          return candidate;
        }
        return null;
      }
    }
  }
  return null;
}

export function runSubprocess(
  command: string,
  args: readonly string[],
  options: { cwd: string; timeoutMs?: number }
): SubprocessResult {
  const start = Date.now();
  const batchTarget = resolveWindowsBatchWrapper(command);

  const batchLine = batchTarget
    ? `"${[quoteCmdArg(batchTarget), ...args.map(quoteCmdArg)].join(" ")}"`
    : null;

  const proc = batchLine
    ? spawnSync("cmd.exe", ["/d", "/s", "/c", batchLine], {
        cwd: options.cwd,
        encoding: "utf8",
        timeout: options.timeoutMs ?? 60_000,
        windowsVerbatimArguments: true,
        maxBuffer: 10 * 1024 * 1024,
      })
    : spawnSync(command, [...args], {
        cwd: options.cwd,
        encoding: "utf8",
        timeout: options.timeoutMs ?? 60_000,
        maxBuffer: 10 * 1024 * 1024,
      });

  const durationMs = Date.now() - start;
  if (proc.error) {
    return {
      exitCode: proc.status ?? 1,
      stdout: proc.stdout ?? "",
      stderr: proc.stderr ?? "",
      durationMs,
      spawnError: proc.error.message,
    };
  }

  return {
    exitCode: proc.status ?? 1,
    stdout: proc.stdout ?? "",
    stderr: proc.stderr ?? "",
    durationMs,
  };
}
