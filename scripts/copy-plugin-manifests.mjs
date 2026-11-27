import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const plugins = [
  "basic",
  "box",
  "box-label",
  "stats",
  "dir",
  "tree-star",
];

for (const plugin of plugins) {
  const source = join("src", "plugins", plugin, "package.json");
  const target = join("dist", "plugins", plugin);
  mkdirSync(target, { recursive: true });
  copyFileSync(source, join(target, "package.json"));
}
