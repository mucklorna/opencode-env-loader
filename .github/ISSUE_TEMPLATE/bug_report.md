---
name: Bug report
about: Something does not work as documented
labels: bug
---

## What happened

A clear description of the problem.

## What you expected

The behavior you expected instead.

## Environment

- OpenCode version (`opencode --version`):
- OS:
- Plugin version (npm tag, git ref, or local path):
- Relevant plugin options (`project`, `files`, …):

## Reproduction

Minimal steps or a snippet of the `.env` and `opencode.json(c)` involved.
Do **not** paste variable values — key names are enough, and the plugin never
needs the values to diagnose.

## Diagnostics

Output of the status RPC is helpful:

```sh
opencode api post "/api/rpc/env-loader/status" --data '{"input":{}}'
```
