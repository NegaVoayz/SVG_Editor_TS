import { BOX_PROVIDERS } from "../../plugin/BuiltinProviders.js";
import {
  AttributeHandler,
  ParsedPluginAttribute,
  type AttributeApplyContext,
  type PluginContext,
  type PluginDefinition,
} from "../../plugin/ExtensionPoints.js";
import { isElementNode, PlainTextNode } from "../../model/node/index.js";
import { Paint } from "../../model/values/Paint.js";
import { ATTRIBUTES } from "../../protocol/attr/spec.js";
import {
  AttributeSet,
  CompositeContentSet,
  NodeName,
} from "../../protocol/event/EditEvent.js";

export class BoxAttributeHandler extends AttributeHandler {
  public readonly name = "box-attributes";

  public handles(node: Parameters<AttributeHandler["handles"]>[0], attribute: string): boolean {
    return node.elementName === "g" &&
      node.dataKind === "box" &&
      (attribute === "fill" || attribute === "label");
  }

  public parse(attribute: string, value: string): ParsedPluginAttribute {
    if (attribute === "fill") {
      return new ParsedPluginAttribute(
        ATTRIBUTES["fill"]?.parse(value) ?? value,
        value,
      );
    }
    return new ParsedPluginAttribute(value, value);
  }

  public apply(context: AttributeApplyContext) {
    if (!isElementNode(context.node) || context.node.id === "") {
      throw new Error("error: box has no id");
    }
    const id = context.node.id;
    if (context.attribute === "fill") {
      const target = context.document.find(`${id}-rect`);
      const node = target === undefined ? undefined : context.edit.find(target);
      if (target === undefined || node === undefined || !isElementNode(node)) {
        throw new Error(`error: composite ${id} has no rect child`);
      }
      const replacement = ATTRIBUTES["fill"]?.apply(node, context.value) ?? null;
      if (replacement === null) {
        throw new Error("error: unknown attribute: fill");
      }
      context.edit.update(target, replacement);
      return new AttributeSet(
        new NodeName("g", id),
        "fill",
        context.value instanceof Paint
          ? context.value.toSvgText()
          : typeof context.value === "number"
            ? String(context.value)
            : context.attribute,
      );
    }

    const labelId = context.document.find(`${id}-label`);
    const label =
      labelId === undefined ? undefined : context.edit.find(labelId);
    if (labelId === undefined || label === undefined || !isElementNode(label)) {
      throw new Error(`error: composite ${id} has no label child`);
    }
    const content =
      typeof context.value === "string" ? context.value : "";
    const textChild = context.document
      .children(labelId)
      .find((child) => context.edit.find(child) instanceof PlainTextNode);
    const previous =
      textChild === undefined
        ? ""
        : (context.edit.find(textChild) as PlainTextNode).content;
    if (textChild === undefined) {
      context.edit.appendChild(labelId, new PlainTextNode(content));
    } else {
      context.edit.update(textChild, new PlainTextNode(content));
    }
    return new CompositeContentSet(
      new NodeName("box", id),
      "label",
      content,
      previous,
    );
  }
}

export class BoxPlugin implements PluginDefinition {
  public readonly id = "@svg-editor-ts/plugin-box";
  public readonly contributes = {
    shapes: ["box"],
    commands: [],
    decorators: [],
    attributes: ["box-attributes"],
  } as const;

  public activate(context: PluginContext): void {
    for (const provider of BOX_PROVIDERS) {
      context.registerShape(provider);
    }
    context.registerAttributeHandler(new BoxAttributeHandler());
  }
}

export const boxPlugin = new BoxPlugin();
export default boxPlugin;
