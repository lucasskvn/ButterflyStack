import fs from "node:fs";
import path from "node:path";
import { loadProjectConfig } from "../config.ts";
import type { VerifyGateName } from "../config.ts";
import { isExecutableOnPath } from "../runtime.ts";
import { runSubprocess } from "./exec.ts";

export interface RepoGitInfo {
  isGitRepo: boolean;
  branch: string | null;
  headSha: string | null;
  dirtyCount: number;
  untrackedCount: number;
}

export interface RepoGateCandidate {
  gate: VerifyGateName;
  command: string[];
  source: string;
}

export interface RepoMapResult {
  cwd: string;
  name: string;
  git: RepoGitInfo;
  stacks: string[];
  packageManager: "bun" | "pnpm" | "npm" | "yarn" | null;
  scripts: Record<string, string>;
  gates: RepoGateCandidate[];
  topEntries: string[];
  entryPoints: string[];
}

const IGNORED_TOP_ENTRIES = new Set([
  ".git",
  "node_modules",
  "dist",
  ".next",
  "target",
  "__pycache__",
  ".venv",
  ".butterfly-tmp",
]);

function detectGitInfo(cwd: string): RepoGitInfo {
  const inside = runSubprocess("git", ["rev-parse", "--is-inside-work-tree"], { cwd });
  if (inside.exitCode !== 0 || inside.stdout.trim() !== "true") {
    return {
      isGitRepo: false,
      branch: null,
      headSha: null,
      dirtyCount: 0,
      untrackedCount: 0,
    };
  }

  const branchRes = runSubprocess("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd });
  const shaRes = runSubprocess("git", ["rev-parse", "--short", "HEAD"], { cwd });
  const statusRes = runSubprocess("git", ["status", "--porcelain"], { cwd });

  let dirtyCount = 0;
  let untrackedCount = 0;
  if (statusRes.exitCode === 0) {
    for (const line of statusRes.stdout.split(/\r?\n/)) {
      if (line.length === 0) continue;
      if (line.startsWith("??")) {
        untrackedCount++;
      } else {
        dirtyCount++;
      }
    }
  }

  return {
    isGitRepo: true,
    branch: branchRes.exitCode === 0 ? branchRes.stdout.trim() : null,
    headSha: shaRes.exitCode === 0 ? shaRes.stdout.trim() : null,
    dirtyCount,
    untrackedCount,
  };
}

function detectPackageManager(
  cwd: string,
  scripts: Record<string, string>
): "bun" | "pnpm" | "npm" | "yarn" | null {
  if (fs.existsSync(path.join(cwd, "bun.lock")) || fs.existsSync(path.join(cwd, "bun.lockb"))) {
    return "bun";
  }
  if (fs.existsSync(path.join(cwd, "pnpm-lock.yaml"))) return "pnpm";
  if (fs.existsSync(path.join(cwd, "yarn.lock"))) return "yarn";
  if (fs.existsSync(path.join(cwd, "package-lock.json"))) return "npm";

  const scriptText = Object.values(scripts).join(" ");
  if (/\bbun\b/.test(scriptText)) return "bun";
  if (fs.existsSync(path.join(cwd, "package.json"))) {
    if (!isExecutableOnPath("npm") && isExecutableOnPath("bun")) {
      return "bun";
    }
    return "npm";
  }
  return null;
}

export function buildRepoMap(cwd: string): RepoMapResult {
  const absCwd = path.resolve(cwd);
  const git = detectGitInfo(absCwd);
  const stacks: string[] = [];
  let repoName = path.basename(absCwd);
  let scripts: Record<string, string> = {};

  const pkgPath = path.join(absCwd, "package.json");
  if (fs.existsSync(pkgPath)) {
    stacks.push("node/js");
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as {
        name?: string;
        scripts?: Record<string, string>;
      };
      if (typeof pkg.name === "string" && pkg.name.length > 0) {
        repoName = pkg.name;
      }
      if (pkg.scripts && typeof pkg.scripts === "object") {
        scripts = pkg.scripts;
      }
    } catch {
      // ignore malformed package.json here
    }
  }

  if (fs.existsSync(path.join(absCwd, "tsconfig.json"))) {
    stacks.push("typescript");
  }
  if (
    fs.existsSync(path.join(absCwd, "bun.lock")) ||
    fs.existsSync(path.join(absCwd, "bun.lockb")) ||
    /\bbun\b/.test(Object.values(scripts).join(" "))
  ) {
    stacks.push("bun");
  }
  if (
    fs.existsSync(path.join(absCwd, "pyproject.toml")) ||
    fs.existsSync(path.join(absCwd, "requirements.txt"))
  ) {
    stacks.push("python");
  }
  if (fs.existsSync(path.join(absCwd, "go.mod"))) {
    stacks.push("go");
  }
  if (fs.existsSync(path.join(absCwd, "Cargo.toml"))) {
    stacks.push("rust");
  }
  if (fs.existsSync(path.join(absCwd, "Makefile"))) {
    stacks.push("make");
  }

  const packageManager = detectPackageManager(absCwd, scripts);
  const gates: RepoGateCandidate[] = [];

  if (packageManager) {
    const gateNames = ["validate", "typecheck", "lint", "test", "build"] as const;
    for (const gate of gateNames) {
      if (typeof scripts[gate] === "string" && scripts[gate].trim().length > 0) {
        const cmd =
          packageManager === "bun"
            ? ["bun", "run", gate]
            : packageManager === "pnpm"
              ? ["pnpm", "run", gate]
              : packageManager === "yarn"
                ? ["yarn", gate]
                : ["npm", "run", gate];
        gates.push({ gate, command: cmd, source: `package.json#scripts.${gate}` });
      }
    }
  } else {
    if (stacks.includes("go")) {
      gates.push({ gate: "test", command: ["go", "test", "./..."], source: "go.mod" });
    }
    if (stacks.includes("rust")) {
      gates.push({ gate: "test", command: ["cargo", "test"], source: "Cargo.toml" });
    }
    if (stacks.includes("python")) {
      gates.push({ gate: "test", command: ["pytest"], source: "pyproject.toml" });
    }
  }

  const projectConfig = loadProjectConfig(absCwd);
  if (projectConfig.verify?.gates) {
    for (const custom of projectConfig.verify.gates) {
      const idx = gates.findIndex((g) => g.gate === custom.gate);
      const entry: RepoGateCandidate = {
        gate: custom.gate,
        command: [...custom.command],
        source: ".butterfly/config.json",
      };
      if (idx >= 0) {
        gates[idx] = entry;
      } else {
        gates.push(entry);
      }
    }
  }

  const topEntries: string[] = [];
  if (fs.existsSync(absCwd)) {
    for (const entry of fs.readdirSync(absCwd, { withFileTypes: true })) {
      if (IGNORED_TOP_ENTRIES.has(entry.name)) continue;
      topEntries.push(entry.isDirectory() ? `${entry.name}/` : entry.name);
    }
    topEntries.sort();
  }

  const candidateEntryPoints = [
    "butterfly.manifest.json",
    "package.json",
    "tsconfig.json",
    "README.md",
    "src/index.ts",
    "src/main.ts",
    "packages/cli/src/index.ts",
    "main.go",
    "Cargo.toml",
    "pyproject.toml",
  ];
  const entryPoints = candidateEntryPoints.filter((rel) => fs.existsSync(path.join(absCwd, rel)));

  return {
    cwd: absCwd,
    name: repoName,
    git,
    stacks: [...new Set(stacks)],
    packageManager,
    scripts,
    gates,
    topEntries,
    entryPoints,
  };
}
