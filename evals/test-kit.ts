import assert from "node:assert/strict";
import { afterEach, describe, test as nodeTest } from "node:test";
import {
  SUPPORTED_SCRIPT_RUNTIMES,
  detectCurrentRuntime,
  isRuntimeExecutable,
} from "../packages/core/src/index.ts";
import type { ScriptRuntime } from "../packages/core/src/index.ts";

export { afterEach, describe };

export function test(
  name: string,
  fn: () => void | Promise<void>,
  timeoutMs?: number
): void {
  if (timeoutMs !== undefined) {
    nodeTest(name, { timeout: timeoutMs }, fn);
  } else {
    nodeTest(name, fn);
  }
}

function detectAvailableScriptRuntimes(): ScriptRuntime[] {
  const detected = SUPPORTED_SCRIPT_RUNTIMES.filter((rt) => isRuntimeExecutable(rt));
  const current = detectCurrentRuntime();
  if (!detected.includes(current)) {
    detected.push(current);
  }
  return detected;
}

export function resolveRuntimeExecutableForTest(runtime: ScriptRuntime): string {
  return runtime === detectCurrentRuntime() ? process.execPath : runtime;
}

export const AVAILABLE_SCRIPT_RUNTIMES: readonly ScriptRuntime[] =
  detectAvailableScriptRuntimes();

interface Matchers<T> {
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toContain(expected: unknown): void;
  toBeDefined(): void;
  toBeUndefined(): void;
  toBeNull(): void;
  toBeGreaterThan(expected: number): void;
  toBeGreaterThanOrEqual(expected: number): void;
  toBeLessThan(expected: number): void;
  toBeLessThanOrEqual(expected: number): void;
  toThrow(expected?: RegExp | string): void;
}

function buildMatchers<T>(actual: T, negated: boolean): Matchers<T> {
  return {
    toBe(expected: unknown): void {
      if (negated) {
        assert.notStrictEqual(actual, expected);
      } else {
        assert.strictEqual(actual, expected);
      }
    },
    toEqual(expected: unknown): void {
      if (negated) {
        assert.notDeepStrictEqual(actual, expected);
      } else {
        assert.deepStrictEqual(actual, expected);
      }
    },
    toContain(expected: unknown): void {
      let contains = false;
      if (typeof actual === "string") {
        contains = actual.includes(String(expected));
      } else if (Array.isArray(actual)) {
        contains = actual.includes(expected);
      } else {
        assert.fail(`Expected string or array for toContain(), received ${typeof actual}`);
      }
      assert.strictEqual(
        contains,
        !negated,
        negated
          ? `Expected value not to contain ${JSON.stringify(expected)}`
          : `Expected value to contain ${JSON.stringify(expected)}`
      );
    },
    toBeDefined(): void {
      assert.strictEqual(actual !== undefined, !negated);
    },
    toBeUndefined(): void {
      assert.strictEqual(actual === undefined, !negated);
    },
    toBeNull(): void {
      assert.strictEqual(actual === null, !negated);
    },
    toBeGreaterThan(expected: number): void {
      assert.strictEqual(typeof actual === "number" && actual > expected, !negated);
    },
    toBeGreaterThanOrEqual(expected: number): void {
      assert.strictEqual(typeof actual === "number" && actual >= expected, !negated);
    },
    toBeLessThan(expected: number): void {
      assert.strictEqual(typeof actual === "number" && actual < expected, !negated);
    },
    toBeLessThanOrEqual(expected: number): void {
      assert.strictEqual(typeof actual === "number" && actual <= expected, !negated);
    },
    toThrow(expected?: RegExp | string): void {
      assert.strictEqual(typeof actual, "function");
      const fn = actual as () => unknown;
      if (negated) {
        assert.doesNotThrow(fn);
      } else if (expected instanceof RegExp) {
        assert.throws(fn, expected);
      } else if (typeof expected === "string") {
        assert.throws(fn, (err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          return message.includes(expected);
        });
      } else {
        assert.throws(fn);
      }
    },
  };
}

export function expect<T>(actual: T): Matchers<T> & { not: Matchers<T> } {
  return {
    ...buildMatchers(actual, false),
    not: buildMatchers(actual, true),
  };
}
