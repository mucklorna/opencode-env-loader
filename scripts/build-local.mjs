/** Mirror src/ and gui/ into plugin/ — the local dev deployment opencode loads. */
import { copyFileSync, cpSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const plugin = join(root, "plugin");

rmSync(plugin, { recursive: true, force: true });
mkdirSync(plugin, { recursive: true });
cpSync(join(root, "src"), plugin, { recursive: true });
copyFileSync(join(root, "gui", "plugin.toml"), join(plugin, "plugin.toml"));
copyFileSync(join(root, "gui", "init.ts"), join(plugin, "init.ts"));
console.log("plugin/ rebuilt from src/ and gui/");
