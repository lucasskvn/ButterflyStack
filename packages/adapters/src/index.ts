import { antigravityAdapter } from "./antigravity.ts";
import { claudeAdapter } from "./claude.ts";
import { codexAdapter } from "./codex.ts";
import { cursorAdapter } from "./cursor.ts";
import { geminiAdapter } from "./gemini.ts";
import type { AdapterContext, AgentAdapter } from "./types.ts";

export type { AdapterContext, AgentAdapter };

export const ALL_ADAPTERS: readonly AgentAdapter[] = [
  antigravityAdapter,
  claudeAdapter,
  cursorAdapter,
  codexAdapter,
  geminiAdapter,
];

export function resolveAdapter(name: string): AgentAdapter | null {
  const key = name.trim().toLowerCase();
  for (const adapter of ALL_ADAPTERS) {
    if (adapter.id === key || adapter.aliases.includes(key)) {
      return adapter;
    }
  }
  return null;
}

export function resolveAdapters(spec: string): AgentAdapter[] {
  const trimmed = spec.trim();
  if (trimmed.length === 0) {
    throw new Error("Target specification cannot be empty.");
  }

  if (trimmed.toLowerCase() === "all") {
    return [...ALL_ADAPTERS];
  }

  const seen = new Set<string>();
  const resolved: AgentAdapter[] = [];

  for (const part of trimmed.split(",")) {
    const token = part.trim();
    if (!token) continue;
    if (token.toLowerCase() === "all") {
      return [...ALL_ADAPTERS];
    }
    const adapter = resolveAdapter(token);
    if (!adapter) {
      const available = ALL_ADAPTERS.map((a) => a.id).join(", ");
      throw new Error(`Unknown target '${token}'. Available targets: ${available}, all`);
    }
    if (!seen.has(adapter.id)) {
      seen.add(adapter.id);
      resolved.push(adapter);
    }
  }

  if (resolved.length === 0) {
    throw new Error("No valid targets specified.");
  }

  return resolved;
}
