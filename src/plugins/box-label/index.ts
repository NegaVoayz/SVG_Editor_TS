import { isElementNode } from "../../model/node/index.js";
import {
  Decoration,
  TreeDecorator,
  type PluginContext,
  type PluginDefinition,
} from "../../plugin/ExtensionPoints.js";
import type { TreeRow } from "../../protocol/view/View.js";

export class BoxLabelDecorator extends TreeDecorator {
  public readonly name = "box-label";

  public decorate(row: TreeRow): readonly Decoration[] {
    return isElementNode(row.shape) &&
      row.shape.elementName === "g" &&
      row.shape.dataKind === "box"
      ? [new Decoration("name", "(box)")]
      : [];
  }
}

export class BoxLabelPlugin implements PluginDefinition {
  public readonly id = "@svg-editor-ts/plugin-box-label";
  public readonly contributes = {
    shapes: [],
    commands: [],
    decorators: ["box-label"],
    attributes: [],
  } as const;

  public activate(context: PluginContext): void {
    context.registerDecorator(new BoxLabelDecorator());
  }
}

export const boxLabelPlugin = new BoxLabelPlugin();
export default boxLabelPlugin;
