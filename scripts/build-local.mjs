/** Mirror src/ and gui/ into plugin/ — the local dev deployment opencode loads. */
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const plugin = join(root, "plugin");

rmSync(plugin, { recursive: true, force: true });
mkdirSync(plugin, { recursive: true });
cpSync(join(root, "src"), plugin, { recursive: true });
copyFileSync(join(root, "gui", "plugin.toml"), join(plugin, "plugin.toml"));
// The local layout flattens gui/ and src/ into one folder, so the GUI half's
// `../src/types.ts` import becomes `./types.ts`.
const gui = readFileSync(join(root, "gui", "init.ts"), "utf8").replace(
  '"../src/types.ts"',
  '"./types.ts"',
);
writeFileSync(join(plugin, "init.ts"), gui);
console.log("plugin/ rebuilt from src/ and gui/");
