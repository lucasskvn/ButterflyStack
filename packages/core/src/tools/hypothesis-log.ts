import fs from "node:fs";
import path from "node:path";

export type HypothesisStatus = "open" | "confirmed" | "disproved";

export interface HypothesisEntry {
  id: string;
  claim: string;
  prediction: string;
  observed: string;
  status: HypothesisStatus;
  probeReverted: boolean;
  updatedAt: string;
}

export interface HypothesisLogResult {
  action: "list" | "add" | "update" | "clear";
  stateFile: string;
  ok: boolean;
  entries: HypothesisEntry[];
  entry?: HypothesisEntry;
  error?: string;
}

function resolveLedgerPath(cwd: string, explicitStateFile?: string): string {
  if (explicitStateFile) {
    return path.resolve(explicitStateFile);
  }
  return path.join(path.resolve(cwd), ".butterfly", "hypotheses.json");
}

function loadEntries(stateFile: string): HypothesisEntry[] {
  if (!fs.existsSync(stateFile)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFile, "utf8")) as unknown;
    return Array.isArray(parsed) ? (parsed as HypothesisEntry[]) : [];
  } catch {
    return [];
  }
}

function saveEntries(stateFile: string, entries: HypothesisEntry[]): void {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, `${JSON.stringify(entries, null, 2)}\n`, "utf8");
}

export function manageHypothesisLog(options: {
  cwd: string;
  action: "list" | "add" | "update" | "clear";
  id?: string;
  claim?: string;
  prediction?: string;
  observed?: string;
  status?: HypothesisStatus;
  probeReverted?: boolean;
  stateFile?: string;
}): HypothesisLogResult {
  const absCwd = path.resolve(options.cwd);
  const stateFile = resolveLedgerPath(absCwd, options.stateFile);

  if (options.action === "clear") {
    if (fs.existsSync(stateFile)) {
      fs.unlinkSync(stateFile);
    }
    return {
      action: "clear",
      stateFile,
      ok: true,
      entries: [],
    };
  }

  const entries = loadEntries(stateFile);

  if (options.action === "list") {
    return {
      action: "list",
      stateFile,
      ok: true,
      entries,
    };
  }

  if (options.action === "add") {
    const claim = options.claim?.trim();
    if (!claim) {
      return {
        action: "add",
        stateFile,
        ok: false,
        entries,
        error: "Hypothesis 'claim' is required for 'add'.",
      };
    }
    const nextId = options.id?.trim() || `H${entries.length + 1}`;
    if (entries.some((e) => e.id === nextId)) {
      return {
        action: "add",
        stateFile,
        ok: false,
        entries,
        error: `Hypothesis '${nextId}' already exists.`,
      };
    }
    const entry: HypothesisEntry = {
      id: nextId,
      claim,
      prediction: options.prediction?.trim() ?? "",
      observed: options.observed?.trim() ?? "",
      status: options.status ?? "open",
      probeReverted: options.probeReverted ?? true,
      updatedAt: new Date().toISOString(),
    };
    const updated = [...entries, entry];
    saveEntries(stateFile, updated);
    return {
      action: "add",
      stateFile,
      ok: true,
      entries: updated,
      entry,
    };
  }

  const targetId = options.id?.trim();
  if (!targetId) {
    return {
      action: "update",
      stateFile,
      ok: false,
      entries,
      error: "Hypothesis 'id' is required for 'update'.",
    };
  }

  const idx = entries.findIndex((e) => e.id === targetId);
  if (idx === -1) {
    return {
      action: "update",
      stateFile,
      ok: false,
      entries,
      error: `Hypothesis '${targetId}' not found.`,
    };
  }

  const prev = entries[idx];
  if (!prev) {
    return {
      action: "update",
      stateFile,
      ok: false,
      entries,
      error: `Hypothesis '${targetId}' not found.`,
    };
  }

  const nextEntry: HypothesisEntry = {
    id: prev.id,
    claim: options.claim?.trim() ?? prev.claim,
    prediction: options.prediction?.trim() ?? prev.prediction,
    observed: options.observed?.trim() ?? prev.observed,
    status: options.status ?? prev.status,
    probeReverted: options.probeReverted ?? prev.probeReverted,
    updatedAt: new Date().toISOString(),
  };

  const nextEntries = [...entries];
  nextEntries[idx] = nextEntry;
  saveEntries(stateFile, nextEntries);

  return {
    action: "update",
    stateFile,
    ok: true,
    entries: nextEntries,
    entry: nextEntry,
  };
}
