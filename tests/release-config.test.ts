import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../release-please-config.json", import.meta.url), "utf8"));

test("manifest config registers the root package", () => {
  expect(config.packages).toBeDefined();
  expect(config.packages["."]).toBeDefined();
});

test("release tags keep the historical v* format", () => {
  expect(config.packages["."]["include-component-in-tag"]).toBe(false);
});

test("toml extra-file keeps gui/plugin.toml in sync", () => {
  const extras = config.packages["."]["extra-files"] ?? config["extra-files"];
  expect(extras).toContainEqual({
    type: "toml",
    path: "gui/plugin.toml",
    jsonpath: "$.version",
  });
});

const publishWorkflow = readFileSync(new URL("../.github/workflows/publish.yml", import.meta.url), "utf8");

test("publish workflow does not use a deployment environment", () => {
  expect(publishWorkflow).not.toMatch(/^\s*environment:/m);
});

test("publish workflow only runs from v* tag refs", () => {
  expect(publishWorkflow).toMatch(
    /^\s*if:\s*github\.ref_type == 'tag' && startsWith\(github\.ref, 'refs\/tags\/v'\)\s*$/m,
  );
});

test("publish workflow passes the tarball with an explicit ./ prefix", () => {
  expect(publishWorkflow).toContain('npm publish "./$TARBALL" --access public');
});

const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");

test("changelog has no dead issue or pull request links after the repository recreate", () => {
  expect(changelog).not.toMatch(/github\.com\/mucklorna\/opencode-env-loader\/(?:issues|pull)\/\d+/);
});
