import fs from "node:fs";
import path from "node:path";
import { loadProjectConfig, matchesConfigPath } from "../config.ts";
import type { SlopScanConfig } from "../config.ts";
import { runSubprocess } from "./exec.ts";
import { findSecretRuleMatch } from "./secrets.ts";

export interface SlopFinding {
  severity: "error" | "warn";
  rule: string;
  file: string;
  line: number;
  snippet: string;
  message: string;
}

export interface SlopScanResult {
  cwd: string;
  ok: boolean;
  strict: boolean;
  scannedLines: number;
  errors: number;
  warnings: number;
  findings: SlopFinding[];
  error?: string;
}

const IGNORED_PATH_PARTS = ["node_modules/", ".git/", "dist/", ".butterfly-tmp/"];
const IGNORED_EXTENSIONS = new Set([
  ".lock",
  ".lockb",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".svg",
  ".woff",
  ".woff2",
]);

const NEVER_IGNORABLE_SLOP_RULES = new Set(["SECRET_EXPOSED", "MERGE_CONFLICT_MARKER"]);

function shouldIgnoreFile(filePath: string, slopConfig?: SlopScanConfig): boolean {
  const norm = filePath.replace(/\\/g, "/");
  if (IGNORED_PATH_PARTS.some((p) => norm.includes(p))) return true;
  if (slopConfig?.ignorePaths?.some((pat) => matchesConfigPath(norm, pat))) return true;
  const ext = path.posix.extname(norm).toLowerCase();
  return IGNORED_EXTENSIONS.has(ext);
}

function isRuleIgnoredForFile(
  filePath: string,
  rule: string,
  slopConfig?: SlopScanConfig
): boolean {
  if (NEVER_IGNORABLE_SLOP_RULES.has(rule)) return false;
  if (slopConfig?.ignoreRules?.includes(rule)) return true;
  const map = slopConfig?.ignoreRulesByPath;
  if (!map) return false;
  for (const [pattern, ignoredRules] of Object.entries(map)) {
    if (matchesConfigPath(filePath, pattern) && ignoredRules.includes(rule)) {
      return true;
    }
  }
  return false;
}

function isTestFile(filePath: string): boolean {
  const norm = filePath.replace(/\\/g, "/").toLowerCase();
  const base = path.posix.basename(norm);
  return (
    norm.includes("/test/") ||
    norm.includes("/tests/") ||
    norm.includes("/evals/") ||
    /\.(test|spec)\.[a-z0-9]+$/.test(base) ||
    /_test\.(go|py)$/.test(base)
  );
}

const C_STYLE_COMMENT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".go",
  ".rs",
  ".java",
  ".c",
  ".cpp",
  ".h",
  ".cs",
]);

const HASH_COMMENT_EXTENSIONS = new Set([".py", ".sh", ".rb"]);

const REGEX_PREFIX_CHARS = new Set([
  "(",
  "[",
  "{",
  ",",
  "=",
  ":",
  ";",
  "!",
  "?",
  "&",
  "|",
  "~",
  "+",
  "-",
  "*",
]);

function isRegexStart(lineText: string, slashIndex: number): boolean {
  let j = slashIndex - 1;
  while (j >= 0 && /\s/.test(lineText[j] ?? "")) {
    j--;
  }
  if (j < 0) return true;
  const prev = lineText[j] ?? "";
  if (REGEX_PREFIX_CHARS.has(prev)) return true;
  const prefix = lineText.slice(0, j + 1);
  return /\b(?:return|case|throw|typeof|void|delete|in|of)$/.test(prefix);
}

export function detectInlineComment(
  lineText: string,
  file: string,
  lineNumber: number
): boolean {
  const ext = path.posix.extname(file.replace(/\\/g, "/")).toLowerCase();
  const isCStyle = C_STYLE_COMMENT_EXTENSIONS.has(ext);
  const isHashStyle = HASH_COMMENT_EXTENSIONS.has(ext);
  if (!isCStyle && !isHashStyle) return false;

  const trimmed = lineText.trim();
  if (trimmed.length === 0) return false;
  if (lineNumber === 1 && trimmed.startsWith("#!")) return false;
  if (isCStyle && trimmed.startsWith("/// <reference")) return false;
  if (/\bSPDX-License-Identifier:/i.test(trimmed) || /\bCopyright\s+\(c\)/i.test(trimmed)) {
    return false;
  }

  let quote: "'" | '"' | "`" | null = null;
  let inRegex = false;
  let inRegexClass = false;
  let escaped = false;

  for (let i = 0; i < lineText.length; i++) {
    const ch = lineText[i] ?? "";
    const next = lineText[i + 1] ?? "";
    const prev = i > 0 ? (lineText[i - 1] ?? "") : "";

    if (escaped) {
      escaped = false;
      continue;
    }

    if (quote !== null) {
      if (ch === "\\") {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }

    if (inRegex) {
      if (ch === "\\") {
        escaped = true;
      } else if (ch === "[") {
        inRegexClass = true;
      } else if (ch === "]") {
        inRegexClass = false;
      } else if (ch === "/" && !inRegexClass) {
        inRegex = false;
      }
      continue;
    }

    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }

    if (isCStyle) {
      if (ch === "/" && next === "/") {
        if (i === 0 || /\s/.test(prev)) {
          return true;
        }
      }
      if (ch === "/" && next === "*") {
        return true;
      }
      if (ch === "/" && isRegexStart(lineText, i)) {
        inRegex = true;
        inRegexClass = false;
        continue;
      }
    }

    if (isHashStyle && ch === "#") {
      if (i === 0 || /\s/.test(prev)) {
        return true;
      }
    }
  }

  return false;
}

function isMarkdownFile(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  return lower.endsWith(".md") || lower.endsWith(".mdx");
}

function scanAddedLine(
  file: string,
  lineNumber: number,
  lineText: string,
  findings: SlopFinding[]
): void {
  const trimmed = lineText.trim();
  const snippet = trimmed.slice(0, 140);

  const secretMatch = findSecretRuleMatch(lineText);
  if (secretMatch) {
    findings.push({
      severity: "error",
      rule: "SECRET_EXPOSED",
      file,
      line: lineNumber,
      snippet: `[redacted ${secretMatch.id}]`,
      message: `Potential ${secretMatch.label} detected in added line.`,
    });
  }

  if (/^(<{7}|={7}|>{7})(\s|$)/.test(lineText)) {
    findings.push({
      severity: "error",
      rule: "MERGE_CONFLICT_MARKER",
      file,
      line: lineNumber,
      snippet,
      message: "Unresolved git merge conflict marker.",
    });
  }

  const testFile = isTestFile(file);
  const mdFile = isMarkdownFile(file);

  if (!testFile && !mdFile) {
    if (
      /\bconsole\.(log|debug|trace)\s*\(/.test(lineText) ||
      /\bdebugger\s*;?/.test(lineText) ||
      /\bdbg!\s*\(/.test(lineText) ||
      /\bfmt\.Println\s*\(/.test(lineText) ||
      /(^|[^A-Za-z0-9_.])print\s*\(/.test(lineText)
    ) {
      findings.push({
        severity: "warn",
        rule: "DEBUG_LOG",
        file,
        line: lineNumber,
        snippet,
        message: "Debug logging statement left in non-test source.",
      });
    }
  }

  if (!mdFile) {
    let flaggedSuppression = false;
    if (
      /@ts-ignore\b/.test(lineText) ||
      /@ts-nocheck\b/.test(lineText) ||
      /@ts-expect-error\b/.test(lineText) ||
      /\beslint-disable\b/.test(lineText) ||
      /#\s*type:\s*ignore\b/.test(lineText) ||
      /\bas\s+any\b/.test(lineText)
    ) {
      flaggedSuppression = true;
      findings.push({
        severity: "warn",
        rule: "TYPE_OR_LINT_SUPPRESSION",
        file,
        line: lineNumber,
        snippet,
        message: "Type or lint suppression introduced.",
      });
    }

    if (!flaggedSuppression && detectInlineComment(lineText, file, lineNumber)) {
      findings.push({
        severity: "warn",
        rule: "INLINE_COMMENT",
        file,
        line: lineNumber,
        snippet,
        message:
          "Inline comment detected ([no-inline-comments]); refactor code to be self-explanatory instead.",
      });
    }

    if (/catch\s*(\([^)]*\))?\s*\{\s*\}/.test(lineText)) {
      findings.push({
        severity: "warn",
        rule: "EMPTY_CATCH",
        file,
        line: lineNumber,
        snippet,
        message: "Empty catch block silently swallows errors.",
      });
    }

    if (/\b(TODO|FIXME|XXX|HACK)\b/.test(lineText)) {
      findings.push({
        severity: "warn",
        rule: "LEFTOVER_TODO",
        file,
        line: lineNumber,
        snippet,
        message: "Leftover TODO/FIXME/HACK marker in diff.",
      });
    }
  }
}

export function runSlopScan(options: {
  cwd: string;
  base?: string;
  staged?: boolean;
  strict?: boolean;
}): SlopScanResult {
  const absCwd = path.resolve(options.cwd);
  const slopConfig = loadProjectConfig(absCwd).slopScan;
  const strict = options.strict ?? slopConfig?.strict ?? false;

  const inside = runSubprocess("git", ["rev-parse", "--is-inside-work-tree"], { cwd: absCwd });
  if (inside.exitCode !== 0 || inside.stdout.trim() !== "true") {
    return {
      cwd: absCwd,
      ok: false,
      strict,
      scannedLines: 0,
      errors: 1,
      warnings: 0,
      findings: [],
      error: "Not inside a git repository.",
    };
  }

  const diffArgs = ["diff", "-U0", "--no-color"];
  if (options.base) {
    diffArgs.push(`${options.base}...HEAD`);
  } else if (options.staged) {
    diffArgs.push("--cached");
  } else {
    const hasHead = runSubprocess("git", ["rev-parse", "--verify", "HEAD"], { cwd: absCwd });
    if (hasHead.exitCode === 0) {
      diffArgs.push("HEAD");
    }
  }

  const diffRes = runSubprocess("git", diffArgs, { cwd: absCwd });
  if (diffRes.exitCode !== 0) {
    return {
      cwd: absCwd,
      ok: false,
      strict,
      scannedLines: 0,
      errors: 1,
      warnings: 0,
      findings: [],
      error: diffRes.stderr.trim() || "git diff failed.",
    };
  }

  const findings: SlopFinding[] = [];
  let scannedLines = 0;
  let currentFile = "";
  let currentNewLine = 0;

  for (const rawLine of diffRes.stdout.split(/\r?\n/)) {
    if (rawLine.startsWith("+++ b/")) {
      currentFile = rawLine.slice(6);
      continue;
    }
    if (rawLine.startsWith("+++ /dev/null")) {
      currentFile = "";
      continue;
    }
    if (rawLine.startsWith("@@ ")) {
      const match = /\+(\d+)/.exec(rawLine);
      currentNewLine = match && match[1] ? Number.parseInt(match[1], 10) : 1;
      continue;
    }
    if (rawLine.startsWith("+") && !rawLine.startsWith("+++")) {
      if (currentFile && !shouldIgnoreFile(currentFile, slopConfig)) {
        scannedLines++;
        scanAddedLine(currentFile, currentNewLine, rawLine.slice(1), findings);
      }
      currentNewLine++;
    }
  }

  if (!options.base && !options.staged) {
    const statusRes = runSubprocess("git", ["status", "--porcelain"], { cwd: absCwd });
    if (statusRes.exitCode === 0) {
      for (const line of statusRes.stdout.split(/\r?\n/)) {
        if (!line.startsWith("?? ")) continue;
        const relFile = line.slice(3).trim();
        if (!relFile || shouldIgnoreFile(relFile, slopConfig)) continue;
        const absFile = path.join(absCwd, relFile);
        if (!fs.existsSync(absFile) || !fs.statSync(absFile).isFile()) continue;
        const buf = fs.readFileSync(absFile);
        if (buf.includes(0)) continue;
        const text = buf.toString("utf8");
        const fileLines = text.split(/\r?\n/);
        for (let idx = 0; idx < fileLines.length; idx++) {
          scannedLines++;
          scanAddedLine(relFile, idx + 1, fileLines[idx] ?? "", findings);
        }
      }
    }
  }

  const filteredFindings = findings.filter(
    (f) => !isRuleIgnoredForFile(f.file, f.rule, slopConfig)
  );
  const errors = filteredFindings.filter((f) => f.severity === "error").length;
  const warnings = filteredFindings.filter((f) => f.severity === "warn").length;
  const ok = strict ? filteredFindings.length === 0 : errors === 0;

  return {
    cwd: absCwd,
    ok,
    strict,
    scannedLines,
    errors,
    warnings,
    findings: filteredFindings,
  };
}
