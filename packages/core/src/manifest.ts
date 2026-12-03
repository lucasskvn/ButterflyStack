import fs from "node:fs";
import path from "node:path";
import type { ButterflyManifest } from "./types.ts";

export const MANIFEST_FILENAME = "butterfly.manifest.json";

export function findRepoRoot(startDir: string = process.cwd()): string {
  let current = path.resolve(startDir);
  while (true) {
    const candidate = path.join(current, MANIFEST_FILENAME);
    if (fs.existsSync(candidate)) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      throw new Error(
        `Could not locate ${MANIFEST_FILENAME} in "${startDir}" or any parent directory.`
      );
    }
    current = parent;
  }
}

function assertRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Invalid ${MANIFEST_FILENAME}: expected '${label}' to be an object.`);
  }
  return value as Record<string, unknown>;
}

function assertNonEmptyString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Invalid ${MANIFEST_FILENAME}: expected '${label}' to be a non-empty string.`);
  }
  return value;
}

function assertPositiveNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid ${MANIFEST_FILENAME}: expected '${label}' to be a positive number.`);
  }
  return value;
}

export function loadManifest(repoRoot: string): ButterflyManifest {
  const manifestPath = path.join(repoRoot, MANIFEST_FILENAME);
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Manifest file not found: ${manifestPath}`);
  }

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to parse ${MANIFEST_FILENAME}: ${detail}`);
  }

  const obj = assertRecord(parsedUnknown, "root");
  if (obj["schemaVersion"] !== 1) {
    throw new Error(`Invalid ${MANIFEST_FILENAME}: 'schemaVersion' must equal 1.`);
  }

  assertNonEmptyString(obj["name"], "name");
  assertNonEmptyString(obj["displayName"], "displayName");
  assertNonEmptyString(obj["version"], "version");
  assertNonEmptyString(obj["description"], "description");
  assertNonEmptyString(obj["repository"], "repository");
  assertNonEmptyString(obj["logo"], "logo");
  assertNonEmptyString(obj["hooksFile"], "hooksFile");

  const author = assertRecord(obj["author"], "author");
  assertNonEmptyString(author["name"], "author.name");

  const budgets = assertRecord(obj["budgets"], "budgets");
  assertPositiveNumber(budgets["corePrinciplesMaxBytes"], "budgets.corePrinciplesMaxBytes");
  assertPositiveNumber(budgets["skillMaxLines"], "budgets.skillMaxLines");
  assertPositiveNumber(budgets["skillNameMaxChars"], "budgets.skillNameMaxChars");
  assertPositiveNumber(budgets["skillDescriptionMaxChars"], "budgets.skillDescriptionMaxChars");

  const principles = assertRecord(obj["principles"], "principles");
  assertNonEmptyString(principles["core"], "principles.core");
  assertNonEmptyString(principles["safety"], "principles.safety");

  if (!Array.isArray(obj["suggestedPrompts"])) {
    throw new Error(`Invalid ${MANIFEST_FILENAME}: 'suggestedPrompts' must be an array.`);
  }
  if (!Array.isArray(obj["skills"])) {
    throw new Error(`Invalid ${MANIFEST_FILENAME}: 'skills' must be an array.`);
  }
  if (!Array.isArray(obj["agents"])) {
    throw new Error(`Invalid ${MANIFEST_FILENAME}: 'agents' must be an array.`);
  }

  return obj as unknown as ButterflyManifest;
}
