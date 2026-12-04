import { describe, expect, test } from "../test-kit.ts";
import {
  BLOCK_END,
  BLOCK_START,
  hasManagedBlock,
  removeManagedBlock,
  upsertManagedBlock,
} from "../../packages/core/src/index.ts";

describe("managed-block", () => {
  test("creates a new managed block when file does not exist", () => {
    const res = upsertManagedBlock(null, "# Principles\n\nRule 1.");
    expect(res.action).toBe("create");
    expect(res.changed).toBe(true);
    expect(hasManagedBlock(res.content)).toBe(true);
    expect(res.content).toBe(`${BLOCK_START}\n# Principles\n\nRule 1.\n${BLOCK_END}\n`);
  });

  test("appends to existing user content and is idempotent on re-run", () => {
    const initialUser = "# My Project Rules\n\nAlways run tests.\n";
    const first = upsertManagedBlock(initialUser, "Core rule A");
    expect(first.action).toBe("update");
    expect(first.changed).toBe(true);
    expect(first.content).toContain("# My Project Rules");
    expect(first.content).toContain("Core rule A");

    const second = upsertManagedBlock(first.content, "Core rule A");
    expect(second.action).toBe("unchanged");
    expect(second.changed).toBe(false);
    expect(second.content).toBe(first.content);
  });

  test("updates existing block while preserving surrounding user content", () => {
    const existing = [
      "# Top User Notes",
      "",
      BLOCK_START,
      "Old Rule",
      BLOCK_END,
      "",
      "# Bottom User Notes",
      "",
    ].join("\n");

    const updated = upsertManagedBlock(existing, "New Rule");
    expect(updated.action).toBe("update");
    expect(updated.changed).toBe(true);
    expect(updated.content).toContain("# Top User Notes");
    expect(updated.content).toContain("# Bottom User Notes");
    expect(updated.content).toContain("New Rule");
    expect(updated.content).not.toContain("Old Rule");
  });

  test("removes managed block cleanly and preserves user content or signals empty", () => {
    const withUser = [
      "# Top",
      "",
      BLOCK_START,
      "Managed body",
      BLOCK_END,
      "",
      "# Bottom",
      "",
    ].join("\n");

    const removed = removeManagedBlock(withUser);
    expect(removed.changed).toBe(true);
    expect(removed.isEmpty).toBe(false);
    expect(removed.content).toBe("# Top\n\n# Bottom\n");

    const onlyManaged = `${BLOCK_START}\nManaged only\n${BLOCK_END}\n`;
    const removedEmpty = removeManagedBlock(onlyManaged);
    expect(removedEmpty.changed).toBe(true);
    expect(removedEmpty.isEmpty).toBe(true);
    expect(removedEmpty.content).toBe("");
  });

  test("throws on unpaired or malformed markers", () => {
    expect(() => upsertManagedBlock(`${BLOCK_START}\nmissing end`, "Body")).toThrow();
    expect(() => removeManagedBlock(`${BLOCK_END}\nbefore start\n${BLOCK_START}`)).toThrow();
  });
});
