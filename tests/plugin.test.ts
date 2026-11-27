import { describe, expect, it } from "vitest";

import {
  PluginHost,
  emptyContributions,
  type PluginDefinition,
} from "../src/index.js";
import { createDefaultPluginHost } from "../src/composition/defaultPlugins.js";
import { basicPlugin } from "../src/plugins/basic/index.js";
import { boxLabelPlugin } from "../src/plugins/box-label/index.js";
import { boxPlugin } from "../src/plugins/box/index.js";
import { dirPlugin } from "../src/plugins/dir/index.js";
import { statsPlugin } from "../src/plugins/stats/index.js";
import { treeStarPlugin } from "../src/plugins/tree-star/index.js";

describe("plugin host", () => {
  it("installs the default basic and box shape modules", () => {
    const host = createDefaultPluginHost();
    expect(host.installedIds()).toEqual([
      basicPlugin.id,
      boxPlugin.id,
      boxLabelPlugin.id,
      statsPlugin.id,
      dirPlugin.id,
      treeStarPlugin.id,
    ]);
    expect(host.shapes.kinds()).toEqual([
      "rect",
      "circle",
      "ellipse",
      "line",
      "text",
      "g",
      "polygon",
      "box",
    ]);
  });

  it("rejects a manifest mismatch without changing the host", () => {
    const host = new PluginHost();
    const plugin = basicPlugin;
    const mismatched: PluginDefinition = {
      id: "test.mismatch",
      contributes: {
        ...emptyContributions(),
        shapes: ["rect"],
      },
      activate(context) {
        plugin.activate(context);
      },
    };

    expect(() => {
      host.install(mismatched);
    }).toThrow("error: plugin manifest mismatch: test.mismatch");
    expect(host.shapes.kinds()).toEqual([]);
    expect(host.installedIds()).toEqual([]);
  });

  it("rejects duplicate registrations before committing the staged plugin", () => {
    const host = new PluginHost();
    host.install(basicPlugin);
    expect(() => {
      host.install(basicPlugin);
    }).toThrow("error: duplicate registration: shapes/rect");
    expect(host.installedIds()).toEqual([basicPlugin.id]);
  });

  it("rejects duplicates inside one staged plugin without partial installs", () => {
    const host = new PluginHost();
    const shape = createDefaultPluginHost().shapes.provider("rect");
    if (shape === undefined) {
      throw new Error("missing basic provider");
    }
    const duplicateShape: PluginDefinition = {
      id: "test.duplicate-shape",
      contributes: {
        ...emptyContributions(),
        shapes: [shape.kind, shape.kind],
      },
      activate(context) {
        context.registerShape(shape);
        context.registerShape(shape);
      },
    };

    expect(() => {
      host.install(duplicateShape);
    }).toThrow("error: duplicate registration: shapes/rect");
    expect(host.shapes.kinds()).toEqual([]);
    expect(host.installedIds()).toEqual([]);
  });

  it("rejects duplicate command names before committing the staged plugin", () => {
    const host = new PluginHost();
    const command = {
      name: "audit-command",
      help: "audit",
      execute(): string {
        return "";
      },
    };
    const duplicateCommand: PluginDefinition = {
      id: "test.duplicate-command",
      contributes: {
        ...emptyContributions(),
        commands: [command.name, command.name],
      },
      activate(context) {
        context.registerCommand(command);
        context.registerCommand(command);
      },
    };

    expect(() => {
      host.install(duplicateCommand);
    }).toThrow("error: duplicate registration: commands/audit-command");
    expect(host.commands()).toEqual([]);
    expect(host.installedIds()).toEqual([]);
  });

  it("rolls back a plugin that throws during activation", () => {
    const host = new PluginHost();
    const broken: PluginDefinition = {
      id: "test.broken",
      contributes: { ...emptyContributions(), shapes: ["broken"] },
      activate(context) {
        const rect = createDefaultPluginHost().shapes.provider("rect");
        if (rect === undefined) {
          throw new Error("missing test provider");
        }
        context.registerShape(rect);
        throw new Error("boom");
      },
    };

    expect(() => {
      host.install(broken);
    }).toThrow("error: plugin failed to activate: test.broken (boom)");
    expect(host.shapes.kinds()).toEqual([]);
  });
});
