/**
 * env-loader — OpenCode server part.
 *
 * Loads dotenv files when the location builds and delivers the values without
 * touching `process.env` (the spike showed values set there never reach shell
 * children): every shell gets them injected through `shell.create.before`,
 * local MCP servers get them merged into `environment` via `mcp.transform`,
 * and `!command` values run with an explicit env. User values refresh on every
 * `session.created`; the project `.opencode/.env` loads only after the
 * session's permission rules approve reading it.
 */
import { Plugin } from "@opencode/plugin";
import { stat } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import {
  envFilesFor,
  formatReport,
  hasEnvKey,
  loadEnvFiles,
  resolveOpenCodeDir,
  type LoadResult,
} from "./core/index.ts";
import { EnvLoader, type EnvStatus, type Origin, type ProjectState, type UserState } from "./rpc.ts";

/** The project `.env` trust mode: ask through permissions, always, or never. */
export type ProjectMode = "ask" | "always" | "never";

/** Normalized plugin options from the `opencode.json(c)` entry. */
export interface ResolvedOptions {
  readonly project: ProjectMode;
  readonly verbose: boolean;
  readonly files: readonly string[];
  readonly approvalTimeout: number;
}

/** Injectable dependencies; the default export supplies the real ones. */
export interface EnvLoaderDeps {
  /** OpenCode config directory; defaults to {@link resolveOpenCodeDir}. */
  readonly opencodeDir?: string;
  /** The real environment; defaults to `process.env`. */
  readonly baseEnv?: Record<string, string | undefined>;
  /** Returns a file's content, or `undefined` when it does not exist. */
  readonly readFile?: (path: string) => string | undefined;
  /** Whether a file exists; defaults to a `stat` probe. */
  readonly exists?: (path: string) => Promise<boolean>;
  /** Runs a `!command` value and returns its stdout. */
  readonly runCommand?: (command: string, env: Record<string, string>) => string;
}

const DEFAULT_APPROVAL_TIMEOUT = 60_000;

/**
 * Validate the raw options object from configuration: anything that is not
 * the exact expected shape falls back to the documented default, so a typo in
 * `opencode.json(c)` cannot silently change the trust mode.
 */
export function normalizeOptions(raw: Record<string, unknown> | undefined): ResolvedOptions {
  const project: ProjectMode = raw?.project === "always" || raw?.project === "never" ? raw.project : "ask";
  const verbose = raw?.verbose === true;
  const files = Array.isArray(raw?.files)
    ? raw.files.filter((file): file is string => typeof file === "string")
    : [];
  const timeout = raw?.approvalTimeout;
  const approvalTimeout =
    typeof timeout === "number" && Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULT_APPROVAL_TIMEOUT;
  return { project, verbose, files, approvalTimeout };
}

/** Mutable per-instance state: the values to deliver and the last diagnostics. */
interface LoaderState {
  values: Record<string, string>;
  lastResult?: LoadResult;
  /** Origin label for each index of the last loaded files list. */
  originLabels: readonly Origin[];
  projectState: ProjectState;
}

/**
 * Build the per-shell hook: values reach each shell from the store at create
 * time, so a refresh between loads applies without extra wiring. A
 * replacement env object avoids polluting whatever OpenCode keeps in
 * `event.env`.
 */
function createShellInjector(getValues: () => Record<string, string>) {
  return (event: { env: Record<string, string | undefined> }): void => {
    const values = getValues();
    const additions = Object.fromEntries(
      Object.entries(values).filter(([key]) => !hasEnvKey(event.env, key)),
    );
    if (Object.keys(additions).length > 0) event.env = { ...event.env, ...additions };
  };
}

/**
 * Shape of the MCP editor the merger callback relies on; the real editor has
 * more methods, this view is all the merger touches (and what tests fake).
 */
export interface McpEditorView {
  list(): readonly [
    string,
    {
      type: string;
      environment?: Record<string, string>;
      headers?: Record<string, string>;
    },
  ][];
  update(name: string, edit: (draft: Record<string, unknown>) => void): void;
}

/**
 * Build the MCP transform: explicit config wins, so only keys absent from the
 * server's own `environment` are added. Remote servers receive no additions —
 * their `headers` only get values filled in for entries the config declares
 * empty, so a third-party endpoint never receives a key it was not pointed at.
 */
function createMcpMerger(getValues: () => Record<string, string>) {
  return (editor: McpEditorView): void => {
    const values = getValues();
    for (const [name, config] of editor.list()) {
      // `Types.DeepMutable` wraps the union so `config.type !== "local"`
      // does not narrow; the shape cast keeps the local fields reachable.
      if (config.type !== "local") {
        const headers = { ...(config.headers ?? {}) };
        if (!fillEmptyValues(headers, values)) continue;
        editor.update(name, (draft) => {
          draft.headers = headers;
        });
        continue;
      }
      const environment = { ...(config.environment ?? {}) };
      const filled = fillEmptyValues(environment, values);
      const additions = Object.fromEntries(
        Object.entries(values).filter(([key]) => !hasEnvKey(environment, key)),
      );
      if (!filled && Object.keys(additions).length === 0) continue;
      editor.update(name, (draft) => {
        draft.environment = { ...environment, ...additions };
      });
    }
  };
}

/**
 * `{env:VAR}` placeholders substitute to "" when the config text is parsed —
 * before plugins load — whenever the variable is missing from the real
 * environment. Fill them from the store: an empty value is the request, a
 * literal value always wins and is never overwritten.
 */
function fillEmptyValues(record: Record<string, string>, values: Record<string, string>): boolean {
  let filled = false;
  for (const [name, value] of Object.entries(record)) {
    if (value !== "") continue;
    const match = Object.keys(values).find((candidate) => candidate.toUpperCase() === name.toUpperCase());
    if (match === undefined) continue;
    const resolved = values[match];
    if (resolved === undefined) continue;
    record[name] = resolved;
    filled = true;
  }
  return filled;
}

/**
 * Approve the project file through the session's own permission rules:
 * `read *.env` is `ask` by default, so the user gets the standard prompt and
 * "Allow always" persists the approval for the project. A rejection, an
 * error, or a timeout (headless runs with nobody to ask) counts as declined
 * and fails closed. A missing file is never prompted for: nothing is there
 * to trust, and the status reports `missing` instead.
 */
function createProjectGate(
  assert: (input: {
    sessionID: string;
    action: "read";
    resources: string[];
    save: string[];
  }) => Promise<void>,
  exists: (path: string) => Promise<boolean>,
  options: ResolvedOptions,
  projectFile: string,
  state: LoaderState,
): (sessionID: string) => Promise<boolean> {
  return async (sessionID) => {
    if (state.projectState === "approved") return true;
    if (options.project === "never") return false;
    if (!(await exists(projectFile))) {
      state.projectState = "missing";
      return false;
    }
    if (options.project === "always") {
      state.projectState = "approved";
      return true;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        assert({ sessionID, action: "read", resources: [projectFile], save: [projectFile] }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("approval timed out")), options.approvalTimeout);
        }),
      ]);
      state.projectState = "approved";
      return true;
    } catch {
      state.projectState = "declined";
      console.warn(`env-loader: ${projectFile} was not approved, project variables are not applied`);
      return false;
    } finally {
      clearTimeout(timer);
    }
  };
}

/** Build the plugin definition with injectable dependencies for tests. */
export function defineEnvLoader(deps: EnvLoaderDeps = {}) {
  return Plugin.define({
    id: "env-loader",
    async setup(ctx) {
      const options = normalizeOptions(ctx.options as Record<string, unknown> | undefined);
      const directory = ctx.location.directory;
      const opencodeDir = deps.opencodeDir ?? resolveOpenCodeDir(deps.baseEnv);
      const baseEnv = deps.baseEnv ?? process.env;
      const userFile = join(opencodeDir, ".env");
      const projectFile = join(directory, ".opencode", ".env");
      const fileExists =
        deps.exists ??
        (async (path: string) => {
          try {
            await stat(path);
            return true;
          } catch {
            return false;
          }
        });
      const extraFiles = options.files.map((file) =>
        isAbsolute(file) ? file : resolve(directory, file),
      );

      const state: LoaderState = {
        values: {},
        originLabels: [],
        projectState: options.project === "never" ? "disabled" : (await fileExists(projectFile)) ? "pending" : "missing",
      };

      const loadFiles = (files: readonly string[]) =>
        loadEnvFiles(files, { baseEnv, readFile: deps.readFile, runCommand: deps.runCommand });

      const isVerbose = (result: LoadResult) =>
        options.verbose ||
        baseEnv.OPENCODE_ENV_LOADER_VERBOSE === "1" ||
        result.values.OPENCODE_ENV_LOADER_VERBOSE === "1";

      const load = (includeProject: boolean) => {
        const files = envFilesFor(opencodeDir, extraFiles, directory, includeProject);
        const labels: readonly Origin[] = files.map((_, index) =>
          index === 0 ? "user" : includeProject && index === files.length - 1 ? "project" : "extra",
        );
        return { result: loadFiles(files), labels };
      };

      const apply = (result: LoadResult, labels: readonly Origin[]) => {
        state.values = result.values;
        state.lastResult = result;
        state.originLabels = labels;
        for (const notification of formatReport(result, isVerbose(result))) {
          if (notification.level === "warning") console.warn(notification.message);
          else console.info(notification.message);
        }
      };

      const status = async (): Promise<EnvStatus> => ({
        applied: [...new Set(Object.keys(state.values))].sort(),
        sources: Object.fromEntries(
          Object.entries(state.lastResult?.sources ?? {}).map(([key, index]) => [
            key,
            state.originLabels[index] ?? "extra",
          ]),
        ),
        overridden: (state.lastResult?.overridden ?? []).map((entry) => ({
          key: entry.key,
          from: state.originLabels[entry.from] ?? "extra",
          to: state.originLabels[entry.to] ?? "extra",
        })),
        skipped: state.lastResult?.skipped ?? [],
        problems: state.lastResult?.problems ?? [],
        filesRead: state.lastResult?.filesRead ?? 0,
        user: (await fileExists(userFile)) ? "loaded" : "missing",
        project: state.projectState,
      });

      const initial = load(false);
      apply(initial.result, initial.labels);

      const controller = new AbortController();
      const getValues = () => state.values;
      const shellInjector = createShellInjector(getValues);
      const mcpMerger = createMcpMerger(getValues);

      await ctx.shell.hook("create.before", shellInjector);
      await ctx.mcp.transform(mcpMerger);

      let mcpSnapshot = "";
      /** Re-apply MCP config only when the delivered key set actually changed. */
      const syncMcp = async () => {
        const snapshot = JSON.stringify(Object.keys(state.values).sort());
        if (snapshot === mcpSnapshot) return;
        mcpSnapshot = snapshot;
        await ctx.mcp.reload();
      };

      const requestProject = createProjectGate(
        (input) =>
          ctx.permission.assert({
            sessionID: input.sessionID,
            action: input.action,
            resources: input.resources,
            save: input.save,
          }),
        fileExists,
        options,
        projectFile,
        state,
      );

      const registration = await ctx.rpc.register(EnvLoader, {
        status: async () => status(),
        reload: async () => {
          const { result, labels } = load(state.projectState === "approved");
          apply(result, labels);
          await syncMcp();
          const current = await status();
          await emitUpdated(current);
          return current;
        },
        values: async () => ({ ...state.values }),
      });

      async function emitUpdated(current: EnvStatus) {
        await registration.events.emit("updated", current);
      }

      const onSessionCreated = async (sessionID: string) => {
        const approved = await requestProject(sessionID);
        const { result, labels } = load(approved);
        apply(result, labels);
        await syncMcp();
        await emitUpdated(await status());
      };

      void (async () => {
        try {
          for await (const event of ctx.event.subscribe({
            types: ["session.created"],
            signal: controller.signal,
          })) {
            if (controller.signal.aborted) return;
            try {
              await onSessionCreated(event.data.sessionID);
            } catch (error) {
              console.warn(`env-loader: session refresh failed (${String(error)})`);
            }
          }
        } catch (error) {
          if (controller.signal.aborted) return;
          console.warn(`env-loader: session watch failed (${String(error)})`);
        }
      })();

      return () => {
        controller.abort();
        void registration.dispose();
      };
    },
  });
}

/** The plugin definition with real dependencies: ready for OpenCode's plugin loader. */
export default defineEnvLoader();
