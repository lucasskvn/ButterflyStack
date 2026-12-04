#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectCurrentRuntime, isExecutableOnPath } from "../packages/core/src/index.ts";

const EVALS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(EVALS_DIR, "..");

function collectTestFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTestFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".test.ts")) {
      files.push(path.relative(REPO_ROOT, full));
    }
  }
  return files.sort();
}

const runtime = detectCurrentRuntime();
const passthrough = process.argv.slice(2);
const hasExplicitTargets = passthrough.some((arg) => !arg.startsWith("-"));

const executable =
  runtime === "bun" &&
  path.basename(process.execPath).toLowerCase().startsWith("node") &&
  isExecutableOnPath("bun")
    ? "bun"
    : process.execPath;

const args =
  runtime === "bun"
    ? ["test", "--timeout", "30000", ...passthrough]
    : hasExplicitTargets
      ? ["--test", ...passthrough]
      : ["--test", ...collectTestFiles(EVALS_DIR), ...passthrough];

const proc = spawnSync(executable, args, {
  cwd: REPO_ROOT,
  stdio: "inherit",
});

if (proc.error) {
  console.error(`[FAIL] Failed to launch test runner (${runtime}): ${proc.error.message}`);
  process.exitCode = 1;
} else {
  process.exitCode = proc.status ?? 1;
}
