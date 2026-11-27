import { BOX_PROVIDERS } from "../../plugin/BuiltinProviders.js";
import type {
  PluginContext,
  PluginDefinition,
} from "../../plugin/ExtensionPoints.js";

export class BoxPlugin implements PluginDefinition {
  public readonly id = "@svg-editor-ts/plugin-box";
  public readonly contributes = {
    shapes: ["box"],
    commands: [],
    decorators: [],
    attributes: [],
  } as const;

  public activate(context: PluginContext): void {
    for (const provider of BOX_PROVIDERS) {
      context.registerShape(provider);
    }
  }
}

export const boxPlugin = new BoxPlugin();
