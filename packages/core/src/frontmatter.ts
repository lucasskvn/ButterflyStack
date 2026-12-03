export type FrontmatterValue = string | Record<string, string>;

export interface ParsedFrontmatter {
  hasFrontmatter: boolean;
  data: Record<string, FrontmatterValue>;
  body: string;
  errors: string[];
}

function stripQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function foldBlockLines(lines: string[], style: ">" | ">-" | "|" | "|-"): string {
  const isFolded = style === ">" || style === ">-";
  const stripTrailing = style === ">-" || style === "|-";

  let minIndent = Infinity;
  for (const line of lines) {
    if (line.trim().length === 0) continue;
    const match = /^(\s*)/.exec(line);
    const indent = match && match[1] ? match[1].length : 0;
    if (indent < minIndent) {
      minIndent = indent;
    }
  }
  if (!Number.isFinite(minIndent)) {
    minIndent = 0;
  }

  const dedented = lines.map((line) => (line.trim().length === 0 ? "" : line.slice(minIndent)));

  let result: string;
  if (isFolded) {
    const paragraphs: string[] = [];
    let current: string[] = [];
    for (const line of dedented) {
      if (line === "") {
        if (current.length > 0) {
          paragraphs.push(current.join(" "));
          current = [];
        } else {
          paragraphs.push("");
        }
      } else {
        current.push(line.trim());
      }
    }
    if (current.length > 0) {
      paragraphs.push(current.join(" "));
    }
    result = paragraphs.join("\n");
  } else {
    result = dedented.join("\n");
  }

  return stripTrailing ? result.replace(/\n+$/g, "") : result;
}

export function parseFrontmatter(markdown: string): ParsedFrontmatter {
  const normalized = markdown.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n") && normalized !== "---") {
    return {
      hasFrontmatter: false,
      data: {},
      body: normalized,
      errors: [],
    };
  }

  const lines = normalized.split("\n");
  let closingIndex = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === "---") {
      closingIndex = i;
      break;
    }
  }

  if (closingIndex === -1) {
    return {
      hasFrontmatter: true,
      data: {},
      body: normalized,
      errors: ["Unclosed YAML frontmatter: missing closing '---' delimiter."],
    };
  }

  const yamlLines = lines.slice(1, closingIndex);
  const body = lines.slice(closingIndex + 1).join("\n");
  const data: Record<string, FrontmatterValue> = {};
  const errors: string[] = [];

  let i = 0;
  while (i < yamlLines.length) {
    const line = yamlLines[i] ?? "";
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) {
      i++;
      continue;
    }

    if (/^\s/.test(line)) {
      errors.push(`Unexpected indentation at frontmatter line ${i + 2}: "${line}"`);
      i++;
      continue;
    }

    const kvMatch = /^([A-Za-z0-9_-]+):(.*)$/.exec(line);
    if (!kvMatch) {
      errors.push(`Malformed frontmatter line ${i + 2}: "${line}"`);
      i++;
      continue;
    }

    const key = kvMatch[1] ?? "";
    const rest = (kvMatch[2] ?? "").trim();

    if (rest === ">" || rest === ">-" || rest === "|" || rest === "|-") {
      const blockLines: string[] = [];
      i++;
      while (i < yamlLines.length) {
        const nextLine = yamlLines[i] ?? "";
        if (nextLine.trim() === "" || /^\s+/.test(nextLine)) {
          blockLines.push(nextLine);
          i++;
        } else {
          break;
        }
      }
      data[key] = foldBlockLines(blockLines, rest);
      continue;
    }

    if (rest === "") {
      // Check for nested map entries
      const nested: Record<string, string> = {};
      let j = i + 1;
      let sawNested = false;
      while (j < yamlLines.length) {
        const nextLine = yamlLines[j] ?? "";
        if (nextLine.trim() === "" || nextLine.trim().startsWith("#")) {
          j++;
          continue;
        }
        if (!/^\s+/.test(nextLine)) {
          break;
        }
        sawNested = true;
        const nestedMatch = /^\s+([A-Za-z0-9_-]+):\s*(.*)$/.exec(nextLine);
        if (!nestedMatch) {
          errors.push(`Malformed nested frontmatter entry under '${key}' at line ${j + 2}: "${nextLine}"`);
        } else {
          const nestedKey = nestedMatch[1] ?? "";
          const nestedVal = nestedMatch[2] ?? "";
          nested[nestedKey] = stripQuotes(nestedVal);
        }
        j++;
      }
      data[key] = sawNested ? nested : "";
      i = j;
      continue;
    }

    data[key] = stripQuotes(rest);
    i++;
  }

  return {
    hasFrontmatter: true,
    data,
    body,
    errors,
  };
}
