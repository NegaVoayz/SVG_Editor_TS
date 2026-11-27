import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { PluginHost, Session } from "../src/index.js";
import { basicPlugin } from "../src/plugins/basic/index.js";

describe("box read and structure invariants", () => {
  it("rejects a malformed box before replacing the current document", () => {
    const session = new Session();
    session.run("init; create rect keep 0 0 1 1");
    const before = session.document.node(session.document.find("keep") ?? -1);
    const path = join(
      mkdtempSync(join(tmpdir(), "svg-editor-ts-box-invalid-")),
      "invalid.svg",
    );
    writeFileSync(
      path,
      '<svg xmlns="http://www.w3.org/2000/svg"><g id="b" data-kind="box"><rect id="b-rect" width="10" height="10"/></g></svg>',
      "utf8",
    );

    const result = session.run(`read ${path}`);
    expect(result.ok).toBe(false);
    expect(result.output).toContain("composite b has no label child");
    expect(session.document.find("keep")).toBeDefined();
    expect(session.document.node(session.document.find("keep") ?? -1)).toBe(
      before,
    );
  });

  it("protects required box children from deletion, movement and grouping", () => {
    const session = new Session();
    session.run(
      'init; create g other; create box b 0 0 10 10 "L"',
    );
    expect(session.run("delete b-rect").output).toContain(
      "required composite child",
    );
    expect(session.run("addto other b-rect").output).toContain(
      "required composite child",
    );
    expect(session.run("group g b-label").output).toContain(
      "required composite child",
    );
    expect(session.document.find("b-rect")).toBeDefined();
    expect(session.document.find("b-label")).toBeDefined();
  });

  it("downgrades a marked box to an ordinary group when Box is absent", () => {
    const host = new PluginHost();
    host.install(basicPlugin);
    const session = new Session({ plugins: host });
    const path = join(
      mkdtempSync(join(tmpdir(), "svg-editor-ts-box-downgrade-")),
      "ordinary.svg",
    );
    writeFileSync(
      path,
      '<svg xmlns="http://www.w3.org/2000/svg"><g id="b" data-kind="box"><rect id="b-rect" width="10" height="10"/><text id="b-label"><tspan>L</tspan></text></g></svg>',
      "utf8",
    );

    const output = session.run(`read ${path}; tree`).output;
    expect(output).toContain("read");
    expect(output).toContain("g#b");
    expect(output).toContain("rect#b-rect");
    expect(output).toContain("text#b-label");
    expect(output).not.toContain("(box)");
  });
});
