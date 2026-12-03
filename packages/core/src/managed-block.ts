export const BLOCK_START = "<!-- butterfly-stack:start -->";
export const BLOCK_END = "<!-- butterfly-stack:end -->";

export function hasManagedBlock(content: string): boolean {
  const normalized = content.replace(/\r\n/g, "\n");
  return normalized.includes(BLOCK_START) && normalized.includes(BLOCK_END);
}

function locateMarkers(normalized: string): { startIdx: number; endIdx: number } | null {
  const startIdx = normalized.indexOf(BLOCK_START);
  const endIdx = normalized.indexOf(BLOCK_END);

  if (startIdx === -1 && endIdx === -1) {
    return null;
  }
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(
      "Malformed managed block markers: found unpaired or misordered butterfly-stack markers."
    );
  }
  const secondStart = normalized.indexOf(BLOCK_START, startIdx + BLOCK_START.length);
  const secondEnd = normalized.indexOf(BLOCK_END, endIdx + BLOCK_END.length);
  if (secondStart !== -1 || secondEnd !== -1) {
    throw new Error("Malformed managed block markers: found duplicate butterfly-stack markers.");
  }
  return { startIdx, endIdx };
}

export function upsertManagedBlock(
  existingContent: string | null,
  blockBody: string
): { content: string; changed: boolean; action: "create" | "update" | "unchanged" } {
  const cleanBody = blockBody.replace(/\r\n/g, "\n").trim();
  const renderedBlock = `${BLOCK_START}\n${cleanBody}\n${BLOCK_END}`;

  if (existingContent === null) {
    return {
      content: `${renderedBlock}\n`,
      changed: true,
      action: "create",
    };
  }

  const normalized = existingContent.replace(/\r\n/g, "\n");
  const markers = locateMarkers(normalized);

  if (!markers) {
    const trimmed = normalized.replace(/\n+$/g, "");
    const nextContent =
      trimmed.length === 0 ? `${renderedBlock}\n` : `${trimmed}\n\n${renderedBlock}\n`;
    return {
      content: nextContent,
      changed: nextContent !== normalized,
      action: "update",
    };
  }

  const before = normalized.slice(0, markers.startIdx);
  const after = normalized.slice(markers.endIdx + BLOCK_END.length);
  const nextRaw = `${before}${renderedBlock}${after}`;
  const nextContent = nextRaw.endsWith("\n") ? nextRaw : `${nextRaw}\n`;

  if (nextContent === normalized) {
    return {
      content: normalized,
      changed: false,
      action: "unchanged",
    };
  }

  return {
    content: nextContent,
    changed: true,
    action: "update",
  };
}

export function removeManagedBlock(
  existingContent: string
): { content: string; changed: boolean; isEmpty: boolean } {
  const normalized = existingContent.replace(/\r\n/g, "\n");
  const markers = locateMarkers(normalized);
  if (!markers) {
    const trimmed = normalized.trim();
    return {
      content: normalized,
      changed: false,
      isEmpty: trimmed.length === 0,
    };
  }

  const before = normalized.slice(0, markers.startIdx).replace(/\n+$/g, "");
  const after = normalized.slice(markers.endIdx + BLOCK_END.length).replace(/^\n+/g, "");

  let combined = "";
  if (before.length > 0 && after.length > 0) {
    combined = `${before}\n\n${after}`;
  } else if (before.length > 0) {
    combined = before;
  } else if (after.length > 0) {
    combined = after;
  }

  const finalContent = combined.trim().length === 0 ? "" : `${combined.replace(/\n+$/g, "")}\n`;
  return {
    content: finalContent,
    changed: true,
    isEmpty: finalContent.length === 0,
  };
}
