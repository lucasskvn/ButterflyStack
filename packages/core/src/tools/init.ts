import fs from "node:fs";
import path from "node:path";
import { buildDefaultProjectConfig } from "../config.ts";
import { upsertManagedBlock } from "../managed-block.ts";
import { loadManifest } from "../manifest.ts";
import { buildRepoMap } from "./repo-map.ts";

export interface InitFileAction {
  path: string;
  kind: "rules" | "progress" | "config";
  status: "created" | "updated" | "unchanged" | "skipped" | "planned" | "conflict";
  detail: string;
}

export interface InitWorkspaceResult {
  cwd: string;
  ok: boolean;
  dryRun: boolean;
  actions: InitFileAction[];
  detectedGates: string[];
  recommendedGate?: string;
}

function buildStarterProgressMarkdown(repoName: string): string {
  return [
    `# ${repoName} Progress`,
    "",
    "## Completed",
    "- Bootstrapped repository engineering rules and progress tracking with ButterflyStack.",
    "",
    "## Current / Next",
    "- Confirm a single verification gate command and begin the first atomic task.",
    "",
    "## Locked Architectural Decisions",
    "- Record non-obvious module invariants and design contracts here after each task.",
    "",
  ].join("\n");
}

function recommendGateHint(stacks: readonly string[], pkgManager: string | null): string {
  if (pkgManager === "bun") return "Add a `check` or `test` script in package.json (e.g., `bun test`).";
  if (pkgManager) return `Add a \`test\` or \`verify\` script in package.json (${pkgManager} run test).`;
  if (stacks.includes("go")) return "Use `go test ./...` or add a `Makefile` target `verify:`.";
  if (stacks.includes("rust")) return "Use `cargo test` or add a `just check` recipe.";
  if (stacks.includes("python")) return "Configure `pytest` in pyproject.toml or add `.butterfly/config.json` verify gates.";
  return "Define custom verification commands in `.butterfly/config.json` under `verify.gates`.";
}

function createStarterFile(
  filePath: string,
  kind: "progress" | "config",
  label: string,
  content: string,
  dryRun: boolean
): InitFileAction {
  if (fs.existsSync(filePath)) {
    return {
      path: filePath,
      kind,
      status: "skipped",
      detail: `Existing ${label} preserved`,
    };
  }
  if (dryRun) {
    return {
      path: filePath,
      kind,
      status: "planned",
      detail: `Would create ${label}`,
    };
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
  return {
    path: filePath,
    kind,
    status: "created",
    detail: `Created ${label}`,
  };
}

export function initWorkspace(options: {
  cwd: string;
  repoRoot: string;
  dryRun?: boolean;
}): InitWorkspaceResult {
  const absCwd = path.resolve(options.cwd);
  const absRoot = path.resolve(options.repoRoot);
  const dryRun = Boolean(options.dryRun);
  const manifest = loadManifest(absRoot);

  const core = fs.readFileSync(path.join(absRoot, manifest.principles.core), "utf8").trim();
  const safety = fs.readFileSync(path.join(absRoot, manifest.principles.safety), "utf8").trim();
  const rulesBody = `${core}\n\n${safety}\n`;

  const actions: InitFileAction[] = [];

  const agentsPath = path.join(absCwd, "AGENTS.md");
  const agentsExists = fs.existsSync(agentsPath);
  const existingAgents = agentsExists ? fs.readFileSync(agentsPath, "utf8") : null;
  try {
    const merged = upsertManagedBlock(existingAgents, rulesBody);
    if (!merged.changed) {
      actions.push({
        path: agentsPath,
        kind: "rules",
        status: "unchanged",
        detail: "AGENTS.md managed rules block already up to date",
      });
    } else if (dryRun) {
      actions.push({
        path: agentsPath,
        kind: "rules",
        status: "planned",
        detail: agentsExists ? "Would update managed rules block in AGENTS.md" : "Would create AGENTS.md",
      });
    } else {
      fs.mkdirSync(path.dirname(agentsPath), { recursive: true });
      fs.writeFileSync(agentsPath, merged.content, "utf8");
      actions.push({
        path: agentsPath,
        kind: "rules",
        status: merged.action === "create" ? "created" : "updated",
        detail: agentsExists ? "Updated managed rules block in AGENTS.md" : "Created AGENTS.md with managed block",
      });
    }
  } catch (err) {
    actions.push({
      path: agentsPath,
      kind: "rules",
      status: "conflict",
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  const repoMap = buildRepoMap(absCwd);
  actions.push(
    createStarterFile(
      path.join(absCwd, "PROGRESS.md"),
      "progress",
      "PROGRESS.md starter file",
      buildStarterProgressMarkdown(repoMap.name),
      dryRun
    )
  );
  const starterConfig = buildDefaultProjectConfig(manifest);
  actions.push(
    createStarterFile(
      path.join(absCwd, ".butterfly", "config.json"),
      "config",
      ".butterfly/config.json unified stack config",
      `${JSON.stringify(starterConfig, null, 2)}\n`,
      dryRun
    )
  );

  const detectedGates = repoMap.gates.map((g) => `${g.gate}: ${g.command.join(" ")}`);
  const recommendedGate =
    detectedGates.length === 0 ? recommendGateHint(repoMap.stacks, repoMap.packageManager) : undefined;

  return {
    cwd: absCwd,
    ok: actions.every((a) => a.status !== "conflict"),
    dryRun,
    actions,
    detectedGates,
    recommendedGate,
  };
}
