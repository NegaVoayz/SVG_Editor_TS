#!/usr/bin/env node

import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";

import { Session, VERSION } from "../ui/Session.js";
import { loadPluginConfig } from "../plugin/PluginConfig.js";

async function pluginSession(args: readonly string[]): Promise<{
  session: Session;
  instructions: readonly string[];
  diagnostics: readonly string[];
}> {
  const configIndex = args.indexOf("--config");
  if (configIndex < 0) {
    return {
      session: new Session(),
      instructions: args,
      diagnostics: [],
    };
  }
  const configPath = args[configIndex + 1];
  if (configPath === undefined || configPath.startsWith("--")) {
    const loaded = await loadPluginConfig("");
    return {
      session: new Session({ plugins: loaded.host }),
      instructions: [],
      diagnostics: loaded.diagnostics,
    };
  }
  const loaded = await loadPluginConfig(configPath);
  return {
    session: new Session({ plugins: loaded.host }),
    instructions: args.filter(
      (_, index) => index !== configIndex && index !== configIndex + 1,
    ),
    diagnostics: loaded.diagnostics,
  };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const configured = await pluginSession(args);
  for (const diagnostic of configured.diagnostics) {
    stdout.write(`${diagnostic}\n`);
  }
  const session = configured.session;
  if (configured.instructions.length > 0) {
    const result = session.run(configured.instructions.join(" "));
    if (result.output !== "") {
      stdout.write(`${result.output}\n`);
    }
    process.exitCode = result.ok ? 0 : 1;
    return;
  }

  stdout.write(`svg-editor ${VERSION} — type 'help' for commands\n\n`);
  const terminal = createInterface({ input: stdin, output: stdout });
  try {
    stdout.write("svg> ");
    for await (const line of terminal) {
      const result = session.run(line);
      if (result.output !== "") {
        stdout.write(`${result.output}\n`);
      }
      if (result.exited) {
        return;
      }
      stdout.write("svg> ");
    }
  } finally {
    terminal.close();
  }
}

await main();

