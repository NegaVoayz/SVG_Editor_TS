import type { ShapeProvider } from "./ShapeProvider.js";
import { ShapeRegistry } from "./Registry.js";
import type {
  AttributeHandler,
  CommandPlugin,
  ExtensionSnapshot,
  PluginContributions,
  PluginContext,
  PluginDefinition,
  PluginOptions,
  TreeDecorator,
} from "./ExtensionPoints.js";

export class PluginInstallError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "PluginInstallError";
  }
}

function sorted(values: readonly string[]): readonly string[] {
  return [...new Set(values)].sort();
}

function sameSet(left: readonly string[], right: readonly string[]): boolean {
  const a = sorted(left);
  const b = sorted(right);
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

class PluginDraft implements PluginContext {
  public readonly shapes: ShapeProvider[] = [];
  public readonly commands: CommandPlugin[] = [];
  public readonly decorators: TreeDecorator[] = [];
  public readonly attributes: AttributeHandler[] = [];

  public registerShape(shape: ShapeProvider): void {
    this.shapes.push(shape);
  }

  public registerCommand(command: CommandPlugin): void {
    this.commands.push(command);
  }

  public registerDecorator(decorator: TreeDecorator): void {
    this.decorators.push(decorator);
  }

  public registerAttributeHandler(handler: AttributeHandler): void {
    this.attributes.push(handler);
  }

  public contributed(): PluginContributions {
    return {
      shapes: this.shapes.map((shape) => shape.kind),
      commands: this.commands.map((command) => command.name),
      decorators: this.decorators.map((decorator) => decorator.name),
      attributes: this.attributes.map((handler) => handler.name),
    };
  }
}

export class PluginHost {
  private readonly shapeRegistry = new ShapeRegistry();
  private readonly commandMap = new Map<string, CommandPlugin>();
  private readonly decorators: TreeDecorator[] = [];
  private readonly attributeHandlers: AttributeHandler[] = [];
  private readonly installed: string[] = [];

  public get shapes(): ShapeRegistry {
    return this.shapeRegistry;
  }

  public install(
    definition: PluginDefinition,
    options: PluginOptions = {},
  ): void {
    const draft = new PluginDraft();
    try {
      definition.activate(draft, options);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new PluginInstallError(
        `error: plugin failed to activate: ${definition.id} (${reason})`,
      );
    }

    const actual = draft.contributed();
    if (
      !sameSet(definition.contributes.shapes, actual.shapes) ||
      !sameSet(definition.contributes.commands, actual.commands) ||
      !sameSet(definition.contributes.decorators, actual.decorators) ||
      !sameSet(definition.contributes.attributes, actual.attributes)
    ) {
      const declared = [
        ...definition.contributes.shapes,
        ...definition.contributes.commands,
        ...definition.contributes.decorators,
        ...definition.contributes.attributes,
      ];
      const registered = [
        ...actual.shapes,
        ...actual.commands,
        ...actual.decorators,
        ...actual.attributes,
      ];
      throw new PluginInstallError(
        `error: plugin manifest mismatch: ${definition.id} (declared: ${sorted(declared).join(", ")}, registered: ${sorted(registered).join(", ")})`,
      );
    }

    this.preflight(draft);
    for (const shape of draft.shapes) {
      this.shapeRegistry.register(shape);
    }
    for (const command of draft.commands) {
      this.commandMap.set(command.name, command);
    }
    this.decorators.push(...draft.decorators);
    this.attributeHandlers.push(...draft.attributes);
    this.installed.push(definition.id);
  }

  public installedIds(): readonly string[] {
    return this.installed;
  }

  public command(words: readonly string[]): CommandPlugin | undefined {
    for (let count = words.length; count > 0; count -= 1) {
      const phrase = words.slice(0, count).join(" ");
      const found = this.commandMap.get(phrase);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  }

  public commands(): readonly CommandPlugin[] {
    return [...this.commandMap.values()];
  }

  public treeDecorators(): readonly TreeDecorator[] {
    return this.decorators;
  }

  public registeredAttributeHandlers(): readonly AttributeHandler[] {
    return this.attributeHandlers;
  }

  public snapshot(): ExtensionSnapshot {
    return {
      shapes: this.shapeRegistry.allProviders(),
      commands: this.commands(),
      decorators: this.treeDecorators(),
      attributes: this.registeredAttributeHandlers(),
    };
  }

  private preflight(draft: PluginDraft): void {
    const duplicate = (category: string, name: string): never => {
      throw new PluginInstallError(
        `error: duplicate registration: ${category}/${name}`,
      );
    };
    const stagedShapes = new Set<string>();
    for (const shape of draft.shapes) {
      if (
        this.shapeRegistry.provider(shape.kind) !== undefined ||
        stagedShapes.has(shape.kind)
      ) {
        duplicate("shapes", shape.kind);
      }
      stagedShapes.add(shape.kind);
    }
    const stagedCommands = new Set<string>();
    for (const command of draft.commands) {
      if (
        this.commandMap.has(command.name) ||
        reservedCommand(command.name) ||
        stagedCommands.has(command.name)
      ) {
        duplicate("commands", command.name);
      }
      stagedCommands.add(command.name);
    }
    const stagedDecorators = new Set<string>();
    for (const decorator of draft.decorators) {
      if (
        this.decorators.some((entry) => entry.name === decorator.name) ||
        stagedDecorators.has(decorator.name)
      ) {
        duplicate("decorators", decorator.name);
      }
      stagedDecorators.add(decorator.name);
    }
    const stagedAttributes = new Set<string>();
    for (const handler of draft.attributes) {
      if (
        this.attributeHandlers.some((entry) => entry.name === handler.name) ||
        stagedAttributes.has(handler.name)
      ) {
        duplicate("attributes", handler.name);
      }
      stagedAttributes.add(handler.name);
    }
  }
}

function reservedCommand(name: string): boolean {
  return [
    "help",
    "exit",
    "quit",
    "tree",
    "show",
    "history",
    "zoom",
    "canvas",
    "create",
    "set",
    "delete",
    "move",
    "scale",
    "group",
    "ungroup",
    "addto",
    "front",
    "back",
    "undo",
    "redo",
    "checkout",
    "init",
    "read",
    "save",
  ].includes(name);
}
