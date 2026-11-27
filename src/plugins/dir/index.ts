import {
  readdirSync,
  statSync,
} from "node:fs";
import { join } from "node:path";

import {
  CommandPlugin,
  type PluginContext,
  type PluginDefinition,
} from "../../plugin/ExtensionPoints.js";

export type DirectoryEntryKind = "directory" | "file" | "other";

export class DirectoryEntry {
  public constructor(
    public readonly name: string,
    public readonly kind: DirectoryEntryKind,
  ) {}
}

export type DirectoryReadResult =
  | { readonly ok: true; readonly path: string; readonly entries: readonly DirectoryEntry[] }
  | { readonly ok: false; readonly path: string };

export interface DirectoryReader {
  read(path: string): DirectoryReadResult;
}

export class NodeDirectoryReader implements DirectoryReader {
  public read(path: string): DirectoryReadResult {
    try {
      const entries = readdirSync(path, { withFileTypes: true }).map((entry) => {
        let kind: DirectoryEntryKind = "other";
        if (entry.isDirectory()) {
          kind = "directory";
        } else if (entry.isFile()) {
          kind = "file";
        } else if (entry.isSymbolicLink()) {
          try {
            const target = statSync(join(path, entry.name));
            kind = target.isDirectory()
              ? "directory"
              : target.isFile()
                ? "file"
                : "other";
          } catch {
            kind = "other";
          }
        }
        return new DirectoryEntry(entry.name, kind);
      });
      return { ok: true, path, entries };
    } catch {
      return { ok: false, path };
    }
  }
}

export class DirCommand extends CommandPlugin {
  public readonly name = "dir";
  public readonly help =
    "  context  dir                    list the current directory";

  public constructor(
    private readonly reader: DirectoryReader = new NodeDirectoryReader(),
    private readonly cwd: () => string = () => process.cwd(),
  ) {
    super();
  }

  public execute(arguments_: readonly string[]): string {
    if (arguments_.length > 0) {
      throw new Error("error: dir takes no arguments");
    }
    const path = this.cwd();
    const listing = this.reader.read(path);
    if (!listing.ok) {
      return `error: cannot read directory: ${path}`;
    }
    if (listing.entries.length === 0) {
      return "(empty directory)";
    }
    const order: readonly DirectoryEntryKind[] = [
      "directory",
      "file",
      "other",
    ];
    return [...listing.entries]
      .sort((left, right) => {
        const byKind = order.indexOf(left.kind) - order.indexOf(right.kind);
        return byKind !== 0
          ? byKind
          : left.name < right.name
            ? -1
            : left.name > right.name
              ? 1
              : 0;
      })
      .map((entry) => {
        const marker =
          entry.kind === "directory"
            ? "[DIR]"
            : entry.kind === "file"
              ? "[FILE]"
              : "[OTHER]";
        return `${marker}  ${entry.name}`;
      })
      .join("\n");
  }
}

export class DirPlugin implements PluginDefinition {
  public readonly id = "@svg-editor-ts/plugin-dir";
  public readonly contributes = {
    shapes: [],
    commands: ["dir"],
    decorators: [],
    attributes: [],
  } as const;

  public activate(context: PluginContext): void {
    context.registerCommand(new DirCommand());
  }
}

export const dirPlugin = new DirPlugin();
export default dirPlugin;
