import { ContainerNode, isElementNode } from "../../model/node/index.js";
import { TreeQuery } from "../../model/query/TreeQuery.js";
import {
  CommandPlugin,
  type CommandRuntime,
  type PluginContext,
  type PluginDefinition,
} from "../../plugin/ExtensionPoints.js";

export class StatsCommand extends CommandPlugin {
  public readonly name = "stats";
  public readonly help =
    "    view     stats                  count elements by kind";

  public execute(
    arguments_: readonly string[],
    runtime: CommandRuntime,
  ): string {
    if (arguments_.length > 0) {
      throw new Error("error: stats takes no operands");
    }
    if (!runtime.document.hasDocument()) {
      throw new Error("error: no document. use 'init' or 'read' first");
    }
    const counts = new Map<string, number>();
    let total = 0;
    let containers = 0;
    for (const row of new TreeQuery(runtime.document).subtree()) {
      if (row.depth === 0) {
        continue;
      }
      if (row.node instanceof ContainerNode) {
        containers += 1;
        continue;
      }
      if (!isElementNode(row.node)) {
        continue;
      }
      const kind = row.node.elementName;
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
      total += 1;
    }
    const parts = [...counts].map(
      ([kind, count]) => `${kind}: ${String(count)}`,
    );
    parts.push(`(total ${String(total)}, containers ${String(containers)})`);
    return parts.join("  ");
  }
}

export class StatsPlugin implements PluginDefinition {
  public readonly id = "@svg-editor-ts/plugin-stats";
  public readonly contributes = {
    shapes: [],
    commands: ["stats"],
    decorators: [],
    attributes: [],
  } as const;

  public activate(context: PluginContext): void {
    context.registerCommand(new StatsCommand());
  }
}

export const statsPlugin = new StatsPlugin();
export default statsPlugin;
