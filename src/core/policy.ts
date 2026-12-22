/**
 * Pure policy: which names must never come from a dotenv file, which files to
 * read in which order, and where OpenCode's config directory lives.
 */
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Names that must never come from a dotenv file, whatever the file says.
 *
 * They control how child processes start (loader search paths, shell startup
 * hooks) or where OpenCode itself reads its config, so a stray value could run
 * arbitrary code or redirect OpenCode. This is defense-in-depth, not a
 * security boundary: the boundary is project approval, because an approved
 * `.env` can still run `!command`. The set is uppercase and lookups must
 * uppercase the key, because Windows spells `PATH` as `Path`.
 */
export const DENIED_KEYS: ReadonlySet<string> = new Set([
  "PATH",
  "NODE_OPTIONS",
  "NODE_PATH",
  "LD_PRELOAD",
  "LD_LIBRARY_PATH",
  "LD_AUDIT",
  "DYLD_INSERT_LIBRARIES",
  "DYLD_LIBRARY_PATH",
  "DYLD_FALLBACK_LIBRARY_PATH",
  "BASH_ENV",
  "ENV",
  "PROMPT_COMMAND",
  "OPENCODE_CONFIG",
  "OPENCODE_CONFIG_DIR",
]);

/**
 * Whether `target` has `key`, matching env names case-insensitively (Windows
 * spells `PATH` as `Path`, so case-sensitive lookups would miss collisions).
 */
export function hasEnvKey(target: Record<string, string | undefined>, key: string): boolean {
  const wanted = key.toUpperCase();
  return Object.keys(target).some((name) => name.toUpperCase() === wanted);
}

/**
 * The OpenCode config directory, mirroring OpenCode's own lookup:
 * `$XDG_CONFIG_HOME/opencode` when `XDG_CONFIG_HOME` is set, otherwise
 * `~/.config/opencode` on every platform (OpenCode uses the XDG-style path on
 * Windows too).
 */
export function resolveOpenCodeDir(
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): string {
  const xdg = env.XDG_CONFIG_HOME;
  if (xdg) return join(xdg, "opencode");
  return join(home, ".config", "opencode");
}

/**
 * Files to load, in precedence order (later wins): the user `.env`, then the
 * extra files from plugin options, then the project file — which is included
 * only after the project's `.opencode/.env` has been approved, because an
 * unapproved checkout must not be able to set variables that reach every
 * command.
 */
export function envFilesFor(
  opencodeDir: string,
  extraFiles: readonly string[],
  projectDir: string,
  includeProject: boolean,
): string[] {
  const files = [join(opencodeDir, ".env"), ...extraFiles];
  if (includeProject) files.push(join(projectDir, ".opencode", ".env"));
  return files;
}
