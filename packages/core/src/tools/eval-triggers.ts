import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter } from "../frontmatter.ts";
import { loadManifest } from "../manifest.ts";

export interface TriggerCase {
  id: string;
  prompt: string;
  expectedSkill: string | null;
  allowTop2?: boolean;
}

export interface TriggerScoreEntry {
  skill: string;
  score: number;
}

export interface TriggerCaseResult {
  id: string;
  prompt: string;
  expectedSkill: string | null;
  predictedSkill: string | null;
  topMatches: TriggerScoreEntry[];
  ok: boolean;
  reason: string;
}

export interface SkillOverlapWarning {
  skillA: string;
  skillB: string;
  jaccard: number;
}

export interface TriggerEvalResult {
  repoRoot: string;
  ok: boolean;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  cases: TriggerCaseResult[];
  overlapWarnings: SkillOverlapWarning[];
}

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "before",
  "by",
  "for",
  "from",
  "how",
  "in",
  "into",
  "is",
  "it",
  "me",
  "my",
  "of",
  "on",
  "or",
  "so",
  "that",
  "the",
  "these",
  "this",
  "to",
  "use",
  "via",
  "what",
  "when",
  "with",
]);

function stemToken(token: string): string {
  if (token.length <= 4) return token;
  if (token.endsWith("ing") && token.length > 5) return token.slice(0, -3);
  if (token.endsWith("ies") && token.length > 5) return `${token.slice(0, -3)}y`;
  if (token.endsWith("ed") && token.length > 4) return token.slice(0, -2);
  if (token.endsWith("es") && token.length > 4) return token.slice(0, -2);
  if (token.endsWith("s") && !token.endsWith("ss") && token.length > 4) return token.slice(0, -1);
  return token;
}

function tokenize(text: string): string[] {
  const rawParts = text.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];
  const tokens: string[] = [];
  for (const part of rawParts) {
    if (part.includes("-")) {
      if (!STOP_WORDS.has(part)) {
        tokens.push(part);
      }
      for (const sub of part.split("-")) {
        if (sub.length >= 2 && !STOP_WORDS.has(sub)) {
          tokens.push(stemToken(sub));
        }
      }
    } else if (part.length >= 2 && !STOP_WORDS.has(part)) {
      tokens.push(stemToken(part));
    }
  }
  return tokens;
}

interface SkillProfile {
  name: string;
  category: string;
  tokenWeights: Map<string, number>;
  uniqueTokens: Set<string>;
}

function buildSkillProfiles(repoRoot: string): SkillProfile[] {
  const manifest = loadManifest(repoRoot);
  const docs: Array<{ name: string; category: string; tokens: string[] }> = [];
  const docFreq = new Map<string, number>();

  for (const entry of manifest.skills) {
    const skillMdPath = path.join(repoRoot, entry.path, "SKILL.md");
    const raw = fs.readFileSync(skillMdPath, "utf8");
    const parsed = parseFrontmatter(raw);
    const desc = typeof parsed.data["description"] === "string" ? parsed.data["description"] : "";
    const tokens = tokenize(`${entry.name} ${entry.category} ${desc}`);
    docs.push({ name: entry.name, category: entry.category, tokens });

    const seen = new Set(tokens);
    for (const tok of seen) {
      docFreq.set(tok, (docFreq.get(tok) ?? 0) + 1);
    }
  }

  const totalDocs = docs.length;
  return docs.map((doc) => {
    const tf = new Map<string, number>();
    for (const tok of doc.tokens) {
      tf.set(tok, (tf.get(tok) ?? 0) + 1);
    }
    const tokenWeights = new Map<string, number>();
    for (const [tok, count] of tf.entries()) {
      const df = docFreq.get(tok) ?? 1;
      const idf = Math.log(1 + totalDocs / df);
      tokenWeights.set(tok, (1 + Math.log(count)) * idf);
    }
    return {
      name: doc.name,
      category: doc.category,
      tokenWeights,
      uniqueTokens: new Set(doc.tokens),
    };
  });
}

function scorePromptAgainstSkill(prompt: string, promptTokens: Set<string>, skill: SkillProfile): number {
  let score = 0;
  for (const tok of promptTokens) {
    const w = skill.tokenWeights.get(tok);
    if (w !== undefined) {
      score += w;
    }
  }
  const lowerPrompt = prompt.toLowerCase();
  if (lowerPrompt.includes(skill.name)) {
    score += 3.5;
  }
  return Number(score.toFixed(3));
}

export function evaluateSkillTriggers(
  repoRoot: string,
  triggersFile?: string
): TriggerEvalResult {
  const absRoot = path.resolve(repoRoot);
  const suitePath = path.resolve(
    triggersFile ?? path.join(absRoot, "evals", "trigger-tests", "triggers.json")
  );
  const suite = JSON.parse(fs.readFileSync(suitePath, "utf8")) as { cases: TriggerCase[] };
  const profiles = buildSkillProfiles(absRoot);

  const overlapWarnings: SkillOverlapWarning[] = [];
  for (let i = 0; i < profiles.length; i++) {
    for (let j = i + 1; j < profiles.length; j++) {
      const a = profiles[i];
      const b = profiles[j];
      if (!a || !b) continue;
      let intersection = 0;
      for (const tok of a.uniqueTokens) {
        if (b.uniqueTokens.has(tok)) intersection++;
      }
      const union = a.uniqueTokens.size + b.uniqueTokens.size - intersection;
      const jaccard = union > 0 ? Number((intersection / union).toFixed(3)) : 0;
      if (jaccard > 0.55) {
        overlapWarnings.push({ skillA: a.name, skillB: b.name, jaccard });
      }
    }
  }

  const cases: TriggerCaseResult[] = [];
  for (const item of suite.cases) {
    const promptTokens = new Set(tokenize(item.prompt));
    const ranked = profiles
      .map((profile) => ({
        skill: profile.name,
        score: scorePromptAgainstSkill(item.prompt, promptTokens, profile),
      }))
      .sort((a, b) => b.score - a.score || a.skill.localeCompare(b.skill));

    const topMatches = ranked.slice(0, 3);
    const top1 = topMatches[0];
    const predictedSkill = top1 && top1.score > 0.5 ? top1.skill : null;

    if (item.expectedSkill === null) {
      const ok = predictedSkill === null;
      cases.push({
        id: item.id,
        prompt: item.prompt,
        expectedSkill: null,
        predictedSkill,
        topMatches,
        ok,
        reason: ok
          ? "Correctly avoided triggering any specialized skill."
          : `Falsely triggered '${predictedSkill}' (score=${top1?.score ?? 0}).`,
      });
      continue;
    }

    const acceptedSkills = item.allowTop2
      ? topMatches.slice(0, 2).map((m) => m.skill)
      : top1
        ? [top1.skill]
        : [];
    const ok = acceptedSkills.includes(item.expectedSkill) && (top1?.score ?? 0) > 0;
    cases.push({
      id: item.id,
      prompt: item.prompt,
      expectedSkill: item.expectedSkill,
      predictedSkill,
      topMatches,
      ok,
      reason: ok
        ? `Matched '${item.expectedSkill}' (score=${top1?.score ?? 0}).`
        : `Expected '${item.expectedSkill}', got '${predictedSkill ?? "none"}' (top3: ${topMatches.map((m) => `${m.skill}:${m.score}`).join(", ")}).`,
    });
  }

  const passedCases = cases.filter((c) => c.ok).length;
  const failedCases = cases.length - passedCases;

  return {
    repoRoot: absRoot,
    ok: failedCases === 0,
    totalCases: cases.length,
    passedCases,
    failedCases,
    cases,
    overlapWarnings,
  };
}
