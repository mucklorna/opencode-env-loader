# Architecture

`opencode-env-loader` is an [OpenCode](https://opencode.ai) plugin package
with four parts: a server part that loads dotenv files and delivers the
values, an RPC contract, a TUI part, and an experimental GUI part for OpenCode
Desktop. Everything in `src/core/` is pure; the wiring layers own every side
effect and receive their dependencies injected.

## Module map

| File | Responsibility |
|---|---|
| `src/core/` | Pure dotenv parsing (`parseEnv`, `unwrapValue`, `expandValue`), policy (`DENIED_KEYS`, `envFilesFor`, `resolveOpenCodeDir`), and loading (`loadEnvFiles`) with injected `readFile`/`runCommand`/`baseEnv`. Returns values with per-key file attribution; touches no environment and no OpenCode API. |
| `src/index.ts` | Server part. Loads files at setup, injects values into shells (`ctx.shell.hook("create.before")`), merges them into local MCP servers' `environment` and fills declared remote headers (`ctx.mcp.transform`), refreshes on `session.created`, requests project-file approval (`ctx.permission.assert`), registers the RPC, cleans up on unload. |
| `src/rpc.ts` | The `env-loader` contract: `status`/`reload`/`values` methods and the `updated` event. Diagnostics stay names-only; `values` is the single value-carrying method, for other plugins and clients. |
| `src/types.ts` | Pure status types (`EnvStatus`, `Origin`, `ProjectState`, `UserState`) shared by the contract and the GUI half. |
| `src/tui.ts` | TUI part: `/env` slash command with a status dialog; warning toasts for problems. |
| `gui/plugin.toml`, `gui/init.ts` | GUI part (Desktop, contract 1.22): status panel; the toggle command doubles as the `/env` slash command in the desktop composer, served over `Server.RpcAsync`; the panel also refreshes on the `rpc.env-loader.updated` event. |

Dependencies point one way:

```mermaid
flowchart LR
    TUI["TUI part (tui.ts)"] --RPC--> SRV["Server part (index.ts)"]
    GUI["GUI part (gui/)"] --RpcAsync--> SRV
    EXT["Other plugins"] --"RPC values"--> SRV
    SRV --> CORE["loadEnvFiles"]
    CORE --> PURE["Pure core (src/core/): parse · policy · load"]
    SRV -.->|injected adapters| ADP["baseEnv · readFile · runCommand · exists"]
    ADP --> CORE
```

## Delivery model (verified by spike)

The pi version wrote `process.env`; here that does not work and is not needed.
The spike against OpenCode 2.6.7 established:

1. Values written to `process.env` in `setup` never reach shell children: the
   `event.env` handed to `shell.create.before` is a snapshot taken when the
   location builds, not a live view.
2. `shell.create.before` fires for the agent's shell tool and its `event.env`
   is mutable per shell, so the wiring replaces it with
   `{ ...event.env, ...store }` (a fresh object, keeping the values the real
   environment already has).
3. MCP environment injection rides `ctx.mcp.transform`; transforms replay
   onto a fresh value, and `ctx.mcp.reload()` re-applies them when the store
   changes.
4. `setup`/`cleanup` run per location and again on every location rebuild
   (`/api/location/reload`, config edits), so the plugin instance and its
   store are the natural ownership unit.
5. The event stream a plugin sees is scoped to its location; the
   `session/{id}/shell` route bypasses the Shell hook (documented edge case).

## Lifecycle

1. **Setup** (location build): load user file + option `files`, register the
   shell hook, the MCP transform, and the RPC. Values are ready for any shell
   created afterwards.
2. **`session.created`**: refresh user values (re-read files, re-run
   `!command`), then resolve the project file:
   - `project: "always"` — load it;
   - `project: "never"` — skip it;
   - a missing file — report `missing` in the status and never prompt (the
     existence check runs per session, so a file created after startup is
     picked up on the next one);
   - default `ask` — `ctx.permission.assert({ action: "read", resources: [projectFile], save: [projectFile] })`,
     which runs the session's permission rules (`read *.env` is `ask` by
     default) and shows the standard prompt. Rejection, error, or the
     `approvalTimeout` guard counts as declined (fail closed). Once approved,
     later sessions load the file through the saved approval.
   After a refresh that changed the key set, `ctx.mcp.reload()` re-applies the
   MCP transform, and the RPC emits `updated`. A failure inside one session
   refresh is logged and does not stop the `session.created` watcher.
3. **Cleanup** (plugin unload / location rebuild): abort the session watcher
   and dispose the RPC. Nothing needs "release": values never left the
   instance's memory, and sessions share the server, so pi-style teardown
   would break other sessions.

## Design decisions

### Non-overwrite precedence

Real environment > project file > option `files` > user file: the loader
reads `[user, ...extra, project]` in order and a later file may override a
key an earlier one set (the ownership check is uppercase-normalized to match
Windows). A key already present in `baseEnv` is skipped (`existing`);
denylisted names are skipped outright (`denied`). Delivery re-checks
`event.env` case-insensitively so a value that appeared in the real
environment between load and shell creation still wins.

### Remote headers are filled, never added

`{env:VAR}` placeholders substitute to "" when the config text parses —
before plugins load — so a remote server's declared header arrives empty
whenever the variable is missing from the real environment. The transform
fills such empty values from the store but never adds headers: a third-party
endpoint receives only the keys its own config declares, so unrelated secrets
cannot leak into an outbound request. Local servers keep the add-missing
behavior for `environment` and also fill empty values the same way.

### Denylist as defense-in-depth

`DENIED_KEYS` blocks process-startup and shell-hook names (`PATH`,
`NODE_OPTIONS`, `NODE_PATH`, `LD_PRELOAD`, `LD_LIBRARY_PATH`, `LD_AUDIT`,
`DYLD_*`, `BASH_ENV`, `ENV`, `PROMPT_COMMAND`) plus OpenCode's own config
redirection (`OPENCODE_CONFIG`, `OPENCODE_CONFIG_DIR`). It is not the
security boundary — the boundary is project approval, because an approved
`.env` can run `!command`.

### Approval rides the platform

Instead of a bespoke trust flag, project loading uses `ctx.permission.assert`
with `action: "read"` and the `.env` path, so OpenCode's own default policy
(`read *.env → ask`), saved approvals, prompts, and headless semantics apply
unchanged. `project: "always" | "never"` exists for users who want no prompts.

### Diagnostics never contain values

Problems, verbose summaries, the `status` and `reload` RPC payloads, the
`updated` event, the TUI dialog, and the GUI panel carry keys, files, and
line numbers only. Problem lines are capped at five with a count of the rest.
`OPENCODE_ENV_LOADER_VERBOSE=1` (or the `verbose` option, or the variable set
inside a dotenv file) turns on the routine summary. Console output from the
plugin does not reach `opencode.log`; use the RPC `status` method for
machine-readable diagnostics. The one value-carrying surface is the `values`
RPC method for other plugins and clients: it mirrors delivery (project keys
only after approval), and no agent-facing tool exposes it.

### Deliberate non-goals

Multiline values, escape sequences, inline `#` comments, `{env:VAR}`
substitution for provider auth, env for LSP/formatters, per-session shell
scoping across locations, and asynchronous `!command` running are intentional
simplifications; see README limitations. Provider credentials in
`opencode.json` (`apiKey`, headers, `baseURL`) never see the store: OpenCode
substitutes `{env:...}` while parsing the config, before plugins load, so
those keys must come from the credential store (`/connect`), the service
environment (`opencode service set env`), or `{file:...}`. The store reaches
only shells, MCP servers, `!command` values, and the `values` RPC.

## Testing strategy

- `tests/core.test.ts` ports the pi suite onto the value-returning core:
  parsing, expansion, precedence, denylist, `!command` env, default adapters.
- `tests/wiring.test.ts` drives the server part with a fake plugin context
  (hook registration, shell injection, MCP merge with explicit-config
  precedence, project approval modes including the timeout, refresh, the
  reload RPC, logging, names-only status, cleanup) against real temporary
  files.
- `tests/gui.test.ts` and `tests/release-config.test.ts` pin structural
  contracts the runtime cannot reach in Bun: the GUI command spec, the shared
  status type, the `updated` subscription, and the release-please
  configuration.
- `bun run test:coverage` reports 100% functions and lines over `src/` (test
  files are excluded via `bunfig.toml`, which also fails the run below a 99%
  threshold so new branches must come with tests).
- `npm run typecheck` checks `src/` against `@opencode/plugin` 2.6 types;
  `npm run typecheck:gui` checks the GUI half against
  `@opencode/plugin/gui-experimental` types.
- Live verification is scripted in `CONTRIBUTING.md` (local plugin deployment
  in `plugin/`, RPC through the HTTP API).
