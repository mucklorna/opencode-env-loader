import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (path: string) => {
  try {
    return readFileSync(new URL(path, import.meta.url), "utf8");
  } catch {
    return "";
  }
};

const dependabot = read("../.github/dependabot.yml");
const autoMerge = read("../.github/workflows/dependabot-auto-merge.yml");

test("dependabot keeps routine dev updates separate from dev majors", () => {
  expect(dependabot).toMatch(
    /development-minor:\s*\n\s+dependency-type:\s*development\s*\n\s+update-types:\s*\[\s*"minor",\s*"patch"\s*\]/,
  );
  expect(dependabot).toMatch(
    /development-major:\s*\n\s+dependency-type:\s*development\s*\n\s+update-types:\s*\[\s*"major"\s*\]/,
  );
});

test("auto-merge workflow runs only for Dependabot pull requests in this repository", () => {
  expect(autoMerge).toMatch(/^on:\s*\n\s+pull_request:/m);
  expect(autoMerge).toContain("github.event.pull_request.user.login == 'dependabot[bot]'");
  expect(autoMerge).toContain("github.repository == 'mucklorna/opencode-env-loader'");
});

test("auto-merge is limited to the routine development group", () => {
  expect(autoMerge).toContain("steps.metadata.outputs.dependency-group == 'development-minor'");
  expect(autoMerge).toContain("steps.metadata.outputs.update-type != 'version-update:semver-major'");
  expect(autoMerge).toContain("gh pr merge --auto --squash");
});

test("auto-merge workflow pins the metadata action and grants minimal permissions", () => {
  expect(autoMerge).toMatch(/uses:\s*dependabot\/fetch-metadata@[0-9a-f]{40}\b/);
  expect(autoMerge).toMatch(/^permissions:\s*\{\s*\}$/m);
  expect(autoMerge).toMatch(/pull-requests:\s*write/);
  expect(autoMerge).toMatch(/contents:\s*write/);
  expect(autoMerge).not.toMatch(/actions\/checkout/);
});
