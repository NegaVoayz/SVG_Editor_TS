import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { Session } from "../src/index.js";

describe("tree decorators", () => {
  it("places box labels beside names and modified stars at row ends", () => {
    const session = new Session();
    const output = session.run(
      'init; create box n 0 0 10 10 "L"; tree',
    ).output;
    expect(output).toContain("g#n (box)");
    expect(output).toMatch(/rect#n-rect .* \*$/mu);
    expect(output).toMatch(/text#n-label .* \*$/mu);
  });

  it("uses row versions so save clears stars and undo restores them", () => {
    const session = new Session();
    session.run("init");
    const shape = session.run("create rect r 0 0 1 1");
    expect(shape.ok).toBe(true);
    expect(session.run("tree").output).toContain("rect#r");
    expect(session.run("tree").output).toContain("*");

    const path = join(
      mkdtempSync(join(tmpdir(), "svg-editor-ts-star-")),
      "saved.svg",
    );
    expect(session.run(`save ${path}`).ok).toBe(true);
    expect(session.run("tree").output).not.toContain("*");

    expect(session.run("set r fill red").ok).toBe(true);
    expect(session.run("tree").output).toContain("*");
    expect(session.run("undo").ok).toBe(true);
    expect(session.run("tree").output).not.toContain("*");
    expect(session.run("redo").ok).toBe(true);
    expect(session.run("tree").output).toContain("*");
  });

  it("does not propagate a leaf content change to its ancestors", () => {
    const session = new Session();
    session.run(
      'init; create g layer; create text t 0 0 "before" in layer',
    );
    const path = join(
      mkdtempSync(join(tmpdir(), "svg-editor-ts-star-parent-")),
      "saved.svg",
    );
    session.run(`save ${path}`);
    session.run('set t text "after"');
    const tree = session.run("tree").output;
    expect(tree).toMatch(/text#t .* \*$/mu);
    expect(tree).toMatch(/g#layer(?:\s{2,}.*)?$/mu);
    const layerLine = tree
      .split("\n")
      .find((line) => line.includes("g#layer"));
    expect(layerLine).not.toContain("*");
  });
});
