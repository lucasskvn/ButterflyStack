import { afterEach, describe, expect, test } from "../test-kit.ts";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadManifest, parseFrontmatter, validateRepository } from "../../packages/core/src/index.ts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tempDirs: string[] = [];

function createTempFixtureRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bstack-val-"));
  tempDirs.push(dir);
  fs.cpSync(path.join(REPO_ROOT, "butterfly.manifest.json"), path.join(dir, "butterfly.manifest.json"));
  fs.cpSync(path.join(REPO_ROOT, "assets"), path.join(dir, "assets"), { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, "principles"), path.join(dir, "principles"), { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, "skills"), path.join(dir, "skills"), { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, "agents"), path.join(dir, "agents"), { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, "hooks"), path.join(dir, "hooks"), { recursive: true });
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
});

describe("parseFrontmatter", () => {
  test("parses LF and CRLF frontmatter with folded scalars and nested metadata", () => {
    const md = [
      "---",
      "name: demo-skill",
      "description: >-",
      "  Line one of description",
      "  and line two.",
      "license: 'MIT'",
      "metadata:",
      '  version: "0.1.0"',
      "  category: testing",
      "---",
      "",
      "# Heading",
    ].join("\r\n");

    const parsed = parseFrontmatter(md);
    expect(parsed.hasFrontmatter).toBe(true);
    expect(parsed.errors).toEqual([]);
    expect(parsed.data["name"]).toBe("demo-skill");
    expect(parsed.data["description"]).toBe("Line one of description and line two.");
    expect(parsed.data["license"]).toBe("MIT");
    expect(parsed.data["metadata"]).toEqual({ version: "0.1.0", category: "testing" });
    expect(parsed.body).toContain("# Heading");
  });

  test("parses literal block scalars and detects unclosed frontmatter", () => {
    const literalMd = ["---", "name: lit", "notes: |-", "  line A", "  line B", "---", "Body"].join("\n");
    const parsed = parseFrontmatter(literalMd);
    expect(parsed.errors).toEqual([]);
    expect(parsed.data["notes"]).toBe("line A\nline B");

    const unclosed = parseFrontmatter("---\nname: broken\n# no closing fence");
    expect(unclosed.hasFrontmatter).toBe(true);
    expect(unclosed.errors.length).toBeGreaterThan(0);
  });
});

describe("validateRepository", () => {
  test("live ButterflyStack repository passes with 0 errors and 0 warnings", () => {
    const result = validateRepository(REPO_ROOT);
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.stats.corePrinciplesBytes).toBeLessThanOrEqual(
      result.stats.corePrinciplesMaxBytes
    );
    expect(result.stats.skillsChecked).toBeGreaterThanOrEqual(1);
    expect(result.stats.agentsChecked).toBeGreaterThanOrEqual(1);
  });

  test("fails when core principles exceed manifest byte budget", () => {
    const dir = createTempFixtureRepo();
    const maxBytes = loadManifest(dir).budgets.corePrinciplesMaxBytes;
    fs.writeFileSync(path.join(dir, "principles/core.md"), "x".repeat(maxBytes + 50), "utf8");
    const res = validateRepository(dir);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.code === "CORE_PRINCIPLES_BUDGET")).toBe(true);
  });

  test("fails when core principles include YAML frontmatter", () => {
    const dir = createTempFixtureRepo();
    fs.writeFileSync(
      path.join(dir, "principles/core.md"),
      "---\ntitle: nope\n---\n\n# Core\n",
      "utf8"
    );
    const res = validateRepository(dir);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.code === "CORE_PRINCIPLES_FRONTMATTER")).toBe(true);
  });

  test("fails when skill name mismatches folder name or violates kebab-case", () => {
    const dir = createTempFixtureRepo();
    const skillPath = path.join(dir, "skills/butterfly/SKILL.md");
    const orig = fs.readFileSync(skillPath, "utf8");

    fs.writeFileSync(skillPath, orig.replace("name: butterfly", "name: Bad_Name"), "utf8");
    const res = validateRepository(dir);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.code === "SKILL_NAME_FORMAT")).toBe(true);
    expect(res.errors.some((e) => e.code === "SKILL_NAME_MISMATCH")).toBe(true);
  });

  test("fails when skill description exceeds 1024 chars", () => {
    const dir = createTempFixtureRepo();
    const skillPath = path.join(dir, "skills/butterfly/SKILL.md");
    const longDesc = "a".repeat(1030);
    fs.writeFileSync(
      skillPath,
      [
        "---",
        "name: butterfly",
        `description: "${longDesc}"`,
        "---",
        "## When to Use",
        "## Non-Negotiable Rules",
        "## Workflow",
        "## Verification",
      ].join("\n"),
      "utf8"
    );
    const res = validateRepository(dir);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.code === "SKILL_DESCRIPTION_LENGTH")).toBe(true);
  });

  test("fails when SKILL.md exceeds 250 lines or misses required headings", () => {
    const dir = createTempFixtureRepo();
    const skillPath = path.join(dir, "skills/butterfly/SKILL.md");
    const filler = Array.from({ length: 260 }, (_, idx) => `Line ${idx}`).join("\n");
    fs.writeFileSync(
      skillPath,
      [
        "---",
        "name: butterfly",
        "description: Valid description",
        "---",
        "## When to Use",
        filler,
      ].join("\n"),
      "utf8"
    );
    const res = validateRepository(dir);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.code === "SKILL_BODY_LINE_BUDGET")).toBe(true);
    expect(res.errors.some((e) => e.code === "SKILL_MISSING_SECTION")).toBe(true);
  });

  test("fails on broken relative links, unregistered skill dirs, and unknown frontmatter keys", () => {
    const dir = createTempFixtureRepo();
    const skillPath = path.join(dir, "skills/butterfly/SKILL.md");
    const orig = fs.readFileSync(skillPath, "utf8");
    fs.writeFileSync(
      skillPath,
      orig
        .replace("category: router", "category: router\ncustomKey: nope")
        .replace("./references/routing-matrix.md", "./references/does-not-exist.md"),
      "utf8"
    );
    fs.mkdirSync(path.join(dir, "skills/unregistered-skill"), { recursive: true });
    fs.writeFileSync(path.join(dir, "skills/unregistered-skill/SKILL.md"), "hi", "utf8");

    const res = validateRepository(dir);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.code === "UNKNOWN_FRONTMATTER_KEY")).toBe(true);
    expect(res.errors.some((e) => e.code === "BROKEN_RELATIVE_LINK")).toBe(true);
    expect(res.errors.some((e) => e.code === "UNREGISTERED_SKILL_DIR")).toBe(true);
  });

  test("fails when agent modelTier is invalid or mismatches manifest", () => {
    const dir = createTempFixtureRepo();
    const agentPath = path.join(dir, "agents/researcher.md");
    const origAgent = fs.readFileSync(agentPath, "utf8");
    fs.writeFileSync(
      agentPath,
      origAgent.replace("modelTier: fast", "modelTier: reasoning"),
      "utf8"
    );

    const mismatchRes = validateRepository(dir);
    expect(mismatchRes.ok).toBe(false);
    expect(mismatchRes.errors.some((e) => e.code === "AGENT_MODEL_TIER_MISMATCH")).toBe(true);

    fs.writeFileSync(agentPath, origAgent.replace("modelTier: fast", "modelTier: turbo"), "utf8");
    const invalidRes = validateRepository(dir);
    expect(invalidRes.ok).toBe(false);
    expect(invalidRes.errors.some((e) => e.code === "AGENT_MODEL_TIER_INVALID")).toBe(true);
  });
});
