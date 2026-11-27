import { describe, expect, it } from "vitest";

import { Session } from "../src/index.js";

describe("stats plugin", () => {
  it("counts leaves in first-seen order and containers separately", () => {
    const session = new Session();
    const result = session.run(
      'init; create g layer; create rect r 0 0 1 1 in layer; create circle c 0 0 1; create box b 0 0 10 10 "L"; stats',
    );
    expect(result.output).toContain(
      "rect: 2  circle: 1  text: 1  (total 4, containers 2)",
    );
    expect(result.ok).toBe(true);
  });

  it("handles an empty document without creating history", () => {
    const session = new Session();
    session.run("init");
    const before = session.document.depth();
    const output = session.run("stats").output;
    expect(output).toBe("(total 0, containers 0)");
    expect(session.document.depth()).toBe(before);
  });

  it("requires a document and appears in dynamic help", () => {
    const session = new Session();
    expect(session.run("stats").output).toBe(
      "error: no document. use 'init' or 'read' first",
    );
    expect(session.run("help").output).toContain(
      "stats                  count elements by kind",
    );
  });
});
