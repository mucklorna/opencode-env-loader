import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../gui/init.ts", import.meta.url), "utf8");

test("toggle command carries the env slash name", () => {
  expect(source).toMatch(/id:\s*"toggle"[\s\S]*?slash:\s*\{\s*name:\s*"env"\s*\}/);
});

test("panel imports the shared status type instead of redeclaring it", () => {
  expect(source).toMatch(/import\s+type\s+\{\s*EnvStatus\s*\}\s+from\s+"\.\.\/src\/types\.ts"/);
  expect(source).not.toMatch(/interface\s+EnvStatusView/);
});

test("panel unwraps the RPC output envelope before storing status", () => {
  const unpack = source.match(/const\s+json\s*=[\s\S]*?as\s+EnvStatus/);
  expect(unpack).not.toBeNull();
  expect(unpack![0]).toMatch(/output\??:/);
  expect(source).not.toMatch(/status:\s*result\.json\s+as\s+EnvStatus/);
});

test("panel refreshes when the server emits the updated event", () => {
  expect(source).toMatch(/Server\.OnEvent\(\s*"rpc\.env-loader\.updated"/);
});
