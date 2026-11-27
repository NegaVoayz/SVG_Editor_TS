import { BASIC_PROVIDERS } from "../../plugin/BuiltinProviders.js";
import type {
  PluginContext,
  PluginDefinition,
} from "../../plugin/ExtensionPoints.js";

export class BasicPlugin implements PluginDefinition {
  public readonly id = "@svg-editor-ts/plugin-basic";
  public readonly contributes = {
    shapes: ["rect", "circle", "ellipse", "line", "text", "g", "polygon"],
    commands: [],
    decorators: [],
    attributes: [],
  } as const;

  public activate(context: PluginContext): void {
    for (const provider of BASIC_PROVIDERS) {
      context.registerShape(provider);
    }
  }
}

export const basicPlugin = new BasicPlugin();
export default basicPlugin;
