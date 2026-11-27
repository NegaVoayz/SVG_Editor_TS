import { Editor } from "../editor/Editor.js";
import { Document } from "../model/document/Document.js";
import { Planner } from "../planner/Planner.js";
import { createDefaultPluginHost } from "../composition/defaultPlugins.js";
import type { CommandPlugin } from "../plugin/ExtensionPoints.js";
import type { PluginHost } from "../plugin/PluginHost.js";
import type { Command } from "../protocol/cmd/Command.js";
import {
  Comment,
  Exit,
  Help,
  IntentParser,
  ParseError,
  type Request,
  Zoom,
} from "./Parser.js";
import { Rendering } from "./Rendering.js";
import { Tokenizer } from "./Tokenizer.js";

export const VERSION = "0.1";

export function usage(
  plugins: readonly CommandPlugin[] = [],
  shapes: readonly string[] = [],
): string {
  const lines = [
    "  view     tree [id]              the tree, the whole document by default",
    "           show <id>              one element's attributes and parent",
    "           history [n]            edits around HEAD, capped at 20 by default",
    "           canvas                 the document's size, which is the root's",
    "           zoom <factor>          display zoom only; document and history stay unchanged",
    "           help                   this list",
    "           exit | quit            leave the editor",
    "  change   create <kind> <id> [values] [in <gid>]",
    `             ${shapes.join(" | ")}`,
    "           delete <id>            the node and its descendants",
    "           move <id> <dx> <dy> [transform|params] [cascade|restrict]",
    "           scale <id> <factor> [transform|params] [cascade|restrict]",
    "           set <id> <attr> <value>   one attribute",
    "           group <newGid> <id> <id> ... | ungroup <gid> | addto <gid> <id>",
    "           front <id> | back <id>   the ends of the child order",
    "           canvas <w> [h]         a new size, and the history starts over",
    "           undo | redo            one edit back or forward",
    "           checkout <commit> [n]  move to a commit and show its timeline",
    "  context  init [w] [h]           a fresh document, 800x600 by default",
    "           read <file.svg>        read a document, naming what it left unnamed",
    "           save [file.svg]        write it, and the history starts over",
    "  a node is an SVG id; '/' or the reserved word 'svg' names the root",
    "  a line starting with '#' is a comment; quoted text accepts \\\" and \\\\",
  ];
  if (plugins.length > 0) {
    lines.push("  plugins");
    lines.push(...plugins.map((command) => command.help));
  }
  return lines.join("\n");
}

export interface SessionResult {
  readonly output: string;
  readonly ok: boolean;
  readonly exited: boolean;
}

export interface SessionOptions {
  readonly historyLimit?: number;
  readonly moveDefaultsToTransform?: boolean;
  readonly plugins?: PluginHost;
}

interface InstructionResult {
  readonly output: string;
  readonly ok: boolean;
  readonly exited: boolean;
}

export class Session {
  public readonly document = new Document();
  public readonly editor: Editor;
  public readonly planner: Planner;
  public readonly pluginHost: PluginHost;
  private readonly parser: IntentParser;
  private readonly rendering: Rendering;
  private readonly tokenizer = new Tokenizer();
  private zoomFactor = 1;

  public constructor(options: SessionOptions = {}) {
    const configured =
      options.historyLimit ??
      Number(process.env["SVG_EDITOR_HISTORY_LIMIT"] ?? "20");
    this.pluginHost = options.plugins ?? createDefaultPluginHost();
    const shapes = this.pluginHost.shapes;
    this.editor = new Editor(
      this.document,
      Number.isInteger(configured) && configured >= 0 ? configured : 20,
      shapes,
      this.pluginHost.registeredAttributeHandlers(),
    );
    this.planner = new Planner(
      this.document,
      this.editor,
      shapes.validators(),
    );
    this.parser = new IntentParser(
      shapes,
      options.moveDefaultsToTransform ??
        process.env["SVG_EDITOR_MOVE_DEFAULT"] !== "params",
    );
    this.rendering = new Rendering(this.pluginHost, this.document);
  }

  public zoom(): number {
    return this.zoomFactor;
  }

  public run(instructions: string): SessionResult {
    let output = "";
    let ok = true;
    let start = 0;
    for (;;) {
      const end = instructions.indexOf(";", start);
      const line =
        end < 0 ? instructions.slice(start) : instructions.slice(start, end);
      if (Tokenizer.startsComment(line)) {
        break;
      }
      const result = this.runInstruction(line);
      if (result.output !== "") {
        output += `${output === "" ? "" : "\n"}${result.output}`;
      }
      ok = result.ok && ok;
      if (result.exited) {
        return { output, ok, exited: true };
      }
      if (end < 0) {
        break;
      }
      start = end + 1;
    }
    return { output, ok, exited: false };
  }

  private runInstruction(line: string): InstructionResult {
    if (line.trim() === "") {
      return { output: "", ok: true, exited: false };
    }
    const words = this.tokenizer.tokenize(line);
    const pluginCommand = this.pluginHost.command(words);
    if (pluginCommand !== undefined) {
      try {
        return {
          output: pluginCommand.execute(
            words.slice(pluginCommand.name.split(" ").length),
            { document: this.document },
          ),
          ok: true,
          exited: false,
        };
      } catch (error: unknown) {
        return {
          output:
            error instanceof Error
              ? error.message
              : "error: plugin command failed",
          ok: false,
          exited: false,
        };
      }
    }
    const request: Request = this.parser.parse(line);
    if (request instanceof ParseError) {
      return {
        output: request.message.startsWith("error:")
          ? request.message
          : `error: ${request.message}`,
        ok: false,
        exited: false,
      };
    }
    if (request instanceof Help) {
      return {
        output: usage(
          this.pluginHost.commands(),
          this.pluginHost.shapes.kinds(),
        ),
        ok: true,
        exited: false,
      };
    }
    if (request instanceof Exit) {
      return { output: "", ok: true, exited: true };
    }
    if (request instanceof Comment) {
      return { output: "", ok: true, exited: false };
    }
    if (request instanceof Zoom) {
      this.zoomFactor = request.factor;
      return {
        output: `zoom ${String(request.factor)}x`,
        ok: true,
        exited: false,
      };
    }
    return this.runCommand(request);
  }

  private runCommand(command: Command): InstructionResult {
    try {
      const outcome = this.planner.execute(command);
      return {
        output: this.rendering.outcome(outcome),
        ok: outcome.ok(),
        exited: false,
      };
    } catch (error: unknown) {
      return {
        output: error instanceof Error ? error.message : "error: internal error",
        ok: false,
        exited: false,
      };
    }
  }
}

