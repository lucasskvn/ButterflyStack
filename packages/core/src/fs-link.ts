import fs from "node:fs";
import path from "node:path";
import type { DoctorCheck, InstallAction, InstallMode } from "./types.ts";

export const MANAGED_MARKER_FILE = ".butterfly-managed.json";

interface ManagedMarkerPayload {
  managedBy: "butterfly-stack";
  version: string;
  source: string;
}

function normalizeForComparison(targetPath: string): string {
  let cleaned = targetPath;
  if (cleaned.startsWith("\\\\?\\")) {
    cleaned = cleaned.slice(4);
  }
  let resolved = path.resolve(cleaned);
  const root = path.parse(resolved).root;
  while (resolved.length > root.length && (resolved.endsWith("/") || resolved.endsWith("\\"))) {
    resolved = resolved.slice(0, -1);
  }
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

export function isPathInside(candidatePath: string, parentDir: string): boolean {
  const normCandidate = normalizeForComparison(candidatePath);
  const normParent = normalizeForComparison(parentDir);
  if (normCandidate === normParent) return true;
  const sep = path.sep;
  return normCandidate.startsWith(normParent.endsWith(sep) ? normParent : `${normParent}${sep}`);
}

export function resolveRealpath(target: string): string {
  const resolved = path.resolve(target);
  const missing: string[] = [];
  let cursor = resolved;
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    missing.unshift(path.basename(cursor));
    cursor = parent;
  }
  let base = cursor;
  try {
    base =
      typeof fs.realpathSync.native === "function"
        ? fs.realpathSync.native(cursor)
        : fs.realpathSync(cursor);
  } catch {
    base = cursor;
  }
  return missing.length > 0 ? path.join(base, ...missing) : base;
}

export function pathsEqual(a: string, b: string): boolean {
  return normalizeForComparison(a) === normalizeForComparison(b);
}

function readLinkResolvedTarget(linkPath: string): string {
  const rawTarget = fs.readlinkSync(linkPath);
  const cleaned = rawTarget.startsWith("\\\\?\\") ? rawTarget.slice(4) : rawTarget;
  return path.resolve(path.dirname(linkPath), cleaned);
}

function safeLstat(targetPath: string): fs.Stats | null {
  try {
    return fs.lstatSync(targetPath);
  } catch {
    return null;
  }
}

export function safeRemoveLink(linkPath: string): void {
  const stat = safeLstat(linkPath);
  if (!stat) return;
  if (!stat.isSymbolicLink()) {
    throw new Error(`Refusing safeRemoveLink on non-symlink path: ${linkPath}`);
  }
  try {
    fs.unlinkSync(linkPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (process.platform === "win32" && (code === "EPERM" || code === "EISDIR")) {
      fs.rmdirSync(linkPath);
      return;
    }
    throw err;
  }
}

function hasManagedMarker(dirPath: string): boolean {
  const markerPath = path.join(dirPath, MANAGED_MARKER_FILE);
  if (!fs.existsSync(markerPath)) return false;
  try {
    const parsed = JSON.parse(fs.readFileSync(markerPath, "utf8")) as Partial<ManagedMarkerPayload>;
    return parsed.managedBy === "butterfly-stack";
  } catch {
    return false;
  }
}

function createDirLink(srcDir: string, destDir: string): void {
  const absSrc = path.resolve(srcDir);
  const linkType = process.platform === "win32" ? "junction" : "dir";
  fs.symlinkSync(absSrc, destDir, linkType);
}

function createDirLinkOrFallback(
  srcDir: string,
  destDir: string,
  version: string
): { usedFallback: boolean } {
  try {
    createDirLink(srcDir, destDir);
    return { usedFallback: false };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (process.platform === "win32" && (code === "EPERM" || code === "EACCES")) {
      copyDirectoryWithMarker(srcDir, destDir, version);
      return { usedFallback: true };
    }
    throw err;
  }
}

function copyDirectoryWithMarker(srcDir: string, destDir: string, version: string): void {
  fs.cpSync(srcDir, destDir, { recursive: true, force: true });
  const payload: ManagedMarkerPayload = {
    managedBy: "butterfly-stack",
    version,
    source: path.resolve(srcDir),
  };
  fs.writeFileSync(
    path.join(destDir, MANAGED_MARKER_FILE),
    `${JSON.stringify(payload, null, 2)}\n`,
    "utf8"
  );
}

function collectRelativeFileMap(dirPath: string): Map<string, string> {
  const map = new Map<string, string>();
  function walk(currentDir: string, relPrefix: string): void {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    for (const entry of entries) {
      if (entry.name === MANAGED_MARKER_FILE) continue;
      const full = path.join(currentDir, entry.name);
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(full, rel);
      } else if (entry.isFile()) {
        map.set(rel, full);
      }
    }
  }
  walk(dirPath, "");
  return map;
}

function filesContentEqual(srcFile: string, destFile: string): boolean {
  const srcBuf = fs.readFileSync(srcFile);
  const destBuf = fs.readFileSync(destFile);
  if (srcBuf.equals(destBuf)) return true;
  if (!srcBuf.includes(0) && !destBuf.includes(0)) {
    return srcBuf.toString("utf8").replace(/\r\n/g, "\n") === destBuf.toString("utf8").replace(/\r\n/g, "\n");
  }
  return false;
}

function areDirectoriesContentEqual(srcDir: string, destDir: string): boolean {
  if (!fs.existsSync(srcDir) || !fs.existsSync(destDir)) return false;
  const srcFiles = collectRelativeFileMap(srcDir);
  const destFiles = collectRelativeFileMap(destDir);
  if (srcFiles.size !== destFiles.size) return false;
  for (const [rel, srcFull] of srcFiles.entries()) {
    const destFull = destFiles.get(rel);
    if (!destFull || !filesContentEqual(srcFull, destFull)) {
      return false;
    }
  }
  return true;
}

export function installDirectory(
  srcDir: string,
  destDir: string,
  options: {
    kind: InstallAction["kind"];
    mode: InstallMode;
    dryRun?: boolean;
    sourceRoot: string;
    version: string;
  }
): InstallAction {
  const absSrc = path.resolve(srcDir);
  const absDest = path.resolve(destDir);
  const stat = safeLstat(absDest);

  if (stat) {
    if (stat.isSymbolicLink()) {
      const existingTarget = readLinkResolvedTarget(absDest);
      if (!isPathInside(existingTarget, options.sourceRoot)) {
        return {
          kind: options.kind,
          target: absDest,
          status: "conflict",
          detail: `Existing symlink points outside ButterflyStack (${existingTarget})`,
        };
      }
      if (options.mode === "link" && pathsEqual(existingTarget, absSrc)) {
        return {
          kind: options.kind,
          target: absDest,
          status: "unchanged",
          detail: `Linked to ${absSrc}`,
        };
      }
      if (options.dryRun) {
        return {
          kind: options.kind,
          target: absDest,
          status: "planned",
          detail: `Would replace link with ${options.mode} from ${absSrc}`,
        };
      }
      safeRemoveLink(absDest);
      let usedFallback = false;
      if (options.mode === "link") {
        usedFallback = createDirLinkOrFallback(absSrc, absDest, options.version).usedFallback;
      } else {
        copyDirectoryWithMarker(absSrc, absDest, options.version);
      }
      return {
        kind: options.kind,
        target: absDest,
        status: "updated",
        detail: usedFallback
          ? "Copied directory (directory link EPERM fallback to copy)"
          : `Replaced with ${options.mode} from ${absSrc}`,
      };
    }

    if (!stat.isDirectory() || !hasManagedMarker(absDest)) {
      return {
        kind: options.kind,
        target: absDest,
        status: "conflict",
        detail: "Existing unmanaged path prevents overwrite",
      };
    }

    if (options.mode === "copy" && areDirectoriesContentEqual(absSrc, absDest)) {
      return {
        kind: options.kind,
        target: absDest,
        status: "unchanged",
        detail: "Managed copy already up to date",
      };
    }

    if (options.dryRun) {
      return {
        kind: options.kind,
        target: absDest,
        status: "planned",
        detail: `Would update managed directory (${options.mode}) from ${absSrc}`,
      };
    }

    fs.rmSync(absDest, { recursive: true, force: true });
    let usedFallback = false;
    if (options.mode === "link") {
      usedFallback = createDirLinkOrFallback(absSrc, absDest, options.version).usedFallback;
    } else {
      copyDirectoryWithMarker(absSrc, absDest, options.version);
    }
    return {
      kind: options.kind,
      target: absDest,
      status: "updated",
      detail: usedFallback
        ? "Copied directory (directory link EPERM fallback to copy)"
        : `Updated managed directory (${options.mode})`,
    };
  }

  if (options.dryRun) {
    return {
      kind: options.kind,
      target: absDest,
      status: "planned",
      detail: `Would install (${options.mode}) from ${absSrc}`,
    };
  }

  fs.mkdirSync(path.dirname(absDest), { recursive: true });
  let usedFallback = false;
  if (options.mode === "link") {
    usedFallback = createDirLinkOrFallback(absSrc, absDest, options.version).usedFallback;
  } else {
    copyDirectoryWithMarker(absSrc, absDest, options.version);
  }
  return {
    kind: options.kind,
    target: absDest,
    status: "created",
    detail: usedFallback
      ? "Copied directory (directory link EPERM fallback to copy)"
      : `Installed (${options.mode}) from ${absSrc}`,
  };
}

export function installFile(
  srcFile: string,
  destFile: string,
  options: {
    kind: InstallAction["kind"];
    mode: InstallMode;
    dryRun?: boolean;
    sourceRoot: string;
    managedMarkerSuffix?: string;
  }
): InstallAction {
  const absSrc = path.resolve(srcFile);
  const absDest = path.resolve(destFile);
  const stat = safeLstat(absDest);
  const marker = options.managedMarkerSuffix ?? "";
  const rawSrcContent = fs.readFileSync(absSrc, "utf8").replace(/\r\n/g, "\n");
  const expectedCopyContent =
    marker.length > 0
      ? `${rawSrcContent.replace(/\n+$/g, "")}\n\n${marker}\n`
      : rawSrcContent;

  if (stat) {
    if (stat.isSymbolicLink()) {
      const existingTarget = readLinkResolvedTarget(absDest);
      if (!isPathInside(existingTarget, options.sourceRoot)) {
        return {
          kind: options.kind,
          target: absDest,
          status: "conflict",
          detail: `Existing file symlink points outside ButterflyStack (${existingTarget})`,
        };
      }
      if (options.mode === "link" && pathsEqual(existingTarget, absSrc)) {
        return {
          kind: options.kind,
          target: absDest,
          status: "unchanged",
          detail: `Linked to ${absSrc}`,
        };
      }
      if (options.dryRun) {
        return {
          kind: options.kind,
          target: absDest,
          status: "planned",
          detail: `Would replace file link with ${options.mode}`,
        };
      }
      safeRemoveLink(absDest);
    } else if (stat.isFile()) {
      const current = fs.readFileSync(absDest, "utf8").replace(/\r\n/g, "\n");
      const isManaged = marker.length > 0 ? current.includes(marker) : false;
      if (!isManaged) {
        return {
          kind: options.kind,
          target: absDest,
          status: "conflict",
          detail: "Existing unmanaged file prevents overwrite",
        };
      }
      if (options.mode === "copy" && current === expectedCopyContent) {
        return {
          kind: options.kind,
          target: absDest,
          status: "unchanged",
          detail: "Managed file already up to date",
        };
      }
      if (options.dryRun) {
        return {
          kind: options.kind,
          target: absDest,
          status: "planned",
          detail: `Would update managed file (${options.mode})`,
        };
      }
      fs.unlinkSync(absDest);
    } else {
      return {
        kind: options.kind,
        target: absDest,
        status: "conflict",
        detail: "Existing non-file path prevents overwrite",
      };
    }

    // Re-create after removal
    if (options.mode === "link") {
      try {
        fs.symlinkSync(absSrc, absDest, "file");
        return {
          kind: options.kind,
          target: absDest,
          status: "updated",
          detail: `Linked to ${absSrc}`,
        };
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (process.platform === "win32" && code === "EPERM") {
          fs.writeFileSync(absDest, expectedCopyContent, "utf8");
          return {
            kind: options.kind,
            target: absDest,
            status: "updated",
            detail: "Copied file (Windows file symlink EPERM fallback)",
          };
        }
        throw err;
      }
    }

    fs.writeFileSync(absDest, expectedCopyContent, "utf8");
    return {
      kind: options.kind,
      target: absDest,
      status: "updated",
      detail: `Copied from ${absSrc}`,
    };
  }

  if (options.dryRun) {
    return {
      kind: options.kind,
      target: absDest,
      status: "planned",
      detail: `Would install file (${options.mode}) from ${absSrc}`,
    };
  }

  fs.mkdirSync(path.dirname(absDest), { recursive: true });
  if (options.mode === "link") {
    try {
      fs.symlinkSync(absSrc, absDest, "file");
      return {
        kind: options.kind,
        target: absDest,
        status: "created",
        detail: `Linked to ${absSrc}`,
      };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (process.platform === "win32" && code === "EPERM") {
        fs.writeFileSync(absDest, expectedCopyContent, "utf8");
        return {
          kind: options.kind,
          target: absDest,
          status: "created",
          detail: "Copied file (Windows file symlink EPERM fallback)",
        };
      }
      throw err;
    }
  }

  fs.writeFileSync(absDest, expectedCopyContent, "utf8");
  return {
    kind: options.kind,
    target: absDest,
    status: "created",
    detail: `Copied from ${absSrc}`,
  };
}

export function uninstallManagedDirectory(
  destDir: string,
  sourceRoot: string,
  kind: InstallAction["kind"],
  dryRun?: boolean
): InstallAction {
  const absDest = path.resolve(destDir);
  const stat = safeLstat(absDest);
  if (!stat) {
    return {
      kind,
      target: absDest,
      status: "skipped",
      detail: "Not installed",
    };
  }

  if (stat.isSymbolicLink()) {
    const existingTarget = readLinkResolvedTarget(absDest);
    if (!isPathInside(existingTarget, sourceRoot)) {
      return {
        kind,
        target: absDest,
        status: "skipped",
        detail: "Symlink points outside ButterflyStack; preserved",
      };
    }
    if (dryRun) {
      return {
        kind,
        target: absDest,
        status: "planned",
        detail: "Would remove symlink/junction",
      };
    }
    safeRemoveLink(absDest);
    return {
      kind,
      target: absDest,
      status: "removed",
      detail: "Removed symlink/junction",
    };
  }

  if (stat.isDirectory() && hasManagedMarker(absDest)) {
    if (dryRun) {
      return {
        kind,
        target: absDest,
        status: "planned",
        detail: "Would remove managed directory",
      };
    }
    fs.rmSync(absDest, { recursive: true, force: true });
    return {
      kind,
      target: absDest,
      status: "removed",
      detail: "Removed managed directory",
    };
  }

  return {
    kind,
    target: absDest,
    status: "skipped",
    detail: "Unmanaged path preserved",
  };
}

export function uninstallManagedFile(
  destFile: string,
  sourceRoot: string,
  kind: InstallAction["kind"],
  managedMarkerSuffix: string,
  dryRun?: boolean
): InstallAction {
  const absDest = path.resolve(destFile);
  const stat = safeLstat(absDest);
  if (!stat) {
    return {
      kind,
      target: absDest,
      status: "skipped",
      detail: "Not installed",
    };
  }

  if (stat.isSymbolicLink()) {
    const existingTarget = readLinkResolvedTarget(absDest);
    if (!isPathInside(existingTarget, sourceRoot)) {
      return {
        kind,
        target: absDest,
        status: "skipped",
        detail: "File symlink points outside ButterflyStack; preserved",
      };
    }
    if (dryRun) {
      return {
        kind,
        target: absDest,
        status: "planned",
        detail: "Would remove file symlink",
      };
    }
    safeRemoveLink(absDest);
    return {
      kind,
      target: absDest,
      status: "removed",
      detail: "Removed file symlink",
    };
  }

  if (stat.isFile()) {
    const content = fs.readFileSync(absDest, "utf8");
    if (!content.includes(managedMarkerSuffix)) {
      return {
        kind,
        target: absDest,
        status: "skipped",
        detail: "Unmanaged file preserved",
      };
    }
    if (dryRun) {
      return {
        kind,
        target: absDest,
        status: "planned",
        detail: "Would remove managed file",
      };
    }
    fs.unlinkSync(absDest);
    return {
      kind,
      target: absDest,
      status: "removed",
      detail: "Removed managed file",
    };
  }

  return {
    kind,
    target: absDest,
    status: "skipped",
    detail: "Unmanaged path preserved",
  };
}

export function inspectManagedDirectory(
  name: string,
  destDir: string,
  expectedSrcDir: string,
  sourceRoot: string
): DoctorCheck {
  const absDest = path.resolve(destDir);
  const absSrc = path.resolve(expectedSrcDir);
  const stat = safeLstat(absDest);

  if (!stat) {
    return {
      name,
      target: absDest,
      status: "fail",
      detail: "Missing",
    };
  }

  if (stat.isSymbolicLink()) {
    const existingTarget = readLinkResolvedTarget(absDest);
    if (!fs.existsSync(absDest)) {
      return {
        name,
        target: absDest,
        status: "fail",
        detail: `Broken link -> ${existingTarget}`,
      };
    }
    if (!isPathInside(existingTarget, sourceRoot) || !pathsEqual(existingTarget, absSrc)) {
      return {
        name,
        target: absDest,
        status: "warn",
        detail: `Link points to ${existingTarget} instead of ${absSrc}`,
      };
    }
    return {
      name,
      target: absDest,
      status: "ok",
      detail: `Linked -> ${absSrc}`,
    };
  }

  if (stat.isDirectory() && hasManagedMarker(absDest)) {
    const upToDate = areDirectoriesContentEqual(absSrc, absDest);
    return {
      name,
      target: absDest,
      status: upToDate ? "ok" : "warn",
      detail: upToDate
        ? "Managed copy up to date"
        : "Managed copy is out of date; run 'bstack doctor --fix' to refresh",
    };
  }

  return {
    name,
    target: absDest,
    status: "warn",
    detail: "Unmanaged directory exists at target",
  };
}

export function inspectManagedFile(
  name: string,
  destFile: string,
  expectedSrcFile: string,
  sourceRoot: string,
  managedMarkerSuffix: string
): DoctorCheck {
  const absDest = path.resolve(destFile);
  const absSrc = path.resolve(expectedSrcFile);
  const stat = safeLstat(absDest);

  if (!stat) {
    return {
      name,
      target: absDest,
      status: "fail",
      detail: "Missing",
    };
  }

  if (stat.isSymbolicLink()) {
    const existingTarget = readLinkResolvedTarget(absDest);
    if (!fs.existsSync(absDest)) {
      return {
        name,
        target: absDest,
        status: "fail",
        detail: `Broken file link -> ${existingTarget}`,
      };
    }
    if (!isPathInside(existingTarget, sourceRoot) || !pathsEqual(existingTarget, absSrc)) {
      return {
        name,
        target: absDest,
        status: "warn",
        detail: `File link points to ${existingTarget} instead of ${absSrc}`,
      };
    }
    return {
      name,
      target: absDest,
      status: "ok",
      detail: `Linked -> ${absSrc}`,
    };
  }

  if (stat.isFile()) {
    const content = fs.readFileSync(absDest, "utf8").replace(/\r\n/g, "\n");
    if (content.includes(managedMarkerSuffix)) {
      if (fs.existsSync(absSrc)) {
        const srcNorm = fs.readFileSync(absSrc, "utf8").replace(/\r\n/g, "\n").replace(/\n+$/g, "");
        const expected = `${srcNorm}\n\n${managedMarkerSuffix}\n`;
        if (content !== expected) {
          return {
            name,
            target: absDest,
            status: "warn",
            detail: "Managed file copy is out of date; run 'bstack doctor --fix' to refresh",
          };
        }
      }
      return {
        name,
        target: absDest,
        status: "ok",
        detail: "Managed file copy up to date",
      };
    }
    return {
      name,
      target: absDest,
      status: "warn",
      detail: "Unmanaged file exists at target",
    };
  }

  return {
    name,
    target: absDest,
    status: "warn",
    detail: "Unexpected filesystem entry at target",
  };
}
