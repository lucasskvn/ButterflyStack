import fs from "node:fs";
import path from "node:path";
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

const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py"]);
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

function collectCodeFiles(rootDir: string): string[] {
  const results: string[] = [];

  function walk(currentDir: string): void {
    for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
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

function extractRelativeSpecifiers(content: string, ext: string): string[] {
  const specs: string[] = [];
  if (ext === ".py") {
    const pyFromRe = /^\s*from\s+(\.+[A-Za-z0-9_.]*)\s+import\b/gm;
    let match: RegExpExecArray | null;
    while ((match = pyFromRe.exec(content)) !== null) {
      const mod = match[1] ?? "";
      if (!mod) continue;
      const dotPrefixMatch = /^(\.+)(.*)$/.exec(mod);
      if (!dotPrefixMatch) continue;
      const dots = dotPrefixMatch[1]?.length ?? 1;
      const rest = (dotPrefixMatch[2] ?? "").replace(/\./g, "/");
      const prefix = dots === 1 ? "./" : "../".repeat(dots - 1);
      specs.push(rest ? `${prefix}${rest}` : prefix);
    }
    return specs;
  }

  const patterns = [
    /\b(?:import|export)\s+(?:[^"']*?\s+from\s+)?["'](\.[^"']+)["']/g,
    /\brequire\s*\(\s*["'](\.[^"']+)["']\s*\)/g,
  ];
  for (const re of patterns) {
    let match: RegExpExecArray | null;
    while ((match = re.exec(content)) !== null) {
      const spec = match[1];
      if (spec) specs.push(spec);
    }
  }
  return specs;
}

function resolveRelativeModule(
  fromRelFile: string,
  specifier: string,
  knownFiles: Set<string>
): string | null {
  const fromDir = path.posix.dirname(fromRelFile);
  const baseTarget = path.posix.normalize(path.posix.join(fromDir, specifier));

  if (knownFiles.has(baseTarget)) {
    return baseTarget;
  }

  const candidates = [
    `${baseTarget}.ts`,
    `${baseTarget}.tsx`,
    `${baseTarget}.js`,
    `${baseTarget}.jsx`,
    `${baseTarget}.mjs`,
    `${baseTarget}.cjs`,
    `${baseTarget}.py`,
    `${baseTarget}/index.ts`,
    `${baseTarget}/index.tsx`,
    `${baseTarget}/index.js`,
    `${baseTarget}/__init__.py`,
  ];

  for (const candidate of candidates) {
    if (knownFiles.has(candidate)) {
      return candidate;
    }
  }
  return null;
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

  const allCodeFiles = collectCodeFiles(absCwd);
  const knownFiles = new Set(allCodeFiles);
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
    for (const spec of extractRelativeSpecifiers(text, ext)) {
      const target = resolveRelativeModule(relFile, spec, knownFiles);
      if (!target) continue;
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
