# /env in OpenCode Desktop — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `/env` available in the OpenCode Desktop composer by giving the existing GUI panel's toggle command a slash form, and stop the release-time version skew between `package.json` and `gui/plugin.toml`.

**Architecture:** The GUI part (`gui/init.ts`) already owns a panel showing the full names-only status; its toggle command (`ctx.AddCommand`, id `toggle`) gains `slash: { name: "env" }` — the GUI contract's `CommandSlash` supports `name` only (no `aliases`, that is TUI-only). The release workflow switches from inline `release-type: node` to a `release-please-config.json` with a `toml` extra-file so `gui/plugin.toml` bumps on every release.

**Tech Stack:** TypeScript (GUI part, contract 1.22), release-please v5 (node release type), Bun test.

**Spec:** `docs/superpowers/specs/2026-12-23-gui-slash-env-design.md`

## Global Constraints

- Conventional Commits subject ≤72 chars; non-trivial changes get a body; `Co-authored-by: OpenCode <noreply@opencode.ai>` trailer on commits written with OpenCode (`.remember/now.md` rules).
- GUI contract: `CommandSlash` has only `name`, `arguments`, `after` (`node_modules/@opencode/plugin/gui-experimental/opencode.d.ts:9581-9588`). Never emit `aliases` in a GUI `AddCommand`.
- The GUI part must stay typechecked: `bun run typecheck:gui` must pass.
- CHANGELOG entries go under the existing `## [Unreleased]` → `### Added` (Keep a Changelog; `CHANGELOG.md:15-17`).
- main is protected: squash PR with green `test (ubuntu-latest)`, `test (windows-latest)`, `typecheck`; commits must be signed (local GPG key `669C3D4381BC5CC6` is configured repo-locally).

## Review Focus

- Typing `/env` in the Desktop composer toggles the panel — pinned by Task 1's structural test on the command spec (slash name `env` present).
- A stale `status?: string` fallback must not survive: `EnvStatusView.user` becomes required — pinned by Task 1's typecheck step.
- The release workflow must still dispatch `publish.yml` on the tag after the config-file switch — pinned by Task 3's workflow-lint step (actionlint if available, else YAML parse + output key check).
- `plugin.toml` version must equal the released package version at release time — pinned by Task 3's manifest initial value (1.1.0) plus extra-files config.
- README must state the TUI-vs-Desktop difference (dialog vs panel) — pinned by Task 4's grep step.

---

### Task 1: Slash command and type tightening in the GUI part

**Files:**
- Modify: `gui/init.ts:107-112` (the `ctx.AddCommand` block)
- Modify: `gui/init.ts:15` (`EnvStatusView.user?: string` → `user: string`)
- Modify: `gui/init.ts:68` (drop the `?? "missing"` fallback)
- Test: `tests/gui.test.ts` (new)

**Interfaces:**
- Consumes: nothing new; the existing `ctx.AddCommand` contract.
- Produces: a command spec where `slash: { name: "env" }` is present and `EnvStatusView.user` is `string` (required). Later tasks rely on `gui/plugin.toml` still declaring `entry = "init.ts"` — unchanged.

- [ ] **Step 1: Write the failing structural test**

The GUI half cannot run under `bun test` (it needs the desktop host), so the test pins the command spec textually: read `gui/init.ts`, assert it contains `slash: { name: "env" }` inside the `AddCommand` for `id: "toggle"`, and assert `user: string` (no `user?:`) appears in `EnvStatusView`.

```ts
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../gui/init.ts", import.meta.url), "utf8");

test("toggle command carries the env slash name", () => {
  expect(source).toMatch(/id:\s*"toggle"[\s\S]*?slash:\s*\{\s*name:\s*"env"\s*\}/);
});

test("EnvStatusView.user is required, not optional", () => {
  expect(source).toMatch(/user:\s*string;/);
  expect(source).not.toMatch(/user\?:\s*string/);
  expect(source).not.toMatch(/\?\?\s*"missing"/);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test tests/gui.test.ts` (the file does not exist yet — Bun needs the path form `./tests/gui.test.ts` only for existing files; write the file first, then this run shows the failures).

Expected: FAIL — `slash: { name: "env" }` absent, `user?:` present.

- [ ] **Step 3: Implement the changes in `gui/init.ts`**

In the `ctx.AddCommand` block add `slash: { name: "env" },` between `bind` and `run`. Change `user?: string` to `user: string` in `EnvStatusView`; change `status.user ?? "missing"` to `status.user`. Do not add `aliases` (contract forbids).

- [ ] **Step 4: Run tests and typechecks**

Run: `bun test && bun run typecheck && bun run typecheck:gui`
Expected: PASS (85 + 2 new tests); both typechecks clean.

- [ ] **Step 5: Commit**

```bash
git add gui/init.ts tests/gui.test.ts
git commit -m "feat: /env opens the Env Loader panel in the desktop composer"
```

### Task 2: Docs — README desktop section and CHANGELOG entry

**Files:**
- Modify: `README.md:311-312` (the "OpenCode Desktop (experimental)" bullet)
- Modify: `CHANGELOG.md:17-21` (the `### Added` list under `## [Unreleased]`)

**Interfaces:**
- Consumes: the shipped behavior from Task 1.
- Produces: documentation only; no code interfaces.

- [ ] **Step 1: Update the README desktop bullet**

Replace the bullet at `README.md:311-312` with a version stating: the panel shows the same status with a Refresh button; `mod+alt+e` toggles it; typing `/env` in the desktop composer toggles it too; in the terminal TUI `/env` opens a status dialog instead — the dialog and the panel show the same data. Keep the enable note (Settings → Extensions → Plugins).

- [ ] **Step 2: Add the CHANGELOG entry**

Under `## [Unreleased]` → `### Added`, add one bullet before the existing ones: `/env` works in the OpenCode Desktop composer — it toggles the Env Loader panel (the TUI keeps its dialog; both show the same names-only status).

- [ ] **Step 3: Verify the docs render coherently**

Run: `Select-String -Path README.md -Pattern 'mod\+alt\+e','/env'` and re-read the CHANGELOG block.
Expected: the desktop bullet mentions `mod+alt+e`, `/env`, and the TUI difference; CHANGELOG has the new bullet under `### Added`.

- [ ] **Step 4: Commit**

```bash
git add README.md CHANGELOG.md
git commit -m "docs: /env in the desktop composer and the TUI/desktop difference"
```

### Task 3: release-please config — keep plugin.toml in sync

**Files:**
- Create: `release-please-config.json`
- Create: `.release-please-manifest.json`
- Modify: `.github/workflows/release-please.yml:26-28` (the `with:` block)

**Interfaces:**
- Consumes: the existing workflow (`release-please-action` v5.0.4, `release-type: node`, dispatch hand-off by `tag_name`).
- Produces: a configured release flow that bumps `package.json`, `CHANGELOG.md`, and `gui/plugin.toml:$.version` together.

- [ ] **Step 1: Write `release-please-config.json`**

```json
{
  "$schema": "https://raw.githubusercontent.com/googleapis/release-please/main/schemas/config.json",
  "release-type": "node",
  "extra-files": [
    {
      "type": "toml",
      "path": "gui/plugin.toml",
      "jsonpath": "$.version"
    }
  ]
}
```

- [ ] **Step 2: Write `.release-please-manifest.json`**

The manifest pins the last released version (1.1.0, released 2026-12-23) so the next release PR computes 1.2.0 from it.

```json
{
  ".": "1.1.0"
}
```

- [ ] **Step 3: Point the workflow at the config**

In `.github/workflows/release-please.yml`, replace `release-type: node` with:

```yaml
        with:
          config-file: release-please-config.json
          manifest-file: .release-please-manifest.json
```

Keep the dispatch step untouched.

- [ ] **Step 4: Validate**

Run: `bun -e "const w=await Bun.file('.github/workflows/release-please.yml').text();if(!/config-file:\s*release-please-config\.json/.test(w)||!/manifest-file:\s*\.release-please-manifest\.json/.test(w))process.exit(1);console.log('workflow ok')"` and `bun -e "JSON.parse(await Bun.file('release-please-config.json').text());JSON.parse(await Bun.file('.release-please-manifest.json').text());console.log('json ok')"`.
Expected: `workflow ok` and `json ok`; the hand-off step and `if:` are unchanged (re-read the file to confirm).

- [ ] **Step 5: Commit**

```bash
git add release-please-config.json .release-please-manifest.json .github/workflows/release-please.yml
git commit -m "ci: keep gui/plugin.toml version in sync via release-please extra-files"
```

### Task 4: Bump plugin.toml to the current release and open the PR

**Files:**
- Modify: `gui/plugin.toml:4` (`version = "1.0.0"` → `version = "1.1.0"`)

**Interfaces:**
- Consumes: the manifest baseline from Task 3 (`".": "1.1.0"`).
- Produces: `gui/plugin.toml` in sync with the released package; after this PR merges, release-please owns the file.

- [ ] **Step 1: Bump the version**

`gui/plugin.toml:4`: `version = "1.0.0"` → `version = "1.1.0"` (the one-time catch-up; future bumps come from release-please extra-files).

- [ ] **Step 2: Verify the toml parses and the version matches package.json**

Run: `bun -e "const p=JSON.parse(await Bun.file('package.json').text());const t=await Bun.file('gui/plugin.toml').text();const m=t.match(/^version\s*=\s*"([^"]+)"/m);if(!m||m[1]!==p.version)process.exit(1);console.log('in sync',m[1])"`
Expected: `in sync 1.1.0`.

- [ ] **Step 3: Commit**

```bash
git add gui/plugin.toml
git commit -m "chore: catch gui/plugin.toml version up to the released package"
```

- [ ] **Step 4: Push and open the PR**

Run: `git push -u origin feat/desktop-slash-env` then `gh pr create --fill --base main`.
Expected: PR open, CI runs (`test (ubuntu-latest)`, `test (windows-latest)`, `typecheck`); the head commit is GPG-signed (local signing is configured). Note: commit signing is enabled repo-locally (`commit.gpgsign=true`, key `669C3D4381BC5CC6`); every commit in this plan is signed automatically.

- [ ] **Step 5: After CI is green, merge (squash) and clean up**

Run: `gh pr checks` until green, then `gh pr merge --squash --delete-branch`.
Expected: merged; release-please opens the 1.2.0 release PR (feat → minor); merging that PR publishes 1.2.0 with `gui/plugin.toml` bumped automatically.

---

## Post-merge user steps (out of scope for the plan, from the spec)

- In the Desktop: Settings → Extensions → Plugins → approve the updated plugin (SHA-256 changed) → Reload. Then `/env` in the composer toggles the panel.
