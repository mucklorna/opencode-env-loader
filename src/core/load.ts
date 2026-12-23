/**
 * Load dotenv files into a fresh value record. All side effects — reading
 * files and running `!command` values — go through injected dependencies, so
 * the logic is testable without touching the filesystem or spawning processes.
 */
import type { ParseResult } from "./parse.ts";
import { parseEnv, unwrapValue, expandValue } from "./parse.ts";
import { DENIED_KEYS } from "./policy.ts";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";

/** Outcome of loading one or more dotenv files. */
export interface LoadResult {
  /** Values to deliver, merged across files (later file wins). */
  readonly values: Record<string, string>;
  /** Keys left out, with the reason. */
  readonly skipped: readonly { key: string; reason: "denied" | "existing" }[];
  /** Human-readable diagnostics. Never contain a value. */
  readonly problems: readonly string[];
  /** Number of files that existed and were actually read. */
  readonly filesRead: number;
  /** For each applied key, the index of the last file that set it (later file wins). */
  readonly sources: Readonly<Record<string, number>>;
  /** Keys a later file re-set, collapsed per key: the first origin and the final origin. */
  readonly overridden: readonly { key: string; from: number; to: number }[];
}

/**
 * Dependencies of {@link loadEnvFiles}. All are injected so the logic can be
 * tested without touching the real filesystem or spawning processes.
 */
export interface LoadOptions {
  /**
   * The real environment: `${VAR}` references resolve against it, keys already
   * present in it are never overridden (`skipped` with reason `existing`),
   * and `!command` runs inherit it on top of the values applied so far.
   */
  readonly baseEnv?: Record<string, string | undefined>;
  /** Returns a file's content, or `undefined` when it does not exist. */
  readonly readFile?: (path: string) => string | undefined;
  /** Runs a `!command` value and returns its stdout. */
  readonly runCommand?: (command: string, env: Record<string, string>) => string;
}

/**
 * Load dotenv files, in order, into a fresh value record.
 *
 * Precedence rules, and why:
 * - a key already present in `baseEnv` is skipped, so the loader cannot
 *   shadow the real shell and cannot smuggle in `PATH`/`NODE_OPTIONS`;
 * - a key this loader set may be overridden by a later file, so an approved
 *   project file can refine the user file; the ownership check is
 *   case-insensitive to match Windows, where env names are case-insensitive;
 * - denylisted names are skipped outright.
 *
 * `!command` values run when they are applied, so `${VAR}` written after them
 * resolves from their output. A key skipped as `existing` or `denied` never
 * runs its command — the real environment already decided.
 *
 * Values are resolved as the file is walked, so `B=${A}` sees an `A` set on an
 * earlier line or file. Messages name keys only, never values.
 */
export function loadEnvFiles(files: readonly string[], options: LoadOptions = {}): LoadResult {
  const baseEnv = options.baseEnv ?? process.env;
  const readFile = options.readFile ?? readEnvFile;
  const runCommand = options.runCommand ?? runShellCommand;

  const values: Record<string, string> = {};
  const skipped: { key: string; reason: "denied" | "existing" }[] = [];
  const problems: string[] = [];
  const sources: Record<string, number> = {};
  const overridden: { key: string; from: number; to: number }[] = [];
  const overriddenByKey = new Map<string, { key: string; from: number; to: number }>();
  const sourcesUpper: Record<string, number> = {};
  let filesRead = 0;
  // Keys this loader set, so a later file may override them while a value that
  // came from the real environment stays put.
  const ownedKeys = new Set<string>();

  for (const [index, file] of files.entries()) {
    const content = readFile(file);
    if (content === undefined) continue;
    filesRead++;

    const parsed = parseEnv(content);
    problems.push(...parsed.problems.map((problem) => `${file}: ${problem}`));

    for (const entry of parsed.entries) {
      const normalizedKey = entry.key.toUpperCase();
      if (DENIED_KEYS.has(normalizedKey)) {
        skipped.push({ key: entry.key, reason: "denied" });
        continue;
      }
      if (!ownedKeys.has(normalizedKey) && baseEnv[entry.key] !== undefined) {
        skipped.push({ key: entry.key, reason: "existing" });
        continue;
      }

      const resolved = resolveEntry(entry, file, baseEnv, values, ownedKeys, runCommand);
      problems.push(...resolved.problems);
      if (resolved.value === undefined) continue;

      values[entry.key] = resolved.value;
      if (ownedKeys.has(normalizedKey)) {
        const from = sources[entry.key] ?? sourcesUpper[normalizedKey] ?? index;
        const recorded = overriddenByKey.get(normalizedKey);
        if (recorded) recorded.to = index;
        else {
          const record = { key: entry.key, from, to: index };
          overridden.push(record);
          overriddenByKey.set(normalizedKey, record);
        }
      }
      ownedKeys.add(normalizedKey);
      sources[entry.key] = index;
      sourcesUpper[normalizedKey] = index;
    }
  }

  return { values, skipped, problems, filesRead, sources, overridden };
}

/**
 * Turn one parsed entry into a value: run a `!command`, or unwrap and expand a
 * literal. `value: undefined` means "do not apply" (a failed command).
 * Problems are returned rather than thrown so one bad entry never aborts the
 * rest of the file.
 */
function resolveEntry(
  entry: ParseResult["entries"][number],
  file: string,
  baseEnv: Record<string, string | undefined>,
  values: Record<string, string>,
  ownedKeys: ReadonlySet<string>,
  runCommand: (command: string, env: Record<string, string>) => string,
): { value?: string; problems: string[] } {
  const place = `${file}: line ${entry.line}: ${entry.key}`;
  const problems: string[] = [];

  const trimmed = entry.raw.trim();
  const quote = trimmed[0];
  if ((quote === '"' || quote === "'") && !(trimmed.length >= 2 && trimmed.endsWith(quote))) {
    const hasClosing = trimmed.indexOf(quote, 1) !== -1;
    problems.push(
      hasClosing
        ? `${place} has trailing text after the closing ${quote} quote`
        : `${place} has an unterminated ${quote} quote`,
    );
  }

  const command = entry.raw.trimStart();
  if (command.startsWith("!")) {
    const shellCommand = command.slice(1).trim();
    if (shellCommand === "") {
      problems.push(`${place} has an empty !command`);
      return { problems };
    }
    try {
      return { value: runCommand(shellCommand, commandEnv(baseEnv, values, ownedKeys)).trim(), problems };
    } catch (error) {
      problems.push(`${place} !command failed (${describeFailure(error)})`);
      return { problems };
    }
  }

  const unwrapped = unwrapValue(entry.raw);
  if (!unwrapped.expand) return { value: unwrapped.value, problems };

  const expanded = expandValue(unwrapped.value, (name) => values[name] ?? baseEnv[name]);
  if (expanded.missing.length > 0) {
    problems.push(`${place} references unset ${expanded.missing.join(", ")}`);
  }
  // Apply the expanded value even when a reference was unset: an empty string
  // is the documented dotenv behavior, and the problem above flags it.
  return { value: expanded.value, problems };
}

/**
 * The environment a `!command` runs with: the real environment plus the
 * values applied so far. Keys the loader skipped (`existing`, `denied`) keep
 * their real-environment value; owned keys reflect the file, mirroring how
 * the pi version let `!command` see already-applied variables.
 */
function commandEnv(
  baseEnv: Record<string, string | undefined>,
  values: Record<string, string>,
  ownedKeys: ReadonlySet<string>,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(baseEnv)) {
    if (value !== undefined && !ownedKeys.has(key.toUpperCase())) env[key] = value;
  }
  for (const [key, value] of Object.entries(values)) {
    if (!ownedKeys.has(key.toUpperCase())) continue;
    env[key] = value;
  }
  return env;
}

/** Read a dotenv file, treating any read error as "absent". */
function readEnvFile(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

/**
 * Run a `!command` value through the platform shell with a bounded timeout.
 * stderr is ignored so a failure cannot echo a secret into diagnostics.
 */
function runShellCommand(command: string, env: Record<string, string>): string {
  return execSync(command, {
    encoding: "utf8",
    timeout: 10_000,
    stdio: ["ignore", "pipe", "ignore"],
    windowsHide: true,
    env,
  });
}

/** Describe a failure by code only: execSync messages echo the command and stderr. */
function describeFailure(error: unknown): string {
  if (error && typeof error === "object") {
    const failure = error as { status?: unknown; signal?: unknown; code?: unknown };
    if (failure.code === "ETIMEDOUT") return "timed out";
    if (typeof failure.status === "number") return `exit ${failure.status}`;
    if (typeof failure.signal === "string") return `signal ${failure.signal}`;
    if (typeof failure.code === "string") return failure.code;
  }
  return "command failed";
}
