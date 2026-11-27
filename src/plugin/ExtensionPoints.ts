import type { Document } from "../model/document/Document.js";
import type { Element } from "../model/node/index.js";
import type { Vid } from "../model/store/hiveState.js";
import type { UnitOfWork } from "../model/uow/UnitOfWork.js";
import type { AttributeValue } from "../protocol/attr/spec.js";
import type { EditEvent } from "../protocol/event/EditEvent.js";
import type { TreeRow } from "../protocol/view/View.js";
import type { ShapeProvider } from "./ShapeProvider.js";

export interface PluginContributions {
  readonly shapes: readonly string[];
  readonly commands: readonly string[];
  readonly decorators: readonly string[];
  readonly attributes: readonly string[];
}

export type PluginOptions = Readonly<Record<string, unknown>>;

export interface PluginDefinition {
  readonly id: string;
  readonly contributes: PluginContributions;
  activate(context: PluginContext, options: PluginOptions): void;
}

export interface PluginContext {
  registerShape(shape: ShapeProvider): void;
  registerCommand(command: CommandPlugin): void;
  registerDecorator(decorator: TreeDecorator): void;
  registerAttributeHandler(handler: AttributeHandler): void;
}

export interface CommandRuntime {
  readonly document: Document;
}

export abstract class CommandPlugin {
  public abstract readonly name: string;
  public abstract readonly help: string;

  public abstract execute(
    arguments_: readonly string[],
    runtime: CommandRuntime,
  ): string;
}

export class Decoration {
  public constructor(
    public readonly position: "name" | "row-end",
    public readonly text: string,
  ) {}
}

export interface DecorationContext {
  readonly document: Document;
}

export abstract class TreeDecorator {
  public abstract readonly name: string;

  public abstract decorate(
    row: TreeRow,
    context: DecorationContext,
  ): readonly Decoration[];
}

export interface AttributeApplyContext {
  readonly document: Document;
  readonly nodeId: Vid;
  readonly node: Element;
  readonly attribute: string;
  readonly value: AttributeValue;
  readonly edit: UnitOfWork;
}

export class ParsedPluginAttribute {
  public constructor(
    public readonly value: AttributeValue,
    public readonly displayValue: string,
  ) {}
}

export abstract class AttributeHandler {
  public abstract readonly name: string;

  public abstract handles(node: Element, attribute: string): boolean;

  public abstract parse(
    attribute: string,
    value: string,
  ): ParsedPluginAttribute;

  public abstract apply(
    context: AttributeApplyContext,
  ): EditEvent | null;
}

export interface ExtensionSnapshot {
  readonly shapes: readonly ShapeProvider[];
  readonly commands: readonly CommandPlugin[];
  readonly decorators: readonly TreeDecorator[];
  readonly attributes: readonly AttributeHandler[];
}

export function emptyContributions(): PluginContributions {
  return { shapes: [], commands: [], decorators: [], attributes: [] };
}
