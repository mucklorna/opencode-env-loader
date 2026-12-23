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

test("panel unwraps the RPC output envelope before storing status", () => {
  const unpack = source.match(/const\s+json\s*=[\s\S]*?as\s+EnvStatusView/);
  expect(unpack).not.toBeNull();
  expect(unpack![0]).toMatch(/output\??:/);
  expect(source).not.toMatch(/status:\s*result\.json\s*as\s+EnvStatusView/);
});
