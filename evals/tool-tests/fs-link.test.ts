import { afterEach, describe, expect, test } from "../test-kit.ts";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  MANAGED_MARKER_FILE,
  inspectManagedDirectory,
  installDirectory,
  safeRemoveLink,
  uninstallManagedDirectory,
} from "../../packages/core/src/index.ts";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function removeTreeSafely(dir: string): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const st = fs.lstatSync(full);
    if (st.isSymbolicLink()) {
      safeRemoveLink(full);
    } else if (st.isDirectory()) {
      removeTreeSafely(full);
    }
  }
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) removeTreeSafely(dir);
  }
});

describe("fs-link safety", () => {
  test("link mode installs, stays idempotent, inspects ok, and uninstalls without touching source", () => {
    const root = makeTempDir("bstack-fslink-");
    const srcSkill = path.join(root, "repo", "skills", "demo");
    fs.mkdirSync(srcSkill, { recursive: true });
    fs.writeFileSync(path.join(srcSkill, "SKILL.md"), "# Demo Skill\n", "utf8");

    const destSkill = path.join(root, "target", ".claude", "skills", "demo");

    const first = installDirectory(srcSkill, destSkill, {
      kind: "skill",
      mode: "link",
      sourceRoot: path.join(root, "repo"),
      version: "0.1.0",
    });
    expect(first.status).toBe("created");

    const usedFallback = first.detail.includes("EPERM fallback");
    const second = installDirectory(srcSkill, destSkill, {
      kind: "skill",
      mode: "link",
      sourceRoot: path.join(root, "repo"),
      version: "0.1.0",
    });

    if (usedFallback) {
      expect(fs.existsSync(path.join(destSkill, MANAGED_MARKER_FILE))).toBe(true);
      expect(second.status).toBe("updated");
    } else {
      expect(fs.lstatSync(destSkill).isSymbolicLink()).toBe(true);
      expect(second.status).toBe("unchanged");
    }

    const check = inspectManagedDirectory("skill:demo", destSkill, srcSkill, path.join(root, "repo"));
    expect(check.status).toBe("ok");

    const removed = uninstallManagedDirectory(destSkill, path.join(root, "repo"), "skill");
    expect(removed.status).toBe("removed");
    expect(fs.existsSync(destSkill)).toBe(false);
    // Source files MUST remain intact
    expect(fs.existsSync(path.join(srcSkill, "SKILL.md"))).toBe(true);
    expect(fs.readFileSync(path.join(srcSkill, "SKILL.md"), "utf8")).toBe("# Demo Skill\n");
  });

  test("copy mode creates managed marker and uninstalls cleanly", () => {
    const root = makeTempDir("bstack-fscopy-");
    const srcSkill = path.join(root, "repo", "skills", "demo");
    fs.mkdirSync(srcSkill, { recursive: true });
    fs.writeFileSync(path.join(srcSkill, "SKILL.md"), "# Demo Skill\n", "utf8");

    const destSkill = path.join(root, "target", "skills", "demo");
    const created = installDirectory(srcSkill, destSkill, {
      kind: "skill",
      mode: "copy",
      sourceRoot: path.join(root, "repo"),
      version: "0.1.0",
    });
    expect(created.status).toBe("created");
    expect(fs.existsSync(path.join(destSkill, MANAGED_MARKER_FILE))).toBe(true);

    const check = inspectManagedDirectory("skill:demo", destSkill, srcSkill, path.join(root, "repo"));
    expect(check.status).toBe("ok");

    const removed = uninstallManagedDirectory(destSkill, path.join(root, "repo"), "skill");
    expect(removed.status).toBe("removed");
    expect(fs.existsSync(destSkill)).toBe(false);
    expect(fs.existsSync(path.join(srcSkill, "SKILL.md"))).toBe(true);
  });

  test("unmanaged directory produces conflict and is never overwritten or deleted", () => {
    const root = makeTempDir("bstack-fsconflict-");
    const srcSkill = path.join(root, "repo", "skills", "demo");
    fs.mkdirSync(srcSkill, { recursive: true });
    fs.writeFileSync(path.join(srcSkill, "SKILL.md"), "# Demo\n", "utf8");

    const destSkill = path.join(root, "target", "skills", "demo");
    fs.mkdirSync(destSkill, { recursive: true });
    fs.writeFileSync(path.join(destSkill, "CUSTOM.txt"), "keep me", "utf8");

    const res = installDirectory(srcSkill, destSkill, {
      kind: "skill",
      mode: "copy",
      sourceRoot: path.join(root, "repo"),
      version: "0.1.0",
    });
    expect(res.status).toBe("conflict");
    expect(fs.readFileSync(path.join(destSkill, "CUSTOM.txt"), "utf8")).toBe("keep me");

    const uninst = uninstallManagedDirectory(destSkill, path.join(root, "repo"), "skill");
    expect(uninst.status).toBe("skipped");
    expect(fs.existsSync(path.join(destSkill, "CUSTOM.txt"))).toBe(true);
  });
});
