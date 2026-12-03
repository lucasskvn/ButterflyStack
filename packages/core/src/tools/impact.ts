import fs from "node:fs";
import path from "node:path";
import { loadProjectConfig } from "../config.ts";
import { buildDiffBrief, classifyFileBucket } from "./diff-brief.ts";

export interface ImpactResult {
  cwd: string;
  isGitRepo: boolean;
  changedFiles: string[];
  impactedModules: string[];
  impactedTests: string[];
  untestedChangedSources: string[];
  error?: string;
}

interface AliasRule {
  pattern: string;
  targets: string[];
}

interface WorkspaceResolutionContext {
  knownFiles: Set<string>;
  tsBaseUrl: string;
  tsAliases: AliasRule[];
  goModule: string | null;
  goFilesByDir: Map<string, string[]>;
  rustCrateIdent: string | null;
}

const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".go", ".rs"]);
const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  ".next",
  "target",
  "__pycache__",
  ".venv",
  ".butterfly",
  ".butterfly-tmp",
]);

function collectCodeFiles(rootDir: string, extraIgnoreDirs: readonly string[] = []): string[] {
  const results: string[] = [];
  const ignored = new Set<string>(SKIP_DIRS);
  for (const dir of extraIgnoreDirs) {
    const normalized = dir.trim().replace(/^\/+|\/+$/g, "");
    if (normalized) {
      ignored.add(normalized);
    }
  }

  function walk(currentDir: string): void {
    for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (ignored.has(entry.name)) continue;
        walk(path.join(currentDir, entry.name));
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (CODE_EXTENSIONS.has(ext)) {
          const rel = path.relative(rootDir, path.join(currentDir, entry.name)).replace(/\\/g, "/");
          results.push(rel);
        }
      }
    }
  }

  if (fs.existsSync(rootDir)) {
    walk(rootDir);
  }
  return results;
}

function stripJsonCommentsAndTrailingCommas(raw: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i] ?? "";
    const next = raw[i + 1] ?? "";

    if (inLineComment) {
      if (ch === "\n" || ch === "\r") {
        inLineComment = false;
        out += ch;
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }

    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === "/" && next === "/") {
      inLineComment = true;
      i += 1;
      continue;
    }

    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i += 1;
      continue;
    }

    out += ch;
  }

  return out.replace(/,\s*([}\]])/g, "$1");
}

function loadTsPathConfig(
  cwd: string,
  extraAliases?: Record<string, string[]>
): { baseUrl: string; aliases: AliasRule[] } {
  let baseUrl = ".";
  const aliasMap = new Map<string, string[]>();

  const tsconfigPath = path.join(cwd, "tsconfig.json");
  if (fs.existsSync(tsconfigPath)) {
    try {
      const cleaned = stripJsonCommentsAndTrailingCommas(fs.readFileSync(tsconfigPath, "utf8"));
      const parsed = JSON.parse(cleaned) as {
        compilerOptions?: {
          baseUrl?: unknown;
          paths?: unknown;
        };
      };
      const co = parsed.compilerOptions;
      if (co && typeof co.baseUrl === "string" && co.baseUrl.trim().length > 0) {
        baseUrl = co.baseUrl.trim().replace(/\\/g, "/").replace(/^\.\//, "");
      }
      if (co && typeof co.paths === "object" && co.paths !== null && !Array.isArray(co.paths)) {
        for (const [key, val] of Object.entries(co.paths as Record<string, unknown>)) {
          if (Array.isArray(val)) {
            const targets = val.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
            if (targets.length > 0) {
              aliasMap.set(key, targets);
            }
          }
        }
      }
    } catch {
    }
  }

  if (extraAliases) {
    for (const [key, targets] of Object.entries(extraAliases)) {
      if (targets.length > 0) {
        aliasMap.set(key, targets);
      }
    }
  }

  const aliases: AliasRule[] = [...aliasMap.entries()].map(([pattern, targets]) => ({
    pattern,
    targets,
  }));
  return { baseUrl, aliases };
}

function loadGoModuleName(cwd: string): string | null {
  const goModPath = path.join(cwd, "go.mod");
  if (!fs.existsSync(goModPath)) return null;
  try {
    const content = fs.readFileSync(goModPath, "utf8");
    const match = /^\s*module\s+(\S+)/m.exec(content);
    return match && match[1] ? match[1].trim() : null;
  } catch {
    return null;
  }
}

function loadRustCrateIdent(cwd: string): string | null {
  const cargoPath = path.join(cwd, "Cargo.toml");
  if (!fs.existsSync(cargoPath)) return null;
  try {
    const content = fs.readFileSync(cargoPath, "utf8");
    const pkgSection = /\[package\]([\s\S]*?)(?:\n\[|$)/.exec(content);
    const slice = pkgSection?.[1] ?? content;
    const nameMatch = /^\s*name\s*=\s*["']([^"']+)["']/m.exec(slice);
    return nameMatch && nameMatch[1] ? nameMatch[1].trim().replace(/-/g, "_") : null;
  } catch {
    return null;
  }
}

function resolveCandidatePath(baseTarget: string, knownFiles: Set<string>): string | null {
  const normalized = path.posix.normalize(baseTarget).replace(/^\.\//, "");
  if (knownFiles.has(normalized)) {
    return normalized;
  }

  const candidates = [
    `${normalized}.ts`,
    `${normalized}.tsx`,
    `${normalized}.js`,
    `${normalized}.jsx`,
    `${normalized}.mjs`,
    `${normalized}.cjs`,
    `${normalized}.py`,
    `${normalized}.rs`,
    `${normalized}/index.ts`,
    `${normalized}/index.tsx`,
    `${normalized}/index.js`,
    `${normalized}/__init__.py`,
    `${normalized}/mod.rs`,
  ];

  for (const candidate of candidates) {
    if (knownFiles.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

function resolveAliasTarget(
  specifier: string,
  rule: AliasRule,
  baseUrl: string,
  knownFiles: Set<string>
): string | null {
  const starIdx = rule.pattern.indexOf("*");
  let matchedStar = "";
  if (starIdx === -1) {
    if (specifier !== rule.pattern) return null;
  } else {
    const prefix = rule.pattern.slice(0, starIdx);
    const suffix = rule.pattern.slice(starIdx + 1);
    if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) {
      return null;
    }
    matchedStar = specifier.slice(prefix.length, specifier.length - suffix.length);
  }

  for (const rawTarget of rule.targets) {
    const replaced = rawTarget.replace("*", matchedStar).replace(/\\/g, "/");
    const joined =
      baseUrl === "." ? replaced : path.posix.join(baseUrl, replaced);
    const hit = resolveCandidatePath(joined, knownFiles);
    if (hit) return hit;
  }
  return null;
}

function extractJsTsTargets(
  fromRelFile: string,
  content: string,
  ctx: WorkspaceResolutionContext
): string[] {
  const targets: string[] = [];
  const patterns = [
    /\b(?:import|export)\s+(?:[^"']*?\s+from\s+)?["']([^"']+)["']/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  const fromDir = path.posix.dirname(fromRelFile);

  for (const re of patterns) {
    let match: RegExpExecArray | null;
    while ((match = re.exec(content)) !== null) {
      const spec = match[1];
      if (!spec) continue;
      if (spec.startsWith(".")) {
        const resolved = resolveCandidatePath(path.posix.join(fromDir, spec), ctx.knownFiles);
        if (resolved) targets.push(resolved);
        continue;
      }

      let matchedAlias = false;
      for (const alias of ctx.tsAliases) {
        const hit = resolveAliasTarget(spec, alias, ctx.tsBaseUrl, ctx.knownFiles);
        if (hit) {
          targets.push(hit);
          matchedAlias = true;
          break;
        }
      }
      if (!matchedAlias && ctx.tsBaseUrl !== ".") {
        const baseHit = resolveCandidatePath(path.posix.join(ctx.tsBaseUrl, spec), ctx.knownFiles);
        if (baseHit) targets.push(baseHit);
      }
    }
  }
  return targets;
}

function resolvePythonPath(modPath: string, knownFiles: Set<string>): string | null {
  return (
    resolveCandidatePath(modPath, knownFiles) ??
    resolveCandidatePath(`src/${modPath}`, knownFiles)
  );
}

function extractPythonTargets(
  fromRelFile: string,
  content: string,
  knownFiles: Set<string>
): string[] {
  const targets: string[] = [];
  const fromDir = path.posix.dirname(fromRelFile);

  const relFromRe = /^\s*from\s+(\.+[A-Za-z0-9_.]*)\s+import\b/gm;
  let match: RegExpExecArray | null;
  while ((match = relFromRe.exec(content)) !== null) {
    const mod = match[1] ?? "";
    const dotMatch = /^(\.+)(.*)$/.exec(mod);
    if (!dotMatch) continue;
    const dots = dotMatch[1]?.length ?? 1;
    const rest = (dotMatch[2] ?? "").replace(/\./g, "/");
    const prefix = dots === 1 ? "./" : "../".repeat(dots - 1);
    const hit = resolveCandidatePath(
      path.posix.join(fromDir, rest ? `${prefix}${rest}` : prefix),
      knownFiles
    );
    if (hit) targets.push(hit);
  }

  const absFromRe = /^\s*from\s+([A-Za-z_][A-Za-z0-9_.]*)\s+import\s+([A-Za-z0-9_,\s]+)/gm;
  while ((match = absFromRe.exec(content)) !== null) {
    const modPath = (match[1] ?? "").replace(/\./g, "/");
    const directHit = resolvePythonPath(modPath, knownFiles);
    if (directHit) targets.push(directHit);

    const importedNames = (match[2] ?? "").split(",").map((s) => s.trim().split(/\s+/)[0] ?? "");
    for (const item of importedNames) {
      if (!item || item === "*") continue;
      const subHit = resolvePythonPath(`${modPath}/${item}`, knownFiles);
      if (subHit) targets.push(subHit);
    }
  }

  const absImportRe = /^\s*import\s+([A-Za-z_][A-Za-z0-9_.]*(?:\s+as\s+\w+)?(?:\s*,\s*[A-Za-z_][A-Za-z0-9_.]*)*)/gm;
  while ((match = absImportRe.exec(content)) !== null) {
    const items = (match[1] ?? "").split(",");
    for (const rawItem of items) {
      const modName = (rawItem.trim().split(/\s+/)[0] ?? "").replace(/\./g, "/");
      if (!modName) continue;
      const hit = resolvePythonPath(modName, knownFiles);
      if (hit) targets.push(hit);
    }
  }

  return targets;
}

function extractGoTargets(
  fromRelFile: string,
  content: string,
  ctx: WorkspaceResolutionContext
): string[] {
  const targets: string[] = [];
  const fromDir = path.posix.dirname(fromRelFile);

  if (fromRelFile.endsWith("_test.go")) {
    for (const peer of ctx.goFilesByDir.get(fromDir) ?? []) {
      if (!peer.endsWith("_test.go")) {
        targets.push(peer);
      }
    }
  }

  if (!ctx.goModule) return targets;

  const importPaths: string[] = [];
  const singleRe = /^\s*import\s+(?:[A-Za-z_.]\w*\s+)?"([^"]+)"/gm;
  let match: RegExpExecArray | null;
  while ((match = singleRe.exec(content)) !== null) {
    if (match[1]) importPaths.push(match[1]);
  }

  const blockRe = /\bimport\s*\(([\s\S]*?)\)/gm;
  while ((match = blockRe.exec(content)) !== null) {
    const block = match[1] ?? "";
    const lineRe = /(?:^|\n)\s*(?:[A-Za-z_.]\w*\s+)?"([^"]+)"/g;
    let inner: RegExpExecArray | null;
    while ((inner = lineRe.exec(block)) !== null) {
      if (inner[1]) importPaths.push(inner[1]);
    }
  }

  const prefix = `${ctx.goModule}/`;
  for (const imp of importPaths) {
    let subDir: string | null = null;
    if (imp === ctx.goModule) {
      subDir = ".";
    } else if (imp.startsWith(prefix)) {
      subDir = imp.slice(prefix.length);
    }
    if (!subDir) continue;
    for (const pkgFile of ctx.goFilesByDir.get(subDir) ?? []) {
      if (!pkgFile.endsWith("_test.go")) {
        targets.push(pkgFile);
      }
    }
  }

  return targets;
}

function extractRustTargets(
  fromRelFile: string,
  content: string,
  ctx: WorkspaceResolutionContext
): string[] {
  const targets: string[] = [];
  const fromDir = path.posix.dirname(fromRelFile);

  const modRe = /^\s*(?:pub\s+)?mod\s+([A-Za-z_][A-Za-z0-9_]*)\s*;/gm;
  let match: RegExpExecArray | null;
  while ((match = modRe.exec(content)) !== null) {
    const modName = match[1];
    if (!modName) continue;
    const hit = resolveCandidatePath(path.posix.join(fromDir, modName), ctx.knownFiles);
    if (hit) targets.push(hit);
  }

  const usePrefixes = ctx.rustCrateIdent ? ["crate", ctx.rustCrateIdent] : ["crate"];
  for (const usePrefix of usePrefixes) {
    const useRe = new RegExp(`\\buse\\s+${usePrefix}::([A-Za-z0-9_:]+)`, "g");
    while ((match = useRe.exec(content)) !== null) {
      const parts = (match[1] ?? "").split("::").filter(Boolean);
      const first = parts[0];
      if (first) {
        const hit = resolveCandidatePath(`src/${first}`, ctx.knownFiles);
        if (hit) targets.push(hit);
        if (parts[1]) {
          const deepHit = resolveCandidatePath(`src/${first}/${parts[1]}`, ctx.knownFiles);
          if (deepHit) targets.push(deepHit);
        }
      }
      if (ctx.knownFiles.has("src/lib.rs")) {
        targets.push("src/lib.rs");
      }
    }
  }

  return targets;
}

export function analyzeImpact(options: {
  cwd: string;
  base?: string;
  staged?: boolean;
}): ImpactResult {
  const absCwd = path.resolve(options.cwd);
  const brief = buildDiffBrief(options);
  if (!brief.isGitRepo || brief.error) {
    return {
      cwd: absCwd,
      isGitRepo: brief.isGitRepo,
      changedFiles: [],
      impactedModules: [],
      impactedTests: [],
      untestedChangedSources: [],
      error: brief.error ?? "Failed to inspect git diff.",
    };
  }

  const changedFiles = brief.files.map((f) => f.path.replace(/\\/g, "/"));
  const changedSet = new Set(changedFiles);

  const projectConfig = loadProjectConfig(absCwd);
  const allCodeFiles = collectCodeFiles(absCwd, projectConfig.impact?.ignoreDirs);
  const knownFiles = new Set(allCodeFiles);
  const tsConfig = loadTsPathConfig(absCwd, projectConfig.impact?.pathAliases);
  const goFilesByDir = new Map<string, string[]>();
  for (const rel of allCodeFiles) {
    if (!rel.endsWith(".go")) continue;
    const dir = path.posix.dirname(rel);
    const list = goFilesByDir.get(dir) ?? [];
    list.push(rel);
    goFilesByDir.set(dir, list);
  }

  const ctx: WorkspaceResolutionContext = {
    knownFiles,
    tsBaseUrl: tsConfig.baseUrl,
    tsAliases: tsConfig.aliases,
    goModule: loadGoModuleName(absCwd),
    goFilesByDir,
    rustCrateIdent: loadRustCrateIdent(absCwd),
  };

  const reverseDeps = new Map<string, Set<string>>();

  for (const relFile of allCodeFiles) {
    const absFile = path.join(absCwd, relFile);
    let text = "";
    try {
      text = fs.readFileSync(absFile, "utf8");
    } catch {
      continue;
    }
    const ext = path.posix.extname(relFile).toLowerCase();
    let targets: string[] = [];
    if (ext === ".py") {
      targets = extractPythonTargets(relFile, text, knownFiles);
    } else if (ext === ".go") {
      targets = extractGoTargets(relFile, text, ctx);
    } else if (ext === ".rs") {
      targets = extractRustTargets(relFile, text, ctx);
    } else {
      targets = extractJsTsTargets(relFile, text, ctx);
    }

    for (const target of targets) {
      if (target === relFile) continue;
      let importers = reverseDeps.get(target);
      if (!importers) {
        importers = new Set<string>();
        reverseDeps.set(target, importers);
      }
      importers.add(relFile);
    }
  }

  const visited = new Set<string>(changedFiles);
  const queue = [...changedFiles];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    const importers = reverseDeps.get(current);
    if (!importers) continue;
    for (const imp of importers) {
      if (!visited.has(imp)) {
        visited.add(imp);
        queue.push(imp);
      }
    }
  }

  const impactedModules: string[] = [];
  const impactedTests: string[] = [];

  for (const rel of [...visited].sort()) {
    const bucket = classifyFileBucket(rel);
    if (bucket === "tests") {
      impactedTests.push(rel);
    } else if (!changedSet.has(rel)) {
      impactedModules.push(rel);
    }
  }

  const impactedTestsSet = new Set(impactedTests);
  const untestedChangedSources: string[] = [];

  for (const changed of changedFiles) {
    if (classifyFileBucket(changed) !== "source") continue;
    const localVisited = new Set<string>([changed]);
    const localQueue = [changed];
    let reachesTest = false;

    while (localQueue.length > 0 && !reachesTest) {
      const node = localQueue.shift();
      if (!node) continue;
      if (impactedTestsSet.has(node)) {
        reachesTest = true;
        break;
      }
      const imps = reverseDeps.get(node);
      if (!imps) continue;
      for (const imp of imps) {
        if (impactedTestsSet.has(imp)) {
          reachesTest = true;
          break;
        }
        if (!localVisited.has(imp)) {
          localVisited.add(imp);
          localQueue.push(imp);
        }
      }
    }

    if (!reachesTest) {
      untestedChangedSources.push(changed);
    }
  }

  return {
    cwd: absCwd,
    isGitRepo: true,
    changedFiles,
    impactedModules,
    impactedTests,
    untestedChangedSources,
  };
}
