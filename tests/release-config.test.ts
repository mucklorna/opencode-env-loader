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
