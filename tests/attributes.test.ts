import { describe, expect, it } from "vitest";

import {
  AttributeHandler,
  Group,
  ParsedPluginAttribute,
  PluginHost,
  Session,
  type AttributeApplyContext,
  type PluginDefinition,
} from "../src/index.js";
import { basicPlugin } from "../src/plugins/basic/index.js";
import { boxPlugin } from "../src/plugins/box/index.js";

class TestHandler extends AttributeHandler {
  public constructor(
    public readonly name: string,
    private readonly failAfterWrite = false,
  ) {
    super();
  }

  public handles(): boolean {
    return true;
  }

  public parse(_attribute: string, value: string): ParsedPluginAttribute {
    return new ParsedPluginAttribute(value, value);
  }

  public apply(context: AttributeApplyContext): null {
    context.edit.update(context.nodeId, new Group());
    if (this.failAfterWrite) {
      throw new Error("partial failure");
    }
    return null;
  }
}

function handlerPlugin(id: string, handler: AttributeHandler): PluginDefinition {
  return {
    id,
    contributes: {
      shapes: [],
      commands: [],
      decorators: [],
      attributes: [handler.name],
    },
    activate(context) {
      context.registerAttributeHandler(handler);
    },
  };
}

describe("attribute handler plugins", () => {
  it("keeps box fill and label edits as independent undo units", () => {
    const session = new Session();
    session.run('init; create box n 0 0 10 10 "before"');
    expect(session.run("set n fill red").ok).toBe(true);
    expect(session.run("set n label after").ok).toBe(true);
    expect(session.run("tree").output).toContain('text="after"');
    expect(session.run("undo").output).toContain('label restored: "before"');
    expect(session.run("redo").output).toContain('label updated: "after"');
  });

  it("rolls back every staged write when a handler throws", () => {
    const host = new PluginHost();
    host.install(basicPlugin);
    host.install(handlerPlugin("test.failure", new TestHandler("failure", true)));
    const session = new Session({ plugins: host });
    session.run("init; create rect r 0 0 1 1");
    const before = session.document.depth();
    const node = session.document.node(
      session.document.find("r") ?? -1,
    );
    expect(session.run("set r danger x").ok).toBe(false);
    expect(session.document.node(session.document.find("r") ?? -1)).toBe(node);
    expect(session.document.depth()).toBe(before);
  });

  it("refuses a command matched by multiple handlers", () => {
    const host = new PluginHost();
    host.install(basicPlugin);
    host.install(handlerPlugin("test.first", new TestHandler("first")));
    host.install(handlerPlugin("test.second", new TestHandler("second")));
    const session = new Session({ plugins: host });
    session.run("init; create rect r 0 0 1 1");
    expect(session.run("set r danger x").output).toContain(
      "handled by multiple plugins: first, second",
    );
  });

  it("keeps ordinary SVG attributes on the core fallback", () => {
    const host = new PluginHost();
    host.install(basicPlugin);
    host.install(boxPlugin);
    const session = new Session({ plugins: host });
    session.run("init; create rect r 0 0 1 1");
    expect(session.run("set r fill blue").ok).toBe(true);
    expect(session.run("set r label nope").output).toContain(
      "error: unknown attribute",
    );
  });
});
