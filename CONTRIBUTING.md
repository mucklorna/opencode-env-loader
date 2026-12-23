# Contributing

Thanks for considering a contribution to `opencode-env-loader`.

## Prerequisites

- [Bun](https://bun.sh) 1.4 or newer for tests.
- Node 20+ and TypeScript 5.9+ (via `npm install` in this repository) for
  typechecking.
- OpenCode 2.6+ for live verification; the matching `@opencode/plugin` and
  `@opencode/ui` versions come from `npm install`.

## Setup

```bash
git clone https://github.com/mucklorna/opencode-env-loader.git
cd opencode-env-loader
npm install
bun test
npm run typecheck
npm run typecheck:gui
```

## Layout

| Path | What |
|---|---|
| `src/core/` | Pure dotenv parsing, policy, and load logic (no OpenCode imports). |
| `src/index.ts` | Server part: delivery hooks, MCP transform, session refresh, project approval. |
| `src/rpc.ts` | The `env-loader` RPC contract shared with clients. |
| `src/tui.ts` | TUI part: `/env` command and warning toasts. |
| `gui/` | GUI part (OpenCode Desktop): `plugin.toml`, panel, `gui/tsconfig.json`. |
| `tests/` | Bun tests: core (ported, pure) and wiring (fake plugin context). |
| `plugin/` | Local dev deployment: a copy of the sources laid out for `.opencode` loading. Regenerate with `npm run build:local`. |

`plugin/` is generated — edit `src/` and `gui/`, then rebuild the local copy.

## Live verification

The repository does not track the dev-machine OpenCode config. Create a local
`opencode.jsonc` in the repository root (gitignored), after
`npm run build:local`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    {
      "package": "./plugin",
      "options": { "project": "always", "verbose": true, "files": ["./live-test.env"] }
    }
  ]
}
```

It loads the local plugin deployment with `project: "always"`, `verbose: true`,
and a git-ignored `live-test.env`, plus a git-ignored `.opencode/.env` for the
project file. After edits:

```bash
npm run build:local
# then reload the OpenCode location, e.g.:
opencode api post /api/location/reload
# inspect status through RPC (HTTP body is {"input":{}}):
opencode api get /api/plugin
opencode api post "/api/rpc/env-loader/status" --data '{"input":{}}'
```

TUI and GUI parts cannot be exercised from a headless session; check them in
the TUI (`/env`) or OpenCode Desktop (the Env Loader panel) manually.

## Releases

Release PRs are maintained by
[release-please](https://github.com/googleapis/release-please-action): a
`chore` release PR keeps `package.json` and `CHANGELOG.md` in sync with
Conventional Commits — `feat` bumps the minor version, `fix` the patch.
Merging the release PR is the whole release: the workflow creates the tag and
GitHub release, then publishes and signs the npm tarball automatically.

## Dependency updates

Dependabot checks Bun and GitHub Actions dependencies weekly after a 7-day
cooldown. Minor and patch Bun dev updates arrive in one `development-minor`
PR and are armed for squash auto-merge once the required CI checks and signed
commits pass. Dev majors arrive separately as `development-major` and need
manual review; runtime dependency and GitHub Actions updates stay manual too.

## Guidelines

- Keep `src/core/` free of OpenCode imports; the wiring layers own every
  side effect and every injected dependency stays injectable for tests.
- Messages and RPC payloads name keys, files, and line numbers — never values.
- When a commit was written with OpenCode, credit it as a co-author: append
  `Co-authored-by: OpenCode <noreply@opencode.ai>` as the last trailer of
  the commit message.
- Sign off every commit (`git commit -s`, adding a
  `Signed-off-by:` trailer): the repository enables the GitHub commit signoff
  policy, so web-based commits require it and CLI commits should match.
- Commit messages: a Conventional Commits subject under ~72 characters, plus
  a body for anything non-obvious — what changed and why, as short bullets
  when there is more than one change. `chore(release)` commits are exempt
  (the body lives in CHANGELOG.md).
- Update `README.md`, `docs/ARCHITECTURE.md`, and `CHANGELOG.md` when
  behavior, options, or structure change.
- Run `bun test` (or `bun run test:coverage` — the run fails below the 99%
  threshold from `bunfig.toml`), `npm run typecheck`, and
  `npm run typecheck:gui` before opening a PR.
