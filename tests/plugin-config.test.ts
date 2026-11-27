import {
  mkdirSync,
  mkdtempSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { loadPluginConfig } from "../src/index.js";

interface FixturePlugin {
  readonly directory: string;
  readonly module: string;
}

function packageFor(
  root: string,
  directory: string,
  contributes: Record<string, readonly string[]>,
  source: string,
): FixturePlugin {
  const path = join(root, directory);
  mkdirSync(path, { recursive: true });
  writeFileSync(
    join(path, "package.json"),
    JSON.stringify({
      name: `test-${directory}`,
      type: "module",
      main: "./index.mjs",
      contributes: {
        shapes: [],
        commands: [],
        decorators: [],
        attributes: [],
        ...contributes,
      },
    }),
    "utf8",
  );
  writeFileSync(join(path, "index.mjs"), source, "utf8");
  return { directory: path, module: `./${directory}/index.mjs` };
}

function config(root: string, plugins: readonly object[]): string {
  const path = join(root, "plugins.config.json");
  writeFileSync(path, JSON.stringify({ plugins }), "utf8");
  return path;
}

describe("plugin config loader", () => {
  it("loads entries in order, skips disabled entries and passes options", async () => {
    const root = mkdtempSync(join(tmpdir(), "svg-editor-ts-config-"));
    const first = packageFor(
      root,
      "first",
      { shapes: ["diamond"] },
      'export default { id: "test.first", activate(context, options) { context.registerShape({ kind: options.kind, create() { throw new Error("unused"); } }); } };',
    );
    const disabled = packageFor(
      root,
      "disabled",
      { shapes: ["arrow"] },
      'export default { id: "test.disabled", activate(context) { context.registerShape({ kind: "arrow", create() { throw new Error("unused"); } }); } };',
    );
    const loaded = await loadPluginConfig(
      config(root, [
        { module: first.module, options: { kind: "diamond" } },
        { module: disabled.module, enabled: false },
      ]),
    );
    expect(loaded.diagnostics).toEqual([]);
    expect(loaded.host.shapes.kinds()).toEqual(["diamond"]);
  });

  it("reports a missing module and continues with later entries", async () => {
    const root = mkdtempSync(join(tmpdir(), "svg-editor-ts-config-"));
    const valid = packageFor(
      root,
      "valid",
      { shapes: ["diamond"] },
      'export default { id: "test.valid", activate(context) { context.registerShape({ kind: "diamond", create() { throw new Error("unused"); } }); } };',
    );
    const loaded = await loadPluginConfig(
      config(root, [
        { module: "./missing/index.mjs" },
        { module: valid.module },
      ]),
    );
    expect(loaded.diagnostics).toEqual([
      "error: plugin not found: ./missing/index.mjs",
    ]);
    expect(loaded.host.shapes.kinds()).toEqual(["diamond"]);
  });

  it("reports missing default, mismatch, activation failure and duplicates", async () => {
    const root = mkdtempSync(join(tmpdir(), "svg-editor-ts-config-"));
    packageFor(root, "no-default", {}, "export const value = 1;");
    packageFor(
      root,
      "mismatch",
      { shapes: ["diamond"] },
      'export default { id: "test.mismatch", activate() {} };',
    );
    packageFor(
      root,
      "throws",
      { shapes: ["arrow"] },
      'export default { id: "test.throws", activate() { throw new Error("boom"); } };',
    );
    packageFor(
      root,
      "duplicate-a",
      { shapes: ["box"] },
      'export default { id: "test.a", activate(context) { context.registerShape({ kind: "box", create() {} }); } };',
    );
    packageFor(
      root,
      "duplicate-b",
      { shapes: ["box"] },
      'export default { id: "test.b", activate(context) { context.registerShape({ kind: "box", create() {} }); } };',
    );
    const loaded = await loadPluginConfig(
      config(root, [
        { module: "./no-default/index.mjs" },
        { module: "./mismatch/index.mjs" },
        { module: "./throws/index.mjs" },
        { module: "./duplicate-a/index.mjs" },
        { module: "./duplicate-b/index.mjs" },
      ]),
    );
    expect(loaded.diagnostics).toEqual([
      "error: plugin has no default export: ./no-default/index.mjs",
      "error: plugin manifest mismatch: test.mismatch (declared: diamond, registered: )",
      "error: plugin failed to activate: test.throws (boom)",
      "error: duplicate registration: shapes/box",
    ]);
  });

  it("falls back to the default code assembly for invalid config", async () => {
    const root = mkdtempSync(join(tmpdir(), "svg-editor-ts-config-"));
    const path = join(root, "broken.json");
    writeFileSync(path, "{", "utf8");
    const loaded = await loadPluginConfig(path);
    expect(loaded.usedDefault).toBe(true);
    expect(loaded.diagnostics).toEqual(["error: invalid plugin config"]);
    expect(loaded.host.shapes.provider("rect")).toBeDefined();
    expect(loaded.host.shapes.provider("box")).toBeDefined();
  });

  it("rejects an array where plugin options require an object", async () => {
    const root = mkdtempSync(join(tmpdir(), "svg-editor-ts-config-"));
    const basic = packageFor(
      root,
      "basic",
      { shapes: ["rect"] },
      'export default { id: "test.basic", activate(context) { context.registerShape({ kind: "rect", create() { throw new Error("unused"); } }); } };',
    );
    const loaded = await loadPluginConfig(
      config(root, [{ module: basic.module, options: [] }]),
    );
    expect(loaded.usedDefault).toBe(true);
    expect(loaded.diagnostics).toEqual(["error: invalid plugin config"]);
    expect(loaded.host.shapes.provider("rect")).toBeDefined();
    expect(loaded.host.shapes.provider("box")).toBeDefined();
  });
});
