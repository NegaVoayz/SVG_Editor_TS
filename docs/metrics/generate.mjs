import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import ts from "typescript";

const root = resolve(import.meta.dirname, "..", "..");
const argument = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index < 0 ? fallback : process.argv[index + 1] ?? fallback;
};
const base = argument("--base", "final");
const target = argument("--target", "HEAD");

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" });
}

function files(ref) {
  return git(["ls-tree", "-r", "--name-only", ref])
    .split(/\r?\n/u)
    .filter((file) => file.startsWith("src/") && file.endsWith(".ts"));
}

function contents(ref, file) {
  return git(["show", `${ref}:${file}`]);
}

function category(file) {
  if (file.startsWith("src/plugins/")) return "plugin";
  if (
    file.startsWith("src/composition/") ||
    file === "src/plugin/PluginHost.ts" ||
    file === "src/plugin/PluginConfig.ts"
  ) {
    return "assembly";
  }
  return "core";
}

function complexity(source, file) {
  const tree = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  let count = 1;
  const visit = (node) => {
    if (
      ts.isIfStatement(node) ||
      ts.isForStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isForOfStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isDoStatement(node) ||
      ts.isCaseClause(node) ||
      ts.isCatchClause(node) ||
      ts.isConditionalExpression(node) ||
      (ts.isBinaryExpression(node) &&
        [
          ts.SyntaxKind.AmpersandAmpersandToken,
          ts.SyntaxKind.BarBarToken,
          ts.SyntaxKind.QuestionQuestionToken,
        ].includes(node.operatorToken.kind))
    ) {
      count += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return count;
}

function measure(ref) {
  const result = {
    core: { files: 0, lines: 0, complexity: 0 },
    assembly: { files: 0, lines: 0, complexity: 0 },
    plugin: { files: 0, lines: 0, complexity: 0 },
  };
  for (const file of files(ref)) {
    const source = contents(ref, file);
    const bucket = result[category(file)];
    bucket.files += 1;
    bucket.lines += source
      .split(/\r?\n/u)
      .filter((line) => line.trim() !== "").length;
    bucket.complexity += complexity(source, file);
  }
  return result;
}

const before = measure(base);
const after = measure(target);
const baseCommit = git(["rev-parse", `${base}^{commit}`]).trim();
const targetCommit = git(["rev-parse", `${target}^{commit}`]).trim();
const targetLabel =
  target === "p2" ? `\`${target}\`` : `\`${target}\` (${targetCommit})`;
const rows = ["core", "assembly", "plugin"].map((key) => {
  const old = before[key];
  const now = after[key];
  return `| ${key} | ${old.files} | ${now.files} | ${old.lines} | ${now.lines} | ${old.complexity} | ${now.complexity} | ${now.complexity - old.complexity} |`;
});

const report = [
  "# Phase 2 plugin metrics",
  "",
  `Generated from \`${base}\` (${baseCommit}) to ${targetLabel} by \`node docs/metrics/generate.mjs --write\`.`,
  "",
  "The Phase 2 file inventory and responsibilities are recorded in",
  "[`files.md`](./files.md).",
  "",
  "Line counts are nonblank TypeScript source lines. Complexity is a",
  "deterministic decision-point count produced by the TypeScript compiler AST.",
  "",
  "| Responsibility | Base files | Target files | Base lines | Target lines | Base complexity | Target complexity | Delta |",
  "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ...rows,
  "",
  "The target values describe the selected target ref. For the delivery report",
  "they are generated from `final` to the `p2` tag.",
  "",
].join("\n");

if (process.argv.includes("--write")) {
  writeFileSync(join(import.meta.dirname, "report.md"), report, "utf8");
  process.stdout.write("wrote docs/metrics/report.md\n");
} else {
  process.stdout.write(report);
}
