import fs from "node:fs";
import path from "node:path";
import { MANIFEST_FILENAME, loadManifest } from "../manifest.ts";

const KEBAB_CASE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface ScaffoldResult {
  kind: "skill" | "agent";
  name: string;
  dryRun: boolean;
  filesCreated: string[];
  manifestUpdated: boolean;
}

function assertValidKebabName(name: string): void {
  if (!KEBAB_CASE_RE.test(name) || name.length > 64) {
    throw new Error(
      `Invalid name '${name}'. Expected lowercase kebab-case (1-64 chars, e.g., 'my-skill').`
    );
  }
}

function toTitleCase(kebab: string): string {
  return kebab
    .split("-")
    .map((part) => (part[0] ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

export function scaffoldSkill(
  repoRoot: string,
  options: { name: string; category?: string; dryRun?: boolean }
): ScaffoldResult {
  const absRoot = path.resolve(repoRoot);
  assertValidKebabName(options.name);
  const manifest = loadManifest(absRoot);

  if (manifest.skills.some((s) => s.name === options.name)) {
    throw new Error(`Skill '${options.name}' is already registered in ${MANIFEST_FILENAME}.`);
  }

  const skillDir = path.join(absRoot, "skills", options.name);
  if (fs.existsSync(skillDir)) {
    throw new Error(`Skill directory already exists: ${skillDir}`);
  }

  const category = options.category?.trim() || "workflow";
  const title = toTitleCase(options.name);
  const skillMdPath = path.join(skillDir, "SKILL.md");
  const checklistPath = path.join(skillDir, "references", "checklist.md");

  const skillMdContent = [
    "---",
    `name: ${options.name}`,
    "description: >-",
    `  Executes the ${title} workflow with explicit pre-checks and verifiable outcomes. Use when a task specifically calls for ${options.name}.`,
    "license: MIT",
    "metadata:",
    '  version: "0.1.0"',
    `  category: ${category}`,
    "---",
    "",
    `# ${title}`,
    "",
    `Guide the agent through ${title} without guessing or skipping verification.`,
    "",
    "## When to Use / When Not to Use",
    "",
    "- **Use when:**",
    `  - Performing tasks matched to ${options.name}.`,
    "- **Do not use when:**",
    "  - A narrower or read-only skill is a better fit.",
    "",
    "## Non-Negotiable Rules",
    "",
    "1. **Read before changing.** Inspect impacted files and callers before editing.",
    "2. **Stay within scope.** Avoid unrelated changes outside the active task.",
    "3. **Verify after the final edit.** Run real checks and report exact results.",
    "",
    "## Workflow",
    "",
    "### Step 1: Orient",
    `Review [checklist.md](./references/checklist.md) and inspect relevant entry points.`,
    "",
    "### Step 2: Execute",
    "Apply the minimal set of changes needed in verifiable checkpoints.",
    "",
    "### Step 3: Verify",
    "Run the relevant automated checks and confirm expected behavior.",
    "",
    "## Verification / Done Criteria",
    "",
    "- [ ] Preconditions and impacted files were checked.",
    "- [ ] Required tests or commands passed after the final edit.",
    "",
    "## Playbooks & References",
    "",
    `- [checklist.md](./references/checklist.md) — Reference checklist for ${options.name}.`,
    "",
  ].join("\n");

  const checklistContent = [
    `# ${title} Checklist`,
    "",
    "- [ ] Inputs and constraints verified.",
    "- [ ] Minimal changes applied.",
    "- [ ] Verification commands executed and observed.",
    "",
  ].join("\n");

  const dryRun = Boolean(options.dryRun);
  if (!dryRun) {
    fs.mkdirSync(path.dirname(checklistPath), { recursive: true });
    fs.writeFileSync(skillMdPath, skillMdContent, "utf8");
    fs.writeFileSync(checklistPath, checklistContent, "utf8");

    const updatedManifest = {
      ...manifest,
      skills: [
        ...manifest.skills,
        {
          name: options.name,
          path: `skills/${options.name}`,
          category,
          profiles: ["core", "full"],
        },
      ],
    };
    fs.writeFileSync(
      path.join(absRoot, MANIFEST_FILENAME),
      `${JSON.stringify(updatedManifest, null, 2)}\n`,
      "utf8"
    );
  }

  return {
    kind: "skill",
    name: options.name,
    dryRun,
    filesCreated: [skillMdPath, checklistPath],
    manifestUpdated: !dryRun,
  };
}

export function scaffoldAgent(
  repoRoot: string,
  options: { name: string; dryRun?: boolean }
): ScaffoldResult {
  const absRoot = path.resolve(repoRoot);
  assertValidKebabName(options.name);
  const manifest = loadManifest(absRoot);

  if (manifest.agents.some((a) => a.name === options.name)) {
    throw new Error(`Agent '${options.name}' is already registered in ${MANIFEST_FILENAME}.`);
  }

  const agentPath = path.join(absRoot, "agents", `${options.name}.md`);
  if (fs.existsSync(agentPath)) {
    throw new Error(`Agent file already exists: ${agentPath}`);
  }

  const title = toTitleCase(options.name);
  const agentContent = [
    "---",
    `name: ${options.name}`,
    "description: >-",
    `  Specialized ${title} subagent persona for focused, verifiable engineering analysis.`,
    "mode: read-only",
    "modelTier: balanced",
    "---",
    "",
    `# ${title} Agent`,
    "",
    "Perform your assigned role with grounded file/line evidence and concise reporting.",
    "",
    "## Rules",
    "",
    "1. **Cite observed evidence.** Include exact file paths, symbols, and command outputs.",
    "2. **State unknowns explicitly.** Never extrapolate unverified details.",
    "",
  ].join("\n");

  const dryRun = Boolean(options.dryRun);
  if (!dryRun) {
    fs.mkdirSync(path.dirname(agentPath), { recursive: true });
    fs.writeFileSync(agentPath, agentContent, "utf8");

    const updatedManifest = {
      ...manifest,
      agents: [
        ...manifest.agents,
        {
          name: options.name,
          path: `agents/${options.name}.md`,
          profiles: ["core", "full"],
          modelTier: "balanced",
        },
      ],
    };
    fs.writeFileSync(
      path.join(absRoot, MANIFEST_FILENAME),
      `${JSON.stringify(updatedManifest, null, 2)}\n`,
      "utf8"
    );
  }

  return {
    kind: "agent",
    name: options.name,
    dryRun,
    filesCreated: [agentPath],
    manifestUpdated: !dryRun,
  };
}
