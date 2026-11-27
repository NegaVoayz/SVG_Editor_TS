import {
  Decoration,
  TreeDecorator,
  type DecorationContext,
  type PluginContext,
  type PluginDefinition,
} from "../../plugin/ExtensionPoints.js";
import type { TreeRow } from "../../protocol/view/View.js";

export class ModifiedStarDecorator extends TreeDecorator {
  public readonly name = "modified-star";

  public decorate(
    row: TreeRow,
    context: DecorationContext,
  ): readonly Decoration[] {
    return context.document.changedSincePersisted(row.nodeId)
      ? [new Decoration("row-end", "*")]
      : [];
  }
}

export class TreeStarPlugin implements PluginDefinition {
  public readonly id = "@svg-editor-ts/plugin-tree-star";
  public readonly contributes = {
    shapes: [],
    commands: [],
    decorators: ["modified-star"],
    attributes: [],
  } as const;

  public activate(context: PluginContext): void {
    context.registerDecorator(new ModifiedStarDecorator());
  }
}

export const treeStarPlugin = new TreeStarPlugin();
export default treeStarPlugin;
