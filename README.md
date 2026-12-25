# @mucklorna/opencode-env-loader

[![CI](https://github.com/mucklorna/opencode-env-loader/actions/workflows/ci.yml/badge.svg)](https://github.com/mucklorna/opencode-env-loader/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![OpenCode plugin](https://img.shields.io/badge/opencode-plugin-blue)](https://opencode.ai/docs/plugins/)
[![npm version](https://img.shields.io/npm/v/@mucklorna/opencode-env-loader)](https://www.npmjs.com/package/@mucklorna/opencode-env-loader)
[![npm downloads](https://img.shields.io/npm/dw/@mucklorna/opencode-env-loader)](https://www.npmjs.com/package/@mucklorna/opencode-env-loader)
[![Tests](https://img.shields.io/badge/tests-103%20passing-brightgreen)](tests)
[![Coverage](https://img.shields.io/badge/coverage-100%25-brightgreen)](bunfig.toml)
[![OpenCode 2.6+](https://img.shields.io/badge/OpenCode-2.6%2B-blue)](https://opencode.ai/docs/)
[![Runtime: Bun >=1.4](https://img.shields.io/badge/runtime-Bun%20%3E%3D1.4-black?logo=bun&logoColor=white)](https://bun.sh)
[![TypeScript: strict](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](package.json)
[![Platforms](https://img.shields.io/badge/platform-Linux%20%7C%20Windows-blue)](https://github.com/mucklorna/opencode-env-loader/actions/workflows/ci.yml)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-fe5196?logo=conventionalcommits&logoColor=white)](https://conventionalcommits.org)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

Load dotenv files into [OpenCode](https://opencode.ai) sessions and deliver
the values to the places that actually need them.

**At a glance:**

- **Shell tool** — every command the agent runs sees the values, so CLIs such
  as `glab`, `gh`, and `terraform` just work
- **MCP servers** — local servers get the keys in their `environment`; remote
  servers get their declared headers filled from the store
- **Other plugins** — read the applied key→value map through the `env-loader`
  RPC
- **Never touches `process.env`** — values live in the plugin's own state,
  refresh on every session start, and disappear when the plugin unloads
- **Permission-gated project files** — `<project>/.opencode/.env` loads only
  after the session's own permission rules approve it

> [!IMPORTANT]
> **Not for provider credentials in `opencode.json`.** A `{env:VAR}`
> placeholder there is resolved by OpenCode while parsing the config, before
> plugins load, from the real server environment — so values from `.env` do
> not reach it. Store provider keys in the OpenCode credential store (`/connect`
> or `opencode auth login`), in the service environment
> (`opencode service set env ...`), or point the config at a file with
> `{file:...}`. See [FAQ](#faq).

> [!NOTE]
> Using the [pi](https://pi.dev) coding agent too? The same extension exists
> for it as [`pi-env-loader`](https://github.com/mucklorna/pi-env-loader)
> ([npm](https://www.npmjs.com/package/pi-env-loader)) — same dotenv format,
> same precedence rules, adapted to pi's extension API.

## Contents

- [Why](#why)
- [Quick start](#quick-start)
- [Files the plugin reads](#files-the-plugin-reads)
- [Dotenv format](#dotenv-format)
- [Precedence and lifecycle](#precedence-and-lifecycle)
- [Where the values reach](#where-the-values-reach)
- [Options](#options)
- [The `/env` dialog](#the-env-dialog)
- [RPC for clients and plugins](#rpc-for-clients-and-plugins)
- [Safety](#safety)
- [Known limitations](#known-limitations)
- [FAQ](#faq)
- [Develop](#develop)

## Why

OpenCode has no built-in way to inject environment variables for a session,
and values set on `process.env` from a plugin never reach shell children (the
shell hook receives a snapshot). This plugin keeps the values in its own state
and delivers them at the point of use — the per-shell hook, the MCP config
transform, and an explicit env for `!command` values.

One plugin covers all OpenCode clients: the server part runs in the shared
server used by the CLI, the TUI, and OpenCode Desktop; the TUI part adds the
`/env` command; the GUI part adds an "Env Loader" panel to Desktop.

## Quick start

Requires OpenCode 2.6 or newer.

### 1. Install the plugin

**Global, for every project** — the command registers the package in the
global config (`~/.config/opencode/opencode.json(c)`):

```sh
opencode plugin add @mucklorna/opencode-env-loader
```

> [!TIP]
> Manage global installs with `opencode plugin check`, `opencode plugin
> update`, and `opencode plugin remove`.

**Or per project** — add the package to `plugins` in `opencode.json(c)`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["@mucklorna/opencode-env-loader"]
}
```

<details>
<summary>Other install sources</summary>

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

</details>

### 2. Put values into a dotenv file

```dotenv
# ~/.config/opencode/.env — global, read everywhere
GITLAB_HOST=gitlab.example.com
GITLAB_TOKEN=!pass show gitlab/token
```

See [Files the plugin reads](#files-the-plugin-reads) for where files can
live, and [Dotenv format](#dotenv-format) for the syntax.

### 3. Check it works

Run `/env` in the TUI — the status dialog lists every applied key, the file
it came from, and any problems:

```
User .env: loaded
Project .env: missing
User file (2): GITLAB_HOST, GITLAB_TOKEN
Files read: 1
Problems: none
```

## Files the plugin reads

| File | Read when |
|---|---|
| `~/.config/opencode/.env` | always (`$XDG_CONFIG_HOME` is honored) |
| `files` option paths | always, after the user file |
| `<project>/.opencode/.env` | after the session's permission rules approve reading it |

Extra files and the project path can be overridden through plugin options
(see [Options](#options)).

> [!IMPORTANT]
> The project file rides OpenCode's own permission system: `read *.env` is
> `ask` by default, so you get the standard "Allow once / Always" prompt, and
> "Always" saves the approval for the project. A missing file is never
> prompted for — the status reports it as `missing`.

## Dotenv format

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
- A value that is entirely `!command` runs when it is applied, and its
  trimmed stdout is used. `!command` runs with the real environment plus the
  values applied so far, with a 10-second timeout per command. A failed
  command is reported by exit code, signal, or error code only — never the
  command text or stderr.

<details>
<summary>Edge cases and diagnostics</summary>

- A missing `${VAR}` becomes an empty string and is reported. Repeated
  references to the same missing name are reported once.
- An unterminated quote — or trailing text after a closing quote — is
  reported. The value is kept as written.
- Escapes are kept literally: `"a\nb"` yields `a\nb`. Use single quotes for a
  literal `${VAR}`.
- An inline `#` after a value is kept as part of it: `K=v # note` yields
  `v # note`.
- No multiline values and no escape sequences.

</details>

## Precedence and lifecycle

**Real environment > project file > option `files` > user file.** The loader
reads the files in that order — user file first, project file last — and a
later file may refine a key an earlier one set.

> [!IMPORTANT]
> A value already present in the real environment is never overwritten. This
> also protects `PATH` and `NODE_OPTIONS`; denylisted names are skipped
> outright (see [Safety](#safety)).

```dotenv
# ~/.config/opencode/.env (user file, read first)
DEPLOY_HOST=https://global.example

# <project>/.opencode/.env (project file, read last — wins)
DEPLOY_HOST=https://project.example
```

The shell tool, MCP servers, and the `values` RPC see
`https://project.example`; `/env` groups the key under "Project file" and
flags the replacement in `Overridden: DEPLOY_HOST (user → project)`.

The lifecycle as a diagram:

```mermaid
flowchart TD
    L["Location builds · plugin setup"] --> R["Read user file + files option"]
    R --> D["Deliver: shells · local MCP env · remote headers · values RPC"]
    D --> S{"session.created"}
    S --> R2["Re-read files · refresh values · re-run !command"]
    R2 --> P{"Project .opencode/.env"}
    P -->|missing| M["status: missing · never prompts"]
    P -->|"project: never"| X["status: disabled"]
    P -->|"project: always"| OK["Load"]
    P -->|ask| G{"Permission prompt"}
    G -->|"Allow once / Always"| OK
    G -->|"Deny · timeout"| DEC["status: declined · fail closed"]
    OK --> U["merge · ctx.mcp.reload() · updated event"]
    M --> U2["updated event"]
    DEC --> U2
```

On every session start the loader re-reads the files and refreshes the values
it owns, so edits and rotated secrets take effect on the next session (or via
the `/env` reload through RPC). When the plugin unloads (config reload,
location rebuild), everything it kept is dropped.

## Where the values reach

| Surface | Mechanism |
|---|---|
| Shell tool | `shell.create.before`: keys absent from the shell env are added per shell |
| Local MCP servers | `mcp.transform`: keys absent from the server's `environment` are added; explicit config wins |
| Remote MCP servers | `mcp.transform`: header entries the config declares **empty** are filled from the store; headers are never added, so a remote endpoint receives only the keys its config explicitly declares |
| `!command` values | run with the real environment plus the values applied so far |
| Provider auth (`{env:VAR}` in config) | **not covered** — OpenCode resolves config variables before plugins load, from the real server environment; use `/connect`, `opencode service set env`, or `{file:...}` for provider keys |
| LSP / formatters | not covered |

> [!NOTE]
> Why "empty": OpenCode substitutes `{env:VAR}` placeholders **while parsing
> the config text**, before plugins load — a variable missing from the real
> environment becomes an empty string. An empty declared header is therefore
> the request "fill me from `.env`", and the transform completes it. A
> literal value always wins and is never overwritten.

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

> [!NOTE]
> Values that do not match the documented shape fall back to the default, so
> a typo in the config cannot silently change the trust mode.
> `OPENCODE_ENV_LOADER_VERBOSE=1` also turns on the summary; it can be set
> inside a dotenv file — the flag is checked after applying.

## The `/env` dialog

In the TUI, `/env` (also in the palette) opens a names-only status dialog:

```
User .env: loaded
Project .env: approved
User file (5): CONFLUENCE_TOKEN, CONFLUENCE_URL, CONTEXT7_API_KEY, GITLAB_HOST, GITLAB_TOKEN
Project file (2): DEPLOY_HOST, DEPLOY_TOKEN
Overridden: DEPLOY_HOST (user → project)
Files read: 2
Problems: none
```

- The first two lines give the state of each dotenv layer: the global user
  file (`loaded` or `missing`) and the project gate (`approved`, `declined`,
  `pending`, `missing`, `disabled`).
- Every applied key is grouped by the file it came from (`User file`,
  `Extra files`, `Project file`).
- `Overridden` lists keys whose value a later file replaced, with the first
  and the final origin.
- Problems arrive additionally as warning toasts.
- **OpenCode Desktop (experimental)**: the "Env Loader" panel shows the same
  status with a Refresh button and reloads itself when the server emits the
  `updated` event. Toggle it with `mod+alt+e` or by typing `/env` in the
  desktop composer. In the terminal TUI, `/env` opens a status dialog instead —
  the dialog and the panel show the same data. Enable the plugin in
  Settings → Extensions → Plugins.

## RPC for clients and plugins

The server part registers the `env-loader` RPC with three methods and an
`updated` event:

| Method | Carries |
|---|---|
| `status` | names-only diagnostics: key names, per-key origin (`user` / `extra` / `project`), overridden keys, files read, skipped keys, problems, user file state (`loaded` / `missing`), project state |
| `reload` | re-runs the load and returns the same names-only status |
| `values` | the applied **key→value map**, for other plugins and clients |

Clients can call it over HTTP:

```sh
opencode api post "/api/rpc/env-loader/status" --data '{"input":{}}'
```

> [!CAUTION]
> The `values` method carries real secrets. It exists for programmatic
> consumers; printing its result into a terminal puts those secrets into the
> terminal scrollback.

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

- Diagnostics, RPC payloads, and UI surfaces name **keys** only, never
  values. The one value-carrying surface is the `values` RPC method above.
- `process.env` of the OpenCode server is never written, so unrelated server
  processes (providers, LSP, formatters) do not receive the variables.
- Remote MCP servers never gain headers: an endpoint receives exactly the
  keys its own config declares, nothing else.
- env-loader registers no agent-facing tool — the model cannot read or
  enumerate the values.

<details>
<summary>Denylisted names (skipped outright)</summary>

`PATH`, `NODE_OPTIONS`, `NODE_PATH`, `LD_PRELOAD`, `LD_LIBRARY_PATH`,
`LD_AUDIT`, `DYLD_INSERT_LIBRARIES`, `DYLD_LIBRARY_PATH`,
`DYLD_FALLBACK_LIBRARY_PATH`, `BASH_ENV`, `ENV`, `PROMPT_COMMAND`,
`OPENCODE_CONFIG`, `OPENCODE_CONFIG_DIR`.

</details>

> [!WARNING]
> The denylist is best-effort defense-in-depth, **not** the security
> boundary: an approved project can still run `!command`. The boundary is the
> project approval. Also, the shared server can host several locations —
> values of one location can reach shells created in another location on the
> same server. See [SECURITY.md](SECURITY.md).

## Known limitations

- A read error other than "file missing" (for example, permissions) is
  treated as absent, silently.
- `!command` runs synchronously, sequentially, with a 10-second timeout per
  command (no total budget).
- MCP environments and headers are re-applied when the key set changes;
  connections are re-established only when OpenCode reconciles the servers.
- `session/{id}/shell` messages bypass the Shell hook and do not receive the
  values; the agent's shell tool does.
- Console output of the server part does not reach `opencode.log`; use the
  `status` RPC for diagnostics.
- The GUI part targets the experimental Desktop contract `1.22`.
- Provider credentials in `opencode.json` (`{env:VAR}` in `apiKey`, headers,
  or a base URL) are not filled from `.env`; only the shell tool, MCP servers,
  `!command` values, and the `values` RPC receive the dotenv values.

## FAQ

<details>
<summary>The same key exists in the global and the project file — which wins?</summary>

The project file. It is read last, so it refines the global value; `/env`
shows the key under "Project file" and flags it in `Overridden`. See
[Precedence](#precedence-and-lifecycle).

</details>

<details>
<summary>Why is my <code>{env:VAR}</code> MCP header empty?</summary>

OpenCode substitutes `{env:VAR}` while parsing the config — before plugins
load — from the real environment, and env-loader never writes that
environment. Since v1.0.7, declare the header with an empty value (or leave
the `{env:...}` result as it is) and the transform fills it from the store.
Literal header values are never overwritten.

</details>

<details>
<summary>Why does my provider in <code>opencode.json</code> ignore the key from <code>.env</code>?</summary>

`{env:VAR}` in the config is resolved by OpenCode **while parsing the config
text**, before plugins load, from the real environment of the OpenCode server.
env-loader never writes `process.env`, and the values it holds are only
delivered to the shell tool, MCP servers, `!command` values, and the `values`
RPC — so a provider that references `{env:ACME_API_KEY}` sees an empty
string even when `ACME_API_KEY` is in `~/.config/opencode/.env`.

Provider keys belong in one of the OpenCode-native places:

- the credential store: `/connect` in the TUI, or
  `opencode auth login <provider> --method key` (saved in the server's
  SQLite database);
- the server environment: `opencode service set env NAME value`, with
  `{env:NAME}` left in the config;
- a file via `{file:~/.config/opencode/provider.key}` in `apiKey`.

The same rule applies to `{env:VAR}` in provider headers and `baseURL`.
Only MCP server headers have the fill-from-store exception, because the MCP
transform runs on the already-parsed config (see the previous question).

</details>

<details>
<summary>Can the model see the secret values?</summary>

No. env-loader registers no agent-facing tool, and every diagnostic surface
names keys only. The values reach shells, MCP servers, and plugins that call
the `values` RPC — never the model's context.

</details>

<details>
<summary>Where are the values stored?</summary>

In the plugin instance's memory on the OpenCode server. Never on disk beyond
the dotenv files themselves, never in `process.env`, and everything is
dropped when the plugin unloads.

</details>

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
| `src/types.ts` | Pure status types shared by the RPC contract and the GUI half |
| `src/tui.ts` | TUI part: `/env` command and warning toasts |
| `gui/` | GUI part (OpenCode Desktop): `/env` toggles the "Env Loader" panel |
| `plugin/` | Generated local deployment (`npm run build:local`), not committed |

- `tests/core.test.ts` covers the pure core with injected dependencies;
  `tests/wiring.test.ts` drives the server part with a fake plugin context
  and temporary files, including the option validation;
  `tests/gui.test.ts` pins the GUI command spec (the `/env` slash form, the
  shared status type, the envelope unwrap, and the `updated` subscription)
  textually, since the GUI half needs the desktop host;
  `tests/release-config.test.ts` pins the release-please config
  (root package registered, `v*` tag format, the `plugin.toml` extra-file).
- Coverage is measured with `bun run test:coverage` at 100% functions and
  lines over `src/`; `bunfig.toml` fails the run below 99% so new branches
  must come with tests. The `Tests` and `Coverage` badges are static
  (shields.io): GitHub Actions has no test-count badge, and the coverage
  figure covers `src/` only — the GUI half is checked by structural tests in
  `tests/gui.test.ts`.
- Live verification against a running OpenCode is scripted in
  [CONTRIBUTING.md](CONTRIBUTING.md).
- See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the module map, the
  verified delivery model, and design decisions.

## Security

Report suspected vulnerabilities privately — see
[SECURITY.md](SECURITY.md), which also documents the threat model and how to
verify signed release artifacts.

## License

[MIT](LICENSE)

