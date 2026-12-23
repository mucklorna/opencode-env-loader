# Security Policy

## Reporting a vulnerability

Please report suspected vulnerabilities privately at
<https://github.com/mucklorna/opencode-env-loader/security/advisories/new>.
Do not open a public issue for anything that looks exploitable.

## Threat model

`opencode-env-loader` reads dotenv files and delivers the values to processes
that OpenCode starts on the user's behalf. Three files, three trust levels:

| File | Trust level |
|---|---|
| `~/.config/opencode/.env` | always read — lives in the user's own OpenCode config directory and is trusted like the rest of that directory |
| `files` option paths | set in `opencode.json(c)` by the user, so they carry the same trust as the configuration itself |
| `<project>/.opencode/.env` | read only after the session's permission rules approve it — `read *.env` is `ask` in the default policy, so the user sees the standard prompt; "Allow always" saves the approval for the project. A rejection, an error, or a timeout counts as declined and the file is skipped (fail closed). `project: "never"` disables the file entirely |

### What the values can reach

| Surface | Delivery |
|---|---|
| Shell tool | keys absent from the shell env are added per shell |
| Local MCP servers | keys absent from the server's `environment` are added |
| Remote MCP servers | **only header entries the server's config declares empty** are filled — headers are never added, so an endpoint receives exactly the keys the user pointed at it |
| Other plugins / clients | the `values` RPC method returns the applied key→value map; project keys appear only after their file is approved |

The real environment of the OpenCode server is never written, and env-loader
registers no agent-facing tool — the model cannot read or enumerate the
values.

### What the plugin treats as a boundary

- The denylist (`PATH`, `NODE_OPTIONS`, `LD_PRELOAD`, shell startup hooks,
  `OPENCODE_CONFIG`, …) is best-effort defense-in-depth, **not** the security
  boundary. The boundary is project approval: an approved `.env` can still
  run `!command`, which is arbitrary code execution by design.
- Diagnostics surfaces (`status`, `reload`, the `updated` event, the TUI
  dialog, and the GUI panel) name keys, files, and line numbers — never
  values. The one value-carrying surface is the `values` RPC method above;
  no agent-facing tool exposes it.
- A failed `!command` reports its exit code, signal, or error code; stderr is
  discarded so a failure cannot echo a secret.
- Values are kept in the plugin instance's memory. `process.env` of the
  server is never written, so unrelated server processes (providers, LSP,
  formatters) do not receive the variables.

### Known scope considerations

- The shared OpenCode server can have several locations open at once. Values
  load per location, but shell delivery has no per-session scoping hook, so
  values of one location can reach shells created in another location on the
  same server. Only mix sensitive project files with locations you control.
- An approved project can rotate `!command` contents and the next session
  start re-runs them. Review `.opencode/.env` like you review other project
  config.

## Verifying release artifacts

Every release since 1.0.4 ships a sigstore bundle (`*.tgz.bundle`) next to
the tarball and `SHASUMS256.txt`: one file with the signature, the signing
certificate, and the Rekor transparency-log entry. Releases 1.0.3 and earlier
shipped separate `.sig` and `.crt` files instead.

The script below always verifies the release npm currently serves (the
latest). It needs `npm`, `gh` (authenticated), `sha256sum`, and `cosign` 3.x;
to pin an older release, replace the `VERSION` derivation with a literal such
as `VERSION=1.0.6`. Regex dots are written as `[.]` (not `\.`) on purpose:
some shells, notably Git Bash on Windows, mangle backslashes when passing
arguments to native executables:

```sh
REPO=mucklorna/opencode-env-loader
VERSION=$(npm view @mucklorna/opencode-env-loader version)
PKG=mucklorna-opencode-env-loader-$VERSION.tgz
TAG="v${VERSION//./[.]}"   # regex-safe dots for the identity check

# Download the release artifacts (tarball, signature bundle, checksums).
gh release download "v$VERSION" --repo "$REPO" \
  --pattern "$PKG" --pattern "$PKG.bundle" --pattern SHASUMS256.txt

# Checksum: the tarball must match SHASUMS256.txt.
sha256sum -c SHASUMS256.txt

# Signature: the bundle must chain to this repo's own publish workflow
# running for this exact release tag.
cosign verify-blob \
  --bundle "$PKG.bundle" \
  --certificate-identity-regexp \
    "^https://github[.]com/mucklorna/opencode-env-loader/[.]github/workflows/publish[.]yml@refs/tags/${TAG}\$" \
  --certificate-oidc-issuer-regexp '^https://token[.]actions[.]githubusercontent[.]com$' \
  "$PKG"
```

All three steps must pass. The identity pins the exact release tag: only the
repo's own publish workflow running for that tag can have produced the
signature. npm publishes the same tarball (trusted publishing with
provenance), so both copies must match `SHASUMS256.txt` — download the
artifacts from the GitHub release page manually if you prefer not to use
`gh`.

The publish workflow also records GitHub build provenance for the tarball
(`actions/attest`), which `gh attestation verify` checks:

```sh
gh attestation verify "$PKG" --repo "$REPO"
```
