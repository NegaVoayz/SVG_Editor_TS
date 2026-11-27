import {
  Group,
  isElementNode,
  PlainTextNode,
  Polygon,
  Rect,
  TextCommon,
  TextWrapper,
} from "../model/node/index.js";
import { parseColor } from "../model/values/Color.js";
import { IdentityAttr } from "../model/values/IdentityAttr.js";
import { Length } from "../model/values/Length.js";
import type { LengthPercentage } from "../model/values/LengthPercentage.js";
import { sumLengths } from "../model/values/geometry.js";
import { parseLength } from "../model/values/parseValues.js";
import { PaintAttr } from "../model/values/PaintAttr.js";
import { Points } from "../model/values/Points.js";
import type { NodeRef } from "../protocol/NodeRef.js";
import {
  CreateCircle,
  CreateEllipse,
  CreateGroup,
  CreateLine,
  CreateRect,
  CreateText,
  CreatedChild,
  CreateIntent,
} from "../protocol/cmd/Create.js";
import { ProviderParseError, ShapeProvider } from "./ShapeProvider.js";
import type { CompositeShapeProvider } from "./ShapeProvider.js";
import type { Document } from "../model/document/Document.js";
import type { ParsedNode, ParsedSvg } from "../io/SvgReader.js";
import { SvgReadError } from "../io/SvgReader.js";
import type { Element } from "../model/node/index.js";
import type { Vid } from "../model/store/hiveState.js";

function length(word: string | undefined, name: string): LengthPercentage {
  const value = parseLength(word ?? "");
  if (value === null) {
    throw new ProviderParseError(
      `error: cannot read '${word ?? ""}' as a ${name}`,
    );
  }
  return value;
}

function optionalColor(
  word: string | undefined,
  name: string,
) {
  if (word === undefined) {
    return null;
  }
  const value = parseColor(word);
  if (value === null) {
    throw new ProviderParseError(
      `error: cannot read '${word}' as a ${name}`,
    );
  }
  return value;
}

function arity(args: readonly string[], counts: readonly number[], kind: string): void {
  if (!counts.includes(args.length)) {
    throw new ProviderParseError(
      `error: ${kind} takes ${counts.join(" or ")} operand${counts.some((count) => count !== 1) ? "s" : ""}`,
    );
  }
}

export class RectProvider extends ShapeProvider {
  public readonly kind = "rect";

  public create(
    id: string,
    args: readonly string[],
    parent: NodeRef,
    parentNamed: boolean,
  ): CreateIntent {
    arity(args, [4, 5], this.kind);
    return new CreateRect(
      id,
      length(args[0], "length"),
      length(args[1], "length"),
      length(args[2], "length"),
      length(args[3], "length"),
      optionalColor(args[4], "fill"),
      parent,
      parentNamed,
    );
  }
}

export class CircleProvider extends ShapeProvider {
  public readonly kind = "circle";

  public create(
    id: string,
    args: readonly string[],
    parent: NodeRef,
    parentNamed: boolean,
  ): CreateIntent {
    arity(args, [3, 4], this.kind);
    return new CreateCircle(
      id,
      length(args[0], "length"),
      length(args[1], "length"),
      length(args[2], "length"),
      optionalColor(args[3], "fill"),
      parent,
      parentNamed,
    );
  }
}

export class EllipseProvider extends ShapeProvider {
  public readonly kind = "ellipse";

  public create(
    id: string,
    args: readonly string[],
    parent: NodeRef,
    parentNamed: boolean,
  ): CreateIntent {
    arity(args, [4, 5], this.kind);
    return new CreateEllipse(
      id,
      length(args[0], "length"),
      length(args[1], "length"),
      length(args[2], "length"),
      length(args[3], "length"),
      optionalColor(args[4], "fill"),
      parent,
      parentNamed,
    );
  }
}

export class LineProvider extends ShapeProvider {
  public readonly kind = "line";

  public create(
    id: string,
    args: readonly string[],
    parent: NodeRef,
    parentNamed: boolean,
  ): CreateIntent {
    arity(args, [4, 5], this.kind);
    return new CreateLine(
      id,
      length(args[0], "length"),
      length(args[1], "length"),
      length(args[2], "length"),
      length(args[3], "length"),
      optionalColor(args[4], "stroke"),
      parent,
      parentNamed,
    );
  }
}

export class TextProvider extends ShapeProvider {
  public readonly kind = "text";

  public create(
    id: string,
    args: readonly string[],
    parent: NodeRef,
    parentNamed: boolean,
  ): CreateIntent {
    arity(args, [3], this.kind);
    return new CreateText(
      id,
      length(args[0], "length"),
      length(args[1], "length"),
      args[2] ?? "",
      parent,
      parentNamed,
    );
  }
}

export class GroupProvider extends ShapeProvider {
  public readonly kind = "g";

  public create(
    id: string,
    args: readonly string[],
    parent: NodeRef,
    parentNamed: boolean,
  ): CreateIntent {
    arity(args, [0], this.kind);
    return new CreateGroup(id, parent, parentNamed);
  }
}

export class PolygonProvider extends ShapeProvider {
  public readonly kind = "polygon";

  public create(
    id: string,
    args: readonly string[],
    parent: NodeRef,
    parentNamed: boolean,
  ): CreateIntent {
    if (args.length === 0) {
      throw new ProviderParseError(
        "create polygon takes '<id> \"<x,y ...>\" [fill] [in <gid>]' or '<id> <x> <y> ... [fill] [in <gid>]'",
      );
    }
    const quotedForm = args.length <= 2;
    const fillWord = quotedForm
      ? args[1]
      : args.length % 2 === 1
        ? args.at(-1)
        : undefined;
    const pointText = quotedForm
      ? (args[0] ?? "")
      : args.slice(0, fillWord === undefined ? args.length : -1).join(" ");
    const points = Points.parse(pointText);
    if (points === null) {
      throw new ProviderParseError(
        `error: cannot read '${pointText}' as points: at least three coordinate pairs are required`,
      );
    }
    return new PolygonIntent(
      id,
      points,
      optionalColor(fillWord, "fill"),
      parent,
      parentNamed,
    );
  }
}

export class PolygonIntent extends CreateIntent {
  public constructor(
    id: string,
    public readonly points: Points,
    public readonly fill: ReturnType<typeof optionalColor>,
    parent: NodeRef,
    parentNamed: boolean,
  ) {
    super(id, parent, parentNamed);
  }

  public build(): ReturnType<CreateIntent["build"]> {
    return new Polygon(
      this.points,
      new IdentityAttr(this.id),
      new PaintAttr(this.fill),
    );
  }
}

export class BoxProvider
  extends ShapeProvider
  implements CompositeShapeProvider
{
  public readonly kind = "box";
  public readonly composite = true as const;
  public readonly ungroupable = false;
  public readonly contentAttribute = "label";

  public create(
    id: string,
    args: readonly string[],
    parent: NodeRef,
    parentNamed: boolean,
  ): CreateIntent {
    arity(args, [5, 6], this.kind);
    return new BoxIntent(
      id,
      length(args[0], "length"),
      length(args[1], "length"),
      length(args[2], "length"),
      length(args[3], "length"),
      args[4] ?? "",
      optionalColor(args[5], "fill"),
      parent,
      parentNamed,
    );
  }

  public matches(node: Element): boolean {
    return node.elementName === "g" && node.dataKind === "box";
  }

  public describe(): string {
    return "box";
  }

  public handlesAttribute(attribute: string): boolean {
    return attribute === "fill";
  }

  public attributeTargets(
    document: Document,
    node: Element,
    attribute: string,
  ): readonly Vid[] {
    if (attribute !== "fill" || node.elementName !== "g") {
      return [];
    }
    const group = document.find(node.id);
    const outline = document.find(`${node.id}-rect`);
    return group === undefined || outline === undefined
      ? []
      : [group, outline];
  }

  public contentTarget(document: Document, node: Element): Vid | null {
    return node.elementName === "g"
      ? (document.find(`${node.id}-label`) ?? null)
      : null;
  }

  public override validate(parsed: ParsedSvg): void {
    const visit = (current: ParsedNode): void => {
      if (
        isElementNode(current.node) &&
        current.node.elementName === "g" &&
        current.node.dataKind === "box"
      ) {
        const id = current.node.id;
        const outline = current.children.find(
          (child) =>
            isElementNode(child.node) &&
            child.node.id === `${id}-rect`,
        );
        const label = current.children.find(
          (child) =>
            isElementNode(child.node) &&
            child.node.id === `${id}-label`,
        );
        if (
          outline === undefined ||
          !isElementNode(outline.node) ||
          outline.node.elementName !== "rect"
        ) {
          throw new SvgReadError(`composite ${id} has no rect child`);
        }
        if (
          label === undefined ||
          !isElementNode(label.node) ||
          label.node.elementName !== "text"
        ) {
          throw new SvgReadError(`composite ${id} has no label child`);
        }
        if (
          !label.children.some(
            (child) => child.node instanceof PlainTextNode,
          )
        ) {
          throw new SvgReadError(`composite ${id} label has no text child`);
        }
      }
      for (const child of current.children) {
        visit(child);
      }
    };
    visit(parsed.root);
  }

  public override ownsRequiredChild(
    document: Document,
    child: Vid,
  ): boolean {
    const parent = document.parent(child);
    const node = document.node(child);
    if (parent === undefined || node === undefined || !isElementNode(node)) {
      return false;
    }
    const parentNode = document.node(parent);
    return (
      parentNode !== undefined &&
      isElementNode(parentNode) &&
      this.matches(parentNode) &&
      [parentNode.id + "-rect", parentNode.id + "-label"].includes(node.id)
    );
  }
}

export class BoxIntent extends CreateIntent {
  public constructor(
    id: string,
    public readonly x: LengthPercentage,
    public readonly y: LengthPercentage,
    public readonly width: LengthPercentage,
    public readonly height: LengthPercentage,
    public readonly label: string,
    public readonly fill: ReturnType<typeof optionalColor>,
    parent: NodeRef,
    parentNamed: boolean,
  ) {
    super(id, parent, parentNamed);
  }

  public build(): ReturnType<CreateIntent["build"]> {
    return new Group(new IdentityAttr(this.id), undefined, undefined, "box");
  }

  public override children(): readonly CreatedChild[] {
    const left = sumLengths(this.x, new Length(20));
    const baseline = sumLengths(this.y, new Length(35));
    if (left === null || baseline === null) {
      throw new ProviderParseError(
        "error: box label position uses incompatible length units",
      );
    }
    return [
      new CreatedChild(
        new Rect(
          this.x,
          this.y,
          this.width,
          this.height,
          new IdentityAttr(`${this.id}-rect`),
          new PaintAttr(this.fill),
          undefined,
        ),
      ),
      new CreatedChild(
        new TextWrapper(
          new TextCommon(left, baseline),
          new IdentityAttr(`${this.id}-label`),
          undefined,
          undefined,
        ),
        [new CreatedChild(new PlainTextNode(this.label))],
      ),
    ];
  }
}

export const BASIC_PROVIDERS: readonly ShapeProvider[] = [
  new RectProvider(),
  new CircleProvider(),
  new EllipseProvider(),
  new LineProvider(),
  new TextProvider(),
  new GroupProvider(),
  new PolygonProvider(),
];

export const BOX_PROVIDERS: readonly ShapeProvider[] = [new BoxProvider()];

