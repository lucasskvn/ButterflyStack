#!/usr/bin/env node
import { handleJsonRpcMessage } from "./server.ts";

let buffer = "";

function processLine(line: string): void {
  const trimmed = line.trim();
  if (!trimmed) return;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stdout.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: `Parse error: ${msg}` },
      })}\n`
    );
    return;
  }

  const response = handleJsonRpcMessage(parsed, { defaultCwd: process.cwd() });
  if (response !== null) {
    process.stdout.write(`${JSON.stringify(response)}\n`);
  }
}

process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  buffer += chunk;
  let newlineIndex = buffer.indexOf("\n");
  while (newlineIndex !== -1) {
    const line = buffer.slice(0, newlineIndex);
    buffer = buffer.slice(newlineIndex + 1);
    processLine(line);
    newlineIndex = buffer.indexOf("\n");
  }
});

process.stdin.on("end", () => {
  if (buffer.trim().length > 0) {
    processLine(buffer);
    buffer = "";
  }
});
