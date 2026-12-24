import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const ci = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");

test("workflows job runs on the slim runner", () => {
  const workflowsJob = ci.split("\n  workflows:\n")[1]?.split("\n  dependency-review:")[0];
  expect(workflowsJob).toContain("runs-on: ubuntu-slim");
});

test("ci workflow can be dispatched manually", () => {
  expect(ci).toMatch(/^  workflow_dispatch:\s*$/m);
});

test("manual dispatch does not cancel a main push CI run", () => {
  expect(ci).toContain("group: ${{ github.workflow }}-${{ github.event_name }}-${{ github.ref }}");
  expect(ci).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
});
