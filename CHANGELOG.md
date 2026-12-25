# Changelog

All notable changes to this project are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.3](https://github.com/mucklorna/opencode-env-loader/compare/v1.3.2...v1.3.3) (2026-12-25)


### Bug Fixes

* **ci:** publish the release tarball by explicit ./ path ([#7](https://github.com/mucklorna/opencode-env-loader/issues/7)) ([d9411eb](https://github.com/mucklorna/opencode-env-loader/commit/d9411ebb1536135f3b3b94fb7a436fa3cdec6ad92adcaee5db671b5b5c9d2f1d))

## [1.3.2](https://github.com/mucklorna/opencode-env-loader/compare/v1.3.1...v1.3.2) (2026-12-25)


### Bug Fixes

* publish the provider-credentials documentation fix (#5) ([f8f3da5](https://github.com/mucklorna/opencode-env-loader/commit/f8f3da5ac485f07d2df4727f531143f026921188a7338b4969b0ef35a651fe14))

## [1.3.1](https://github.com/mucklorna/opencode-env-loader/compare/v1.3.0...v1.3.1) (2026-12-23)


### Features

* /env in the desktop composer (#4) ([2ccad69](https://github.com/mucklorna/opencode-env-loader/commit/2ccad69632c04e63642b212b34dfd48b08820068f32f3f195959cf1e9be82704))
* expose applied .env values to other plugins over rpc ([a2b33d4](https://github.com/mucklorna/opencode-env-loader/commit/a2b33d42d9fb30d1aed6b6821b12f2a763e9b5d13e5716ad7f9f3cef400087a1))
* fill declared remote mcp headers from the store ([3e7e635](https://github.com/mucklorna/opencode-env-loader/commit/3e7e63501f2df69427da906e9ced7fdc4566a3c1c7463ea365d5dd644b754bf7))
* group /env variables by their origin file ([8628d1c](https://github.com/mucklorna/opencode-env-loader/commit/8628d1c80663a7a34f0aa3e8350c5d987b27e313ce70dfdd39b3e8f53c3a70cd))
* initial release of the opencode-env-loader plugin ([76beed5](https://github.com/mucklorna/opencode-env-loader/commit/76beed5ed6d02fc2868691422814cd1a2782842ef70fba566e4ffd6d6b6283b0))
* release hardened env-loader 1.3.0 (#13) ([0e8fb29](https://github.com/mucklorna/opencode-env-loader/commit/0e8fb2976089150b5c3657aa34d87c3a1ade7e826aea9af44e86871ec9d0d544))
* report the user .env state in the status ([48edf24](https://github.com/mucklorna/opencode-env-loader/commit/48edf245274dc3bab8fdfdaa5e91d2ae8f940eecca194985742522e211365b52))
* surface keys overridden by a later file ([e22a420](https://github.com/mucklorna/opencode-env-loader/commit/e22a42029a5aa1b237ec302c6fa6cb936391b5073a68358ce468f24acfaf8abf))


### Bug Fixes

* correct the setup-node commit sha ([6457e06](https://github.com/mucklorna/opencode-env-loader/commit/6457e061d14f627ef38c4d01997a4f50e29330461395bf32501c29b894175567))
* dependabot bun ecosystem and a platform-agnostic !command failure assertion ([a24f948](https://github.com/mucklorna/opencode-env-loader/commit/a24f9487de0ad86ab801cf2066099834eaa3290dbec4f308391c033a735f1da3))
* keep release uploads working after immutable-release incident (#15) ([86ae2db](https://github.com/mucklorna/opencode-env-loader/commit/86ae2dbd174620906d18e8b5d8a1a6935212e76c3ae7e8a54c9c25afe8c525ae))
* never prompt for a missing project .env ([e182994](https://github.com/mucklorna/opencode-env-loader/commit/e1829948e79c239e36ffca0784d6c2c05d4ca62a6a76c9fda3067ca5eb2ea17b))
* override vulnerable transitive dependencies ([423b65a](https://github.com/mucklorna/opencode-env-loader/commit/423b65a93bbacfb39b7a4eb63e4c2d01579816c49179de463892cadda5c0959a))
* render rpc failure objects in the tui status dialog ([ede585d](https://github.com/mucklorna/opencode-env-loader/commit/ede585d6cce05c7c349735bd6cb6ac071472c565631dd7b73a052587c792349d))
* supersede the yanked 1.3.0 release (#17) ([781f802](https://github.com/mucklorna/opencode-env-loader/commit/781f802264bf91526a6f9808e049ea41d3d02dfd5905d21caf3b3d8055d28163))
* unwrap the RPC output envelope in the desktop panel (#7) ([4130931](https://github.com/mucklorna/opencode-env-loader/commit/4130931aa66460f9295bf65a0ae921624bddf4ae84c000456c9cba5a4f8db834))

## [1.3.0](https://github.com/mucklorna/opencode-env-loader/compare/v1.2.1...v1.3.0) (2026-12-23)


### Features

* release hardened env-loader 1.3.0 (#13) ([0e8fb29](https://github.com/mucklorna/opencode-env-loader/commit/0e8fb2976089150b5c3657aa34d87c3a1ade7e826aea9af44e86871ec9d0d544))

## [1.2.1](https://github.com/mucklorna/opencode-env-loader/compare/v1.2.0...v1.2.1) (2026-12-23)


### Bug Fixes

* unwrap the RPC output envelope in the desktop panel (#7) ([4130931](https://github.com/mucklorna/opencode-env-loader/commit/4130931aa66460f9295bf65a0ae921624bddf4ae84c000456c9cba5a4f8db834))

## [1.2.0](https://github.com/mucklorna/opencode-env-loader/compare/v1.1.0...v1.2.0) (2026-12-23)


### Features

* /env in the desktop composer (#4) ([2ccad69](https://github.com/mucklorna/opencode-env-loader/commit/2ccad69632c04e63642b212b34dfd48b08820068f32f3f195959cf1e9be82704))

## [1.1.0](https://github.com/mucklorna/opencode-env-loader/compare/v1.0.7...v1.1.0) (2026-12-23)


### Features

* report the user .env state in the status ([48edf24](https://github.com/mucklorna/opencode-env-loader/commit/48edf245274dc3bab8fdfdaa5e91d2ae8f940eecca194985742522e211365b52))

## [Unreleased]

### Added

- Workflow static analysis on every push and PR: `zizmor` (injection,
  credential persistence, cache poisoning, unpinned actions) and `actionlint`
  (workflow syntax and shell expressions) as a `workflows` job in `ci.yml`.
- Dependency review on pull requests as a `dependency-review` job in `ci.yml`:
  blocks PRs that introduce vulnerable dependencies.
- GitHub build provenance for the release tarball via `actions/attest` in
  `publish.yml`, alongside the cosign signature bundle.
- The Desktop "Env Loader" panel refreshes live: it subscribes to the
  server's `rpc.env-loader.updated` event instead of relying on the Refresh
  button alone.
- A failed `session.created` refresh logs a warning and keeps the session
  watcher running; the next session still gets fresh values.
- `engines.bun: ">=1.4"` in `package.json`, matching the README/CONTRIBUTING
  runtime requirement; CI covers Linux and Windows only (macOS is not a
  supported/tested platform).
- README badge for `OpenCode 2.6+`; the static `Tests` and `Coverage` badges
  are documented as static and scoped to `src/`.

### Changed

- CI: the `workflows` job (zizmor + actionlint) now runs on `ubuntu-slim`,
  and `ci.yml` accepts `workflow_dispatch` for manual reruns; concurrency
  groups now include the event name, and only PR runs cancel in progress, so
  a manual dispatch no longer cancels a `main` push run.
- Dependabot automation: Bun dev updates are split into `development-minor`
  (`minor`/`patch`) and `development-major` groups; the
  `dependabot-auto-merge.yml` workflow arms squash auto-merge for
  `development-minor` only, so required CI checks and signed commits still
  gate the merge while majors, runtime dependencies, and GitHub Actions stay
  manual.
- CI/CD optimization: PR checks are merged into one `ci.yml` workflow
  (`test`, `typecheck`, `workflows`, `dependency-review`) with
  `cancel-in-progress` concurrency; duplicated typechecking was removed from
  the OS matrix; Bun dependencies are cached and Bun is pinned to 1.4.5 via
  `packageManager` / `bun-version-file` with `--frozen-lockfile`; coverage is
  measured only on Linux; `dependency-review` and `release-please` use
  `ubuntu-slim`; all jobs have timeouts; `publish.yml` publishes the packed
  tarball directly, drops the redundant `npm pack --dry-run` and duplicate
  typechecks, and serializes publishes per tag; Dependabot groups all
  `github-actions` updates into one PR.
- Architectural: the status types (`EnvStatus`, `Origin`, `ProjectState`,
  `UserState`) moved to the pure `src/types.ts`; `src/rpc.ts` re-exports them,
  and the GUI half imports them instead of redeclaring a local view.
- Architectural: the `session.created` watcher no longer awaits
  `ctx.event.subscribe` and guards each refresh separately from the stream.
- Publish workflow no longer uses the `npm-publish` deployment environment;
  the same tag-only gate is enforced by a job condition on `github.ref`, so
  the Deployments page is no longer populated by releases.
- Repository hardening: branch protection now requires code-owner review and
  dismisses stale approvals; Actions are restricted to selected SHA-pinned
  actions; web commit signoff is required; immutable releases stay disabled because
  release-please publishes a release before the publish workflow uploads its
  assets; `CITATION.cff` was added and `CONTRIBUTING.md` documents the signoff
  rule.

### Removed

- OSSF Scorecard workflow and README badge: the same checks are covered by
  GitHub-native free features (CodeQL, Dependabot, dependency review, branch
  protection, Actions allowlist, artifact attestations) and by `zizmor` /
  `actionlint` workflow analysis.

### Fixed

- Workflow hardening found by zizmor: `persist-credentials: false` on every
  `actions/checkout`, `no-cache: true` on `setup-bun` in the publish job, and
  the release tag passed to `gh workflow run` through an environment variable
  instead of inline template expansion.
- The GUI panel's `output` envelope unwrap is documented and covered by a
  structural test; the TUI/GUI status shapes now share one source of truth.

### Documentation

- Historical PR/issue links to the pre-recreate repository were converted to
  plain numbers (`#N`); commit and compare links remain valid. The v1.2.0,
  v1.2.1, and v1.3.1 release notes were updated to match.
- README test badge reflects the current suite; `.superpowers/` is ignored.
- `/env` works in the OpenCode Desktop composer: it toggles the Env Loader
  panel (`mod+alt+e` still works). The terminal TUI keeps its `/env` status
  dialog; both surfaces show the same names-only status.
- `/env` and the Desktop panel report the state of the global user `.env`
  (`User .env: loaded` / `missing`) right next to the project gate state, so
  a missing or empty global file is visible instead of implied.
- Release automation via release-please: a release PR keeps `package.json`
  and `CHANGELOG.md` in sync with Conventional Commits (feat → minor, fix →
  patch). Merging it is the whole release — the workflow creates the tag and
  GitHub release, dispatches the publish pipeline on the tag ref (tag-pinned
  cosign identity), and npm publishing keeps its trusted-publishing gate.

### Changed

- Architectural: the `env-loader` status contract gains `user` (`loaded` /
  `missing`) for the global user `.env`, complementing the `project` state.

## [1.0.7] - 2026-12-23

### Added

- Remote MCP servers get their declared `headers` filled from the store: an
  empty header value is what a `{env:VAR}` for a missing variable becomes at
  config parse time, before plugins load, and the transform now completes it.
  Local servers fill empty `environment` values the same way. Headers are
  never added, so a remote endpoint receives only the keys its config
  explicitly declares.

### Changed

- Architectural: `mcp.transform` now covers remote servers (filling declared
  empty `headers`) in addition to local `environment` merging.
- Documentation reworked: GitHub-native formatting throughout (alerts,
  mermaid diagrams, collapsible sections, a FAQ), a `/env` dialog example,
  and the delivery-surfaces table now covers remote headers and the `values`
  RPC.

### Fixed

- The release-verification example in SECURITY.md pinned version 1.0.4 and
  would have gone stale on every release; it now derives the version from
  npm, checks `SHASUMS256.txt`, and uses `[.]` regex dots that survive
  Git Bash argument mangling. Verified end to end against v1.0.6.

## [1.0.6] - 2026-12-23

### Added

- `/env` and the Desktop panel flag keys whose value a later file overrode:
  `Overridden: KEY (user → project)` — so a global value silently replaced by
  the project file is visible.
- Other plugins and clients can read the applied key→value map from `.env`
  through the new `values` RPC method; project keys follow the same approval
  gate as delivery, and no agent-facing tool exposes the map.
- `/env` and the Desktop panel group the applied variables by their origin:
  user file, extra files from options, or the approved project file.

### Changed

- Architectural: the plugin's contract now carries values on purpose —
  `values` joins the `env-loader` RPC, while `status`, `reload`, and
  `updated` stay names-only. This reverses the previous "values never leave
  the plugin" stance: the plugin is now the way other plugins read `.env`.
- Architectural: the `env-loader` status contract reports overrides through
  `overridden` — per key, the first origin and the final origin.
- Architectural: the `env-loader` status contract maps every applied key to
  its origin through `sources` (`user` / `extra` / `project`).

### Fixed

- The documented precedence chain listed option `files` above the project
  file; in fact the project file is read last and wins. README now also
  shows a same-key example and the `Overridden` diagnostic. Stale
  `src/core.ts` references became `src/core/` (ARCHITECTURE, CONTRIBUTING).
- Release notes are no longer clobbered by the generator's own stdout: the
  workflow calls the script directly instead of redirecting into the file the
  script writes.

## [1.0.5] - 2026-12-23

### Changed

- Architectural: the project gate checks for `<project>/.opencode/.env`
  before prompting — a project without the file never sees a permission
  prompt, and the `env-loader` status contract gains a `missing` project
  state alongside `approved`, `declined`, `pending`, and `disabled`. The
  check runs per session, so a file created after startup is picked up.

## [1.0.4] - 2026-12-23

### Changed

- GitHub releases now carry notes generated from this changelog
  (`scripts/release-notes.mjs`) instead of `--generate-notes`; the workflow
  fetches full history so the compare link resolves the previous tag.
- README documents global installation through `opencode plugin add`.
- Release signatures are a single sigstore bundle (`*.tgz.bundle`, cosign 3)
  instead of separate `.sig` and `.crt` files (1.0.3); the publish workflow
  now survives a re-run of an already-published tag.
- No functional changes to the plugin code.

## [1.0.3] - 2026-12-22

### Changed

- Release artifacts are now signed with cosign (keyless OIDC): the signature
  bundle ships with the GitHub release next to the tarball and checksums.
  No functional changes to the plugin code.

## [1.0.2] - 2026-12-22

### Changed

- Supply-chain hardening: CI actions pinned to commit SHAs, CodeQL enabled
  (default setup), OSSF Scorecard published weekly, tag-protection ruleset for
  `v*` tags. The GitHub release now carries the npm tarball and
  `SHASUMS256.txt`. No functional changes to the plugin code.

## [1.0.1] - 2026-12-22

### Changed

- No functional changes: validates the GitHub Actions publish pipeline (npm
  trusted publishing via OIDC).

## [1.0.0] - 2026-12-22

### Added

- First OpenCode release, ported from `pi-env-loader` 0.1.1.
- Server part: loads `~/.config/opencode/.env`, extra files from the `files`
  option, and the project's `.opencode/.env` into the location's plugin state;
  delivers values to every shell through `shell.create.before`, merges them
  into local MCP servers' `environment` through `mcp.transform`, and runs
  `!command` values with an explicit env argument.
- Project `.env` approval through the session's own permission rules
  (`read *.env` is `ask` by default); `project: "always" | "never"` options
  for headless use.
- Values refresh on every `session.created` and on the `reload` RPC; ownership
  lives in the plugin instance, and `process.env` is never touched.
- `env-loader` RPC contract: `status` and `reload` methods (names only, no
  values) plus an `updated` event.
- TUI part: the `/env` slash command with a status dialog and warning toasts
  for problems.
- GUI part (OpenCode Desktop, experimental): an "Env Loader" side panel and a
  toggle command, backed by the same RPC.

### Changed

- Delivery no longer mutates a shared environment. In pi the extension wrote
  `process.env` for the whole process; the OpenCode server is a long-lived,
  shared service, so values are kept per plugin instance and injected at the
  point of use instead.
- Session teardown no longer releases values: sessions share the server, so
  release happens when the plugin unloads (config reload, location rebuild).
- Denylist: `PI_CODING_AGENT_DIR`/`PI_CODING_AGENT_SESSION_DIR` replaced by
  `OPENCODE_CONFIG`/`OPENCODE_CONFIG_DIR`; the process-startup names are kept.
