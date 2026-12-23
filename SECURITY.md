# Security Policy

## Reporting a vulnerability

Please report suspected vulnerabilities privately at
<https://github.com/mucklorna/opencode-env-loader/security/advisories/new>.
Do not open a public issue for anything that looks exploitable.

## Threat model

`opencode-env-loader` reads dotenv files and delivers the values to processes
that OpenCode starts on the user's behalf:

- The user file `~/.config/opencode/.env` is always read: it lives in the
  user's own OpenCode config directory and is trusted like the rest of that
  directory.
- The project file `<project>/.opencode/.env` is read only after the
  session's permission rules approve reading it. `read *.env` is `ask` in the
  default policy, so the user sees the standard prompt; "Allow always" saves
  the approval for the project. A rejection, an error, or a timeout counts as
  declined and the file is skipped (fail closed). `project: "never"` disables
  the file entirely.
- Extra files from the `files` option are set in `opencode.json(c)` by the
  user, so they carry the same trust as the configuration itself.

### What the plugin treats as a boundary

- The denylist (`PATH`, `NODE_OPTIONS`, `LD_PRELOAD`, shell startup hooks,
  `OPENCODE_CONFIG`, …) is best-effort defense-in-depth, not the security
  boundary. The boundary is project approval: an approved `.env` can still
  run `!command`, which is arbitrary code execution by design.
- Diagnostics surfaces (`status`, `reload`, the `updated` event, the TUI
  dialog, and the GUI panel) name keys, files, and line numbers — never
  values. The dedicated `values` RPC method returns the applied key→value map
  to other plugins and clients: it mirrors delivery (project keys appear only
  after their file is approved), and env-loader registers no agent-facing
  tool, so the model cannot read the map. A failed `!command` reports its
  exit code, signal, or error code; stderr is discarded so a failure cannot
  echo a secret.
- Values are kept in the plugin instance's memory. `process.env` of the
  server is never written, so unrelated server processes (providers, LSP,
  formatters) do not receive the variables.

### Known scope considerations

- The shared OpenCode server can have several locations open at once. Values
  load per location, but shell delivery has no per-session scoping hook, so
  values of one location can reach shells created in another location on the
  same server. Only mix sensitive project files with locations you control.
- Remote MCP servers receive values as request headers. The transform fills
  only header entries the server's config declares empty and never adds
  headers, so an endpoint gets exactly the keys the user pointed at it.
- An approved project can rotate `!command` contents and the next session
  start re-runs them. Review `.opencode/.env` like you review other project
  config.

## Verifying release artifacts

Every release since 1.0.4 ships a sigstore bundle (`*.tgz.bundle`) next to
the tarball and `SHASUMS256.txt`: one file with the signature, the signing
certificate, and the Rekor transparency-log entry. Releases 1.0.3 and earlier
shipped separate `.sig` and `.crt` files instead.

Verify a tarball with cosign 3.x (substitute the release you are checking):

```sh
cosign verify-blob \
  --bundle mucklorna-opencode-env-loader-1.0.4.tgz.bundle \
  --certificate-identity-regexp \
    '^https://github\.com/mucklorna/opencode-env-loader/\.github/workflows/publish\.yml@refs/tags/v1\.0\.4$' \
  --certificate-oidc-issuer-regexp '^https://token\.actions\.githubusercontent\.com$' \
  mucklorna-opencode-env-loader-1.0.4.tgz
```

The identity pins the exact release tag: only the repo's own publish workflow
running for that tag can have produced the signature. npm publishes the same
tarball (trusted publishing with provenance), so both copies must match
`SHASUMS256.txt`.
