import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const cli = join(root, "dist", "cli", "main.js");
const config = join(root, "plugins.config.json");
const workspace = mkdtempSync(join(tmpdir(), "svg-editor-ts-assembly-"));
mkdirSync(join(workspace, "docs"));
writeFileSync(join(workspace, "a.txt"), "a\n", "utf8");

const instructions =
  "dir; init; create g layer; create rect r 0 0 10 10 in layer; " +
  'create box b 0 0 20 10 "L"; stats; tree; help';

function run(args) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: workspace,
    encoding: "utf8",
  });
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

const codeAssembly = run([instructions]);
const configAssembly = run(["--config", config, instructions]);
if (
  codeAssembly.status !== configAssembly.status ||
  codeAssembly.stdout !== configAssembly.stdout ||
  codeAssembly.stderr !== configAssembly.stderr
) {
  process.stderr.write("code and config assemblies differ\n");
  process.stderr.write(`code:\n${codeAssembly.stdout}${codeAssembly.stderr}\n`);
  process.stderr.write(
    `config:\n${configAssembly.stdout}${configAssembly.stderr}\n`,
  );
  process.exitCode = 1;
} else {
  process.stdout.write("code and config assemblies are byte-identical\n");
}
