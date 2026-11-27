import {
  mkdirSync,
  mkdtempSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { Session } from "../src/index.js";
import {
  DirectoryEntry,
  DirCommand,
  NodeDirectoryReader,
  type DirectoryReadResult,
  type DirectoryReader,
} from "../src/plugins/dir/index.js";

class FakeReader implements DirectoryReader {
  public constructor(
    private readonly result: DirectoryReadResult,
  ) {}

  public read(): DirectoryReadResult {
    return this.result;
  }
}

describe("dir plugin", () => {
  it("sorts directories before files and preserves hidden names", () => {
    const command = new DirCommand(
      new FakeReader({
        ok: true,
        path: "/work",
        entries: [
          new DirectoryEntry("z.txt", "file"),
          new DirectoryEntry("docs", "directory"),
          new DirectoryEntry(".env", "file"),
          new DirectoryEntry("assets", "directory"),
          new DirectoryEntry("broken", "other"),
        ],
      }),
      () => "/work",
    );
    expect(command.execute([])).toBe(
      "[DIR]  assets\n" +
        "[DIR]  docs\n" +
        "[FILE]  .env\n" +
        "[FILE]  z.txt\n" +
        "[OTHER]  broken",
    );
  });

  it("prints the empty and read-failure forms without throwing", () => {
    const empty = new DirCommand(
      new FakeReader({ ok: true, path: "/work", entries: [] }),
      () => "/work",
    );
    expect(empty.execute([])).toBe(
      "(empty directory)",
    );

    const denied = new DirCommand(
      new FakeReader({ ok: false, path: "/denied" }),
      () => "/denied",
    );
    expect(denied.execute([])).toBe(
      "error: cannot read directory: /denied",
    );
  });

  it("uses the real Node adapter and does not need or change a document", () => {
    const root = mkdtempSync(join(tmpdir(), "svg-editor-ts-dir-"));
    mkdirSync(join(root, "docs"));
    writeFileSync(join(root, "a.txt"), "a", "utf8");
    const session = new Session();
    const before = {
      hasDocument: session.document.hasDocument(),
      depth: session.document.depth(),
    };
    const command = new DirCommand(new NodeDirectoryReader(), () => root);
    expect(command.execute([])).toBe(
      "[DIR]  docs\n[FILE]  a.txt",
    );
    expect(session.document.hasDocument()).toBe(before.hasDocument);
    expect(session.document.depth()).toBe(before.depth);
  });

  it("is available before init and appears in help", () => {
    const session = new Session();
    const listing = session.run("dir");
    expect(listing.ok).toBe(true);
    expect(session.document.hasDocument()).toBe(false);
    expect(session.run("help").output).toContain(
      "dir                    list the current directory",
    );
  });
});
