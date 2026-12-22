/**
 * Pure dotenv parsing: line splitting, key validation, quote handling, and
 * `${VAR}` expansion. No filesystem, no environment, no OpenCode imports.
 */

/** A syntactically valid `KEY=VALUE` line, before quote/expansion handling. */
export interface ParsedEntry {
  key: string;
  /** Raw text after `=`, not yet unquoted or expanded. */
  raw: string;
  /** 1-based line number, for diagnostics. */
  line: number;
}

/** Result of parsing dotenv content. */
export interface ParseResult {
  readonly entries: readonly ParsedEntry[];
  readonly problems: readonly string[];
}

const KEY_PATTERN = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;
const REFERENCE_PATTERN = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

/**
 * Parse dotenv content into ordered entries.
 *
 * Supports blank lines, `#` comments, an optional `export` prefix followed by
 * whitespace, and any value after the first `=` (so URLs keep their query
 * strings). Quote handling and `${VAR}` expansion happen later, in
 * {@link unwrapValue} and {@link expandValue}, keeping parsing pure and cheap
 * to test.
 */
export function parseEnv(content: string): ParseResult {
  const entries: ParsedEntry[] = [];
  const problems: string[] = [];
  const lines = content.split(/\r\n|\n|\r/);
  for (let index = 0; index < lines.length; index++) {
    const text = lines[index];
    if (text === undefined) continue;
    const line = text.trim();
    if (line === "" || line.startsWith("#")) continue;
    const body = line.replace(/^export\s+/, "").trim();
    const match = KEY_PATTERN.exec(body);
    const key = match?.[1];
    const raw = match?.[2];
    if (!match || key === undefined || raw === undefined) {
      problems.push(`line ${index + 1}: not a KEY=VALUE pair`);
      continue;
    }
    entries.push({ key, raw, line: index + 1 });
  }
  return { entries, problems };
}

/**
 * Strip matching quotes from a raw value.
 *
 * Single quotes mean a literal (no `${VAR}` expansion); double quotes and
 * unquoted values allow expansion. Unquoted values are trimmed because a
 * trailing space in a config file is almost always accidental.
 */
export function unwrapValue(raw: string): { value: string; expand: boolean } {
  if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
    return { value: raw.slice(1, -1), expand: true };
  }
  if (raw.length >= 2 && raw.startsWith("'") && raw.endsWith("'")) {
    return { value: raw.slice(1, -1), expand: false };
  }
  return { value: raw.trim(), expand: true };
}

/**
 * Replace `${NAME}` references using `lookup`.
 *
 * A missing name becomes an empty string and is reported once in `missing`,
 * matching common dotenv behavior: a silent literal `${NAME}` would otherwise
 * reach a command as if it were the value.
 */
export function expandValue(
  value: string,
  lookup: (name: string) => string | undefined,
): { value: string; missing: string[] } {
  const missing: string[] = [];
  const seen = new Set<string>();
  const expanded = value.replace(REFERENCE_PATTERN, (_match, name: string) => {
    const found = lookup(name);
    if (found === undefined) {
      if (!seen.has(name)) {
        seen.add(name);
        missing.push(name);
      }
      return "";
    }
    return found;
  });
  return { value: expanded, missing };
}
