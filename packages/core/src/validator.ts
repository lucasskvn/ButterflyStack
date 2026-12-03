import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter } from "./frontmatter.ts";
import { loadManifest } from "./manifest.ts";
import { VALID_AGENT_MODEL_TIERS } from "./types.ts";
import type {
  AgentModelTier,
  ButterflyManifest,
  HooksRegistry,
  ValidationIssue,
  ValidationResult,
} from "./types.ts";

const VALID_AGENT_MODEL_TIER_SET = new Set<string>(VALID_AGENT_MODEL_TIERS);

const KEBAB_CASE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PORTABLE_SKILL_KEYS = new Set([
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
]);

const REQUIRED_SKILL_HEADING_PREFIXES = [
  "When to Use",
  "Non-Negotiable Rules",
  "Workflow",
  "Verification",
];

function stripCodeFences(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const kept: string[] = [];
  let inFence = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (!inFence) {
      kept.push(line);
    }
  }
  return kept.join("\n");
}

function extractRelativeLinks(markdown: string): string[] {
  const withoutFences = stripCodeFences(markdown);
  // Strip inline code spans so examples like `[text](path)` inside backticks are ignored.
  const withoutInlineCode = withoutFences.replace(/`[^`\n]+`/g, "");
  const targets: string[] = [];
  const linkRe = /!?\[[^\]]*\]\(([^)]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = linkRe.exec(withoutInlineCode)) !== null) {
    const rawTarget = (match[1] ?? "").trim().replace(/^<|>$/g, "");
    if (!rawTarget) continue;
    const withoutTitle = rawTarget.split(/\s+/)[0] ?? "";
    if (!withoutTitle) continue;
    if (
      withoutTitle.startsWith("http://") ||
      withoutTitle.startsWith("https://") ||
      withoutTitle.startsWith("mailto:") ||
      withoutTitle.startsWith("file://") ||
      withoutTitle.startsWith("#")
    ) {
      continue;
    }
    const pathPart = withoutTitle.split("#")[0] ?? "";
    if (pathPart.length > 0) {
      targets.push(pathPart);
    }
  }
  return targets;
}

function extractH2Headings(markdown: string): string[] {
  const withoutFences = stripCodeFences(markdown);
  const headings: string[] = [];
  for (const line of withoutFences.split("\n")) {
    const match = /^##\s+(.+)$/.exec(line.trim());
    if (match && match[1]) {
      headings.push(match[1].trim());
    }
  }
  return headings;
}

function validateRelativeLinks(
  markdown: string,
  filePath: string,
  relFile: string,
  issues: ValidationIssue[]
): void {
  const dir = path.dirname(filePath);
  for (const target of extractRelativeLinks(markdown)) {
    const resolved = path.resolve(dir, target);
    if (!fs.existsSync(resolved)) {
      issues.push({
        severity: "error",
        code: "BROKEN_RELATIVE_LINK",
        file: relFile,
        message: `Relative link '${target}' does not resolve to an existing file.`,
      });
    }
  }
}

export function validateRepository(repoRoot: string): ValidationResult {
  const issues: ValidationIssue[] = [];
  let manifest: ButterflyManifest;

  try {
    manifest = loadManifest(repoRoot);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    issues.push({
      severity: "error",
      code: "MANIFEST_INVALID",
      file: "butterfly.manifest.json",
      message: msg,
    });
    return {
      ok: false,
      errors: issues,
      warnings: [],
      stats: {
        corePrinciplesBytes: 0,
        corePrinciplesMaxBytes: 0,
        skillsChecked: 0,
        agentsChecked: 0,
        hooksChecked: 0,
      },
    };
  }

  // 1. Check required manifest-referenced files
  const logoPath = path.join(repoRoot, manifest.logo);
  if (!fs.existsSync(logoPath)) {
    issues.push({
      severity: "error",
      code: "MISSING_LOGO",
      file: manifest.logo,
      message: `Logo asset '${manifest.logo}' does not exist.`,
    });
  }

  const corePath = path.join(repoRoot, manifest.principles.core);
  let corePrinciplesBytes = 0;
  if (!fs.existsSync(corePath)) {
    issues.push({
      severity: "error",
      code: "MISSING_CORE_PRINCIPLES",
      file: manifest.principles.core,
      message: `Core principles file '${manifest.principles.core}' is missing.`,
    });
  } else {
    const rawCore = fs.readFileSync(corePath, "utf8");
    corePrinciplesBytes = Buffer.byteLength(rawCore.replace(/\r\n/g, "\n"), "utf8");
    const parsedCore = parseFrontmatter(rawCore);
    if (parsedCore.hasFrontmatter) {
      issues.push({
        severity: "error",
        code: "CORE_PRINCIPLES_FRONTMATTER",
        file: manifest.principles.core,
        message: "Core principles must be plain markdown without YAML frontmatter.",
      });
    }
    if (corePrinciplesBytes > manifest.budgets.corePrinciplesMaxBytes) {
      issues.push({
        severity: "error",
        code: "CORE_PRINCIPLES_BUDGET",
        file: manifest.principles.core,
        message: `Core principles exceed byte budget (${corePrinciplesBytes} > ${manifest.budgets.corePrinciplesMaxBytes} bytes).`,
      });
    }
    validateRelativeLinks(rawCore, corePath, manifest.principles.core, issues);
  }

  const safetyPath = path.join(repoRoot, manifest.principles.safety);
  if (!fs.existsSync(safetyPath)) {
    issues.push({
      severity: "error",
      code: "MISSING_SAFETY_PRINCIPLES",
      file: manifest.principles.safety,
      message: `Safety principles file '${manifest.principles.safety}' is missing.`,
    });
  } else {
    const rawSafety = fs.readFileSync(safetyPath, "utf8");
    const parsedSafety = parseFrontmatter(rawSafety);
    if (parsedSafety.hasFrontmatter) {
      issues.push({
        severity: "error",
        code: "SAFETY_PRINCIPLES_FRONTMATTER",
        file: manifest.principles.safety,
        message: "Safety principles must be plain markdown without YAML frontmatter.",
      });
    }
    validateRelativeLinks(rawSafety, safetyPath, manifest.principles.safety, issues);
  }

  // 2. Validate skills registry & disk parity
  const skillsRoot = path.join(repoRoot, "skills");
  const registeredSkillDirs = new Set(
    manifest.skills.map((s) => path.resolve(repoRoot, s.path))
  );
  if (fs.existsSync(skillsRoot)) {
    for (const entry of fs.readdirSync(skillsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const absDir = path.join(skillsRoot, entry.name);
      if (!registeredSkillDirs.has(absDir)) {
        issues.push({
          severity: "error",
          code: "UNREGISTERED_SKILL_DIR",
          file: path.posix.join("skills", entry.name),
          message: `Skill directory 'skills/${entry.name}' is not registered in butterfly.manifest.json.`,
        });
      }
    }
  }

  const seenSkillNames = new Set<string>();
  let skillsChecked = 0;

  for (const skill of manifest.skills) {
    skillsChecked++;
    const skillDir = path.resolve(repoRoot, skill.path);
    const folderName = path.basename(skillDir);
    const skillMdRel = path.posix.join(skill.path.replace(/\\/g, "/"), "SKILL.md");
    const skillMdPath = path.join(skillDir, "SKILL.md");

    if (!fs.existsSync(skillMdPath)) {
      issues.push({
        severity: "error",
        code: "MISSING_SKILL_MD",
        file: skillMdRel,
        message: `Skill '${skill.name}' is missing SKILL.md at '${skillMdRel}'.`,
      });
      continue;
    }

    const rawSkill = fs.readFileSync(skillMdPath, "utf8");
    const parsed = parseFrontmatter(rawSkill);

    if (!parsed.hasFrontmatter) {
      issues.push({
        severity: "error",
        code: "MISSING_FRONTMATTER",
        file: skillMdRel,
        message: "SKILL.md must begin with YAML frontmatter.",
      });
      continue;
    }

    for (const err of parsed.errors) {
      issues.push({
        severity: "error",
        code: "FRONTMATTER_PARSE_ERROR",
        file: skillMdRel,
        message: err,
      });
    }

    for (const key of Object.keys(parsed.data)) {
      if (key === "allowed-tools") {
        issues.push({
          severity: "warning",
          code: "NON_PORTABLE_FRONTMATTER_KEY",
          file: skillMdRel,
          message: "Frontmatter key 'allowed-tools' is experimental and may be ignored by some agents.",
        });
      } else if (!PORTABLE_SKILL_KEYS.has(key)) {
        issues.push({
          severity: "error",
          code: "UNKNOWN_FRONTMATTER_KEY",
          file: skillMdRel,
          message: `Unknown or non-portable SKILL.md frontmatter key '${key}'.`,
        });
      }
    }

    const fmName = parsed.data["name"];
    if (typeof fmName !== "string" || fmName.trim().length === 0) {
      issues.push({
        severity: "error",
        code: "SKILL_NAME_MISSING",
        file: skillMdRel,
        message: "SKILL.md frontmatter 'name' must be a non-empty string.",
      });
    } else {
      if (!KEBAB_CASE_RE.test(fmName)) {
        issues.push({
          severity: "error",
          code: "SKILL_NAME_FORMAT",
          file: skillMdRel,
          message: `Skill name '${fmName}' must be lowercase kebab-case matching ${KEBAB_CASE_RE.source}.`,
        });
      }
      if (fmName.length > manifest.budgets.skillNameMaxChars) {
        issues.push({
          severity: "error",
          code: "SKILL_NAME_LENGTH",
          file: skillMdRel,
          message: `Skill name '${fmName}' exceeds ${manifest.budgets.skillNameMaxChars} characters.`,
        });
      }
      if (fmName !== folderName || fmName !== skill.name) {
        issues.push({
          severity: "error",
          code: "SKILL_NAME_MISMATCH",
          file: skillMdRel,
          message: `Skill frontmatter name '${fmName}', folder '${folderName}', and manifest name '${skill.name}' must match.`,
        });
      }
      if (seenSkillNames.has(fmName)) {
        issues.push({
          severity: "error",
          code: "DUPLICATE_SKILL_NAME",
          file: skillMdRel,
          message: `Duplicate skill name '${fmName}'.`,
        });
      }
      seenSkillNames.add(fmName);
    }

    const fmDesc = parsed.data["description"];
    if (typeof fmDesc !== "string" || fmDesc.trim().length === 0) {
      issues.push({
        severity: "error",
        code: "SKILL_DESCRIPTION_MISSING",
        file: skillMdRel,
        message: "SKILL.md frontmatter 'description' must be a non-empty string.",
      });
    } else if (fmDesc.length > manifest.budgets.skillDescriptionMaxChars) {
      issues.push({
        severity: "error",
        code: "SKILL_DESCRIPTION_LENGTH",
        file: skillMdRel,
        message: `Skill description exceeds ${manifest.budgets.skillDescriptionMaxChars} characters (${fmDesc.length}).`,
      });
    }

    const bodyLineCount = parsed.body.replace(/\r\n/g, "\n").split("\n").length;
    if (bodyLineCount > manifest.budgets.skillMaxLines) {
      issues.push({
        severity: "error",
        code: "SKILL_BODY_LINE_BUDGET",
        file: skillMdRel,
        message: `SKILL.md body has ${bodyLineCount} lines (budget: <= ${manifest.budgets.skillMaxLines}). Move details to playbooks/ or references/.`,
      });
    }

    const headings = extractH2Headings(parsed.body);
    for (const prefix of REQUIRED_SKILL_HEADING_PREFIXES) {
      const found = headings.some((h) => h.toLowerCase().startsWith(prefix.toLowerCase()));
      if (!found) {
        issues.push({
          severity: "error",
          code: "SKILL_MISSING_SECTION",
          file: skillMdRel,
          message: `SKILL.md is missing required '## ${prefix}...' section heading.`,
        });
      }
    }

    validateRelativeLinks(parsed.body, skillMdPath, skillMdRel, issues);
  }

  // 3. Validate agents registry & disk parity
  const agentsRoot = path.join(repoRoot, "agents");
  const registeredAgentFiles = new Set(
    manifest.agents.map((a) => path.resolve(repoRoot, a.path))
  );
  if (fs.existsSync(agentsRoot)) {
    for (const entry of fs.readdirSync(agentsRoot, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
      const absFile = path.join(agentsRoot, entry.name);
      if (!registeredAgentFiles.has(absFile)) {
        issues.push({
          severity: "error",
          code: "UNREGISTERED_AGENT_FILE",
          file: path.posix.join("agents", entry.name),
          message: `Agent file 'agents/${entry.name}' is not registered in butterfly.manifest.json.`,
        });
      }
    }
  }

  let agentsChecked = 0;
  for (const agent of manifest.agents) {
    agentsChecked++;
    const relPath = agent.path.replace(/\\/g, "/");
    const absPath = path.resolve(repoRoot, agent.path);
    if (!fs.existsSync(absPath)) {
      issues.push({
        severity: "error",
        code: "MISSING_AGENT_FILE",
        file: relPath,
        message: `Agent '${agent.name}' file '${relPath}' does not exist.`,
      });
      continue;
    }

    const rawAgent = fs.readFileSync(absPath, "utf8");
    const parsed = parseFrontmatter(rawAgent);
    if (!parsed.hasFrontmatter) {
      issues.push({
        severity: "error",
        code: "AGENT_MISSING_FRONTMATTER",
        file: relPath,
        message: "Agent definition must start with YAML frontmatter.",
      });
      continue;
    }
    for (const err of parsed.errors) {
      issues.push({
        severity: "error",
        code: "AGENT_FRONTMATTER_ERROR",
        file: relPath,
        message: err,
      });
    }

    const stem = path.basename(absPath, ".md");
    const fmName = parsed.data["name"];
    if (typeof fmName !== "string" || fmName !== stem || fmName !== agent.name) {
      issues.push({
        severity: "error",
        code: "AGENT_NAME_MISMATCH",
        file: relPath,
        message: `Agent frontmatter name '${String(fmName ?? "")}', file stem '${stem}', and manifest name '${agent.name}' must match.`,
      });
    }

    const fmDesc = parsed.data["description"];
    if (typeof fmDesc !== "string" || fmDesc.trim().length === 0) {
      issues.push({
        severity: "error",
        code: "AGENT_DESCRIPTION_MISSING",
        file: relPath,
        message: "Agent frontmatter 'description' must be a non-empty string.",
      });
    }

    const fmTier = parsed.data["modelTier"];
    const manifestTier = agent.modelTier;
    const validFmTier = typeof fmTier === "string" && VALID_AGENT_MODEL_TIER_SET.has(fmTier);
    const validManifestTier =
      typeof manifestTier === "string" && VALID_AGENT_MODEL_TIER_SET.has(manifestTier);

    if (manifestTier !== undefined && !validManifestTier) {
      issues.push({
        severity: "error",
        code: "AGENT_MODEL_TIER_INVALID",
        file: "butterfly.manifest.json",
        message: `Agent '${agent.name}' manifest modelTier '${String(manifestTier)}' must be one of: ${VALID_AGENT_MODEL_TIERS.join(", ")}.`,
      });
    }
    if (fmTier !== undefined && !validFmTier) {
      issues.push({
        severity: "error",
        code: "AGENT_MODEL_TIER_INVALID",
        file: relPath,
        message: `Agent frontmatter 'modelTier' '${String(fmTier)}' must be one of: ${VALID_AGENT_MODEL_TIERS.join(", ")}.`,
      });
    }
    if (validFmTier && validManifestTier && fmTier !== manifestTier) {
      issues.push({
        severity: "error",
        code: "AGENT_MODEL_TIER_MISMATCH",
        file: relPath,
        message: `Agent frontmatter modelTier '${String(fmTier)}' must match manifest modelTier '${String(manifestTier)}'.`,
      });
    }

    validateRelativeLinks(parsed.body, absPath, relPath, issues);
  }

  // 4. Validate hooks registry
  let hooksChecked = 0;
  const hooksPath = path.resolve(repoRoot, manifest.hooksFile);
  if (!fs.existsSync(hooksPath)) {
    issues.push({
      severity: "error",
      code: "MISSING_HOOKS_FILE",
      file: manifest.hooksFile,
      message: `Hooks registry '${manifest.hooksFile}' does not exist.`,
    });
  } else {
    try {
      const parsedHooks = JSON.parse(fs.readFileSync(hooksPath, "utf8")) as Partial<HooksRegistry>;
      if (parsedHooks.schemaVersion !== 1 || !Array.isArray(parsedHooks.hooks)) {
        issues.push({
          severity: "error",
          code: "INVALID_HOOKS_REGISTRY",
          file: manifest.hooksFile,
          message: "Hooks registry must have 'schemaVersion': 1 and an array 'hooks'.",
        });
      } else {
        hooksChecked = parsedHooks.hooks.length;
      }
    } catch (err) {
      issues.push({
        severity: "error",
        code: "HOOKS_JSON_PARSE_ERROR",
        file: manifest.hooksFile,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      corePrinciplesBytes,
      corePrinciplesMaxBytes: manifest.budgets.corePrinciplesMaxBytes,
      skillsChecked,
      agentsChecked,
      hooksChecked,
    },
  };
}
