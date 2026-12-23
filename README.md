# @mucklorna/opencode-env-loader

[![CI](https://github.com/mucklorna/opencode-env-loader/actions/workflows/ci.yml/badge.svg)](https://github.com/mucklorna/opencode-env-loader/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![OpenCode plugin](https://img.shields.io/badge/opencode-plugin-blue)](https://opencode.ai/docs/plugins/)
[![npm version](https://img.shields.io/npm/v/@mucklorna/opencode-env-loader)](https://www.npmjs.com/package/@mucklorna/opencode-env-loader)
[![npm downloads](https://img.shields.io/npm/dw/@mucklorna/opencode-env-loader)](https://www.npmjs.com/package/@mucklorna/opencode-env-loader)
[![OpenSSF Scorecard](https://api.scorecard.dev/badge/github.com/mucklorna/opencode-env-loader)](https://scorecard.dev/viewer/?uri=github.com%2Fmucklorna%2Fopencode-env-loader)
[![Tests](https://img.shields.io/badge/tests-83%20passing-brightgreen)](tests)
[![Coverage](https://img.shields.io/badge/coverage-100%25-brightgreen)](bunfig.toml)
[![Runtime: Bun >=1.4](https://img.shields.io/badge/runtime-Bun%20%3E%3D1.4-black?logo=bun&logoColor=white)](https://bun.sh)
[![TypeScript: strict](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](package.json)
[![Platforms](https://img.shields.io/badge/platform-Linux%20%7C%20Windows%20%7C%20macOS-blue)](https://github.com/mucklorna/opencode-env-loader/actions/workflows/ci.yml)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-fe5196?logo=conventionalcommits&logoColor=white)](https://conventionalcommits.org)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

Load dotenv files into [OpenCode](https://opencode.ai) sessions. The values
reach the shell tool (so CLIs such as `glab`, `gh`, and `terraform` see them)
and MCP servers, scoped to the plugin: they never touch your operating
system's environment, are refreshed on every session start, and disappear
when the plugin unloads. Other plugins read the same values through the
`env-loader` RPC.

One plugin covers all OpenCode clients: the server part runs in the shared
server used by the CLI, the TUI, and OpenCode Desktop; the TUI part adds the
`/env` command; the GUI part adds an "Env Loader" panel to Desktop.

> **Using the [pi](https://pi.dev) coding agent too?** The same extension
> exists for it as [`pi-env-loader`](https://github.com/mucklorna/pi-env-loader)
> ([npm](https://www.npmjs.com/package/pi-env-loader)) — same dotenv format,
> same precedence rules, adapted to pi's extension API.

## Why

OpenCode has no built-in way to inject environment variables for a session,
and values set on `process.env` from a plugin never reach shell children (the
shell hook receives a snapshot). This plugin keeps the values in its own
state and delivers them at the point of use — the per-shell hook, the MCP
config transform, and an explicit env for `!command` values.

## Install

Requires OpenCode 2.6 or newer.

Globally, for every project — the command registers the package in the global
config (`~/.config/opencode/opencode.json(c)`):

```sh
opencode plugin add @mucklorna/opencode-env-loader
```

Check, update, and remove global installs with `opencode plugin check`,
`opencode plugin update`, and `opencode plugin remove`.

From npm, in `opencode.json(c)`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["@mucklorna/opencode-env-loader"]
}
```

From GitHub:

```jsonc
{
  "plugins": ["git+https://github.com/mucklorna/opencode-env-loader"]
}
```

Local checkout without publishing:

```jsonc
{
  "plugins": [{ "package": "./plugin", "options": { "verbose": true } }]
}
```

## Files

| File | Read when |
|---|---|
| `~/.config/opencode/.env` | always (`$XDG_CONFIG_HOME` is honored) |
| `files` option paths | always, after the user file |
| `<project>/.opencode/.env` | after the session's permission rules approve reading it; a missing file is never prompted for and reports as `missing` |

Extra files and the project path can be overridden through plugin options
(see [Options](#options)). The project file rides OpenCode's own permission
system: `read *.env` is `ask` by default, so the user gets the standard
"Allow once / Always" prompt; "Always" saves the approval for the project.

## Format

```dotenv
# comment
KEY=value
export KEY2="a b"
KEY3=${KEY}              # ${VAR} expansion from what is already set
SECRET=!pass show x/y    # !command: run it and use stdout
```

- `#` comments, blank lines, and an optional `export` prefix (followed by a
  space or tab).
- Key names match `[A-Za-z_][A-Za-z0-9_]*`; other names are reported, not
  silently skipped.
- Single quotes mean a literal (no expansion); double quotes and unquoted
  values expand `${VAR}`.
- A missing `${VAR}` becomes an empty string and is reported. Repeated
  references to the same missing name are reported once.
- An unterminated quote — or trailing text after a closing quote — is
  reported. The value is kept as written.
- Escapes are kept literally: `"a\nb"` yields `a\nb`. Use single quotes for a
  literal `${VAR}`.
- A value that is entirely `!command` runs when it is applied, and its
  trimmed stdout is used. `!command` runs with the real environment plus the
  values applied so far, with a 10-second timeout per command. A failed
  command is reported by exit code, signal, or error code only — never the
  command text or stderr.

## Precedence and lifecycle

Real environment > project file > option `files` > user file. The loader
reads the files in that order — user file first, project file last — and a
later file may refine a key an earlier one set. A value already present in
the environment is never overwritten, which also protects `PATH` and
`NODE_OPTIONS`; denylisted names are skipped outright.

```dotenv
# ~/.config/opencode/.env (user file, read first)
DEPLOY_HOST=https://global.example

# <project>/.opencode/.env (project file, read last — wins)
DEPLOY_HOST=https://project.example
```

The shell tool, local MCP servers, and the `values` RPC see
`https://project.example`; `/env` groups the key under "Project file" and
flags the replacement in `Overridden: DEPLOY_HOST (user → project)`.

On every session start the loader re-reads the files and refreshes the values
it owns, so edits and rotated secrets take effect on the next session (or via
the `/env` reload through RPC). The project file is resolved on the first
session that can ask for approval. When the plugin unloads (config reload,
location rebuild), everything it kept is dropped.

### Where the values reach

| Surface | Mechanism |
|---|---|
| Shell tool | `shell.create.before`: keys absent from the shell env are added per shell |
| Local MCP servers | `mcp.transform`: keys absent from the server's `environment` are added; explicit config wins |
| Remote MCP servers | `mcp.transform`: header entries the config declares **empty** are filled from the store; headers are never added, so a remote endpoint receives only the keys its config explicitly declares |
| `!command` values | run with the real environment plus the values applied so far |
| Provider auth (`{env:VAR}` in config) | not covered — OpenCode resolves config variables before plugins load; use `{file:...}` for secrets there |
| LSP / formatters | not covered |

## Options

```jsonc
{
  "plugins": [
    {
      "package": "@mucklorna/opencode-env-loader",
      "options": {
        "project": "ask",
        "verbose": false,
        "files": ["~/work/extra.env"],
        "approvalTimeout": 60000
      }
    }
  ]
}
```

| Option | Default | Meaning |
|---|---|---|
| `project` | `"ask"` | Whether `<project>/.opencode/.env` loads: `ask` prompts through permissions, `always` loads without asking, `never` disables it (useful headless) |
| `verbose` | `false` | Show the routine summary (applied/skipped), not only problems |
| `files` | `[]` | Extra dotenv files, loaded after the user file, before the project file; relative paths resolve from the project |
| `approvalTimeout` | `60000` | How long the project-read approval may take before the file is skipped |

Values that do not match the documented shape fall back to the default, so a
typo in the config cannot silently change the trust mode.

`OPENCODE_ENV_LOADER_VERBOSE=1` also turns on the summary; it can be set
inside a dotenv file — the flag is checked after applying.

## RPC and UI

The server part registers the `env-loader` RPC with three methods and an
`updated` event. `status` and `reload` carry names-only diagnostics — key
names, per-key origin (`user` / `extra` / `project`), keys overridden by a
later file, files read, problems — and `/env` plus the Desktop panel group by
origin and flag overrides. `values` returns the applied key→value map to
other plugins and clients. Clients can call it over HTTP:

```sh
opencode api post "/api/rpc/env-loader/status" --data '{"input":{}}'
```

- **TUI**: `/env` (also in the palette) shows the status dialog; problems
  arrive as warning toasts.
- **Desktop (experimental)**: the "Env Loader" panel lists applied and
  skipped keys, with a Refresh button; enable it in Settings → Extensions →
  Plugins.

### Reading values from other plugins

Import the contract and call `values` — from a server part through
`ctx.rpc(EnvLoader)`, from a TUI part through `context.client.rpc(EnvLoader)`
(see the [RPC docs](https://opencode.ai/docs/build/plugins/rpc)):

```ts
import { EnvLoader } from "@mucklorna/opencode-env-loader/rpc";

const loader = ctx.rpc(EnvLoader);
const values = await loader.values({});
```

The map mirrors delivery exactly: the real environment stays untouched, and
project keys are absent until their file is approved. env-loader registers no
agent-facing tool, so the model itself cannot pull the map.

## Safety

- Denylisted names are skipped: `PATH`, `NODE_OPTIONS`, `NODE_PATH`,
  `LD_PRELOAD`, `LD_LIBRARY_PATH`, `LD_AUDIT`, `DYLD_INSERT_LIBRARIES`,
  `DYLD_LIBRARY_PATH`, `DYLD_FALLBACK_LIBRARY_PATH`, `BASH_ENV`, `ENV`,
  `PROMPT_COMMAND`, `OPENCODE_CONFIG`, `OPENCODE_CONFIG_DIR`.
- The denylist is best-effort defense-in-depth, not the security boundary:
  an approved project can still run `!command`. The boundary is the project
  approval.
- Messages, RPC payloads, and UI surfaces name keys only, never values.
- `process.env` of the OpenCode server is never written, so unrelated server
  processes (providers, LSP, formatters) do not receive the variables.
- The shared server can host several locations; values of one location can
  reach shells created in another location on the same server. See
  [SECURITY.md](SECURITY.md).

## Known limitations

- An inline `#` after a value is kept as part of it: `K=v # note` yields
  `v # note`.
- A read error other than "file missing" (for example, permissions) is
  treated as absent, silently.
- `!command` runs synchronously, sequentially, with a 10-second timeout per
  command (no total budget).
- No multiline values and no escape sequences.
- MCP environments are re-applied when the key set changes; connections are
  re-established only when OpenCode reconciles the servers.
- `session/{id}/shell` messages bypass the Shell hook and do not receive the
  values; the agent's shell tool does.
- Console output of the server part does not reach `opencode.log`; use the
  `status` RPC for diagnostics.
- The GUI part targets the experimental Desktop contract `1.22`.

## Develop

```bash
git clone https://github.com/mucklorna/opencode-env-loader.git
cd opencode-env-loader
npm install
bun test
bun run test:coverage
npm run typecheck
npm run typecheck:gui
```

| Path | What |
|---|---|
| `src/core/` | Pure dotenv parsing, policy, and loading (no OpenCode imports) |
| `src/index.ts` | Server part: delivery hooks, MCP transform, session refresh, project approval |
| `src/rpc.ts` | The `env-loader` RPC contract |
| `src/tui.ts` | TUI part: `/env` command and warning toasts |
| `gui/` | GUI part (OpenCode Desktop) |
| `plugin/` | Generated local deployment (`npm run build:local`), not committed |

`tests/core.test.ts` covers the pure core with injected dependencies;
`tests/wiring.test.ts` drives the server part with a fake plugin context and
temporary files, including the option validation. Coverage is measured with
`bun run test:coverage` at 100% functions and lines; `bunfig.toml` fails the
run below 99% so new branches must come with tests. Live verification against a
running OpenCode is scripted in
[CONTRIBUTING.md](CONTRIBUTING.md). See
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the module map, the verified
delivery model, and design decisions.

## License

[MIT](LICENSE)
