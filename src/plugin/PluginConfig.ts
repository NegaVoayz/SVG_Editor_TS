import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { createDefaultPluginHost } from "../composition/defaultPlugins.js";
import {
  emptyContributions,
  type PluginContributions,
  type PluginDefinition,
  type PluginOptions,
} from "./ExtensionPoints.js";
import { PluginHost } from "./PluginHost.js";

interface ConfigEntry {
  readonly module: string;
  readonly enabled: boolean;
  readonly options: PluginOptions;
}

export interface PluginConfigResult {
  readonly host: PluginHost;
  readonly diagnostics: readonly string[];
  readonly usedDefault: boolean;
}

export interface PluginConfigLoaderOptions {
  readonly importModule?: (specifier: string) => Promise<unknown>;
}

function stringArray(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((item) => typeof item === "string")
    ? value
    : null;
}

function contributions(value: unknown): PluginContributions | null {
  if (value === null || typeof value !== "object") {
    return null;
  }
  const record = value as Record<string, unknown>;
  const shapes = record["shapes"] === undefined ? [] : stringArray(record["shapes"]);
  const commands =
    record["commands"] === undefined ? [] : stringArray(record["commands"]);
  const decorators =
    record["decorators"] === undefined
      ? []
      : stringArray(record["decorators"]);
  const attributes =
    record["attributes"] === undefined
      ? []
      : stringArray(record["attributes"]);
  return shapes === null ||
    commands === null ||
    decorators === null ||
    attributes === null
    ? null
    : { shapes, commands, decorators, attributes };
}

function entries(value: unknown): ConfigEntry[] | null {
  if (value === null || typeof value !== "object") {
    return null;
  }
  const plugins = (value as Record<string, unknown>)["plugins"];
  if (!Array.isArray(plugins)) {
    return null;
  }
  const result: ConfigEntry[] = [];
  for (const item of plugins) {
    if (item === null || typeof item !== "object") {
      return null;
    }
    const record = item as Record<string, unknown>;
    if (typeof record["module"] !== "string" || record["module"] === "") {
      return null;
    }
    if (
      record["enabled"] !== undefined &&
      typeof record["enabled"] !== "boolean"
    ) {
      return null;
    }
    if (
      record["options"] !== undefined &&
      (record["options"] === null ||
        typeof record["options"] !== "object" ||
        Array.isArray(record["options"]))
    ) {
      return null;
    }
    result.push({
      module: record["module"],
      enabled: record["enabled"] !== false,
      options:
        record["options"] === undefined
          ? {}
          : (record["options"] as PluginOptions),
    });
  }
  return result;
}

function moduleUrl(configPath: string, moduleName: string): string {
  if (
    moduleName.startsWith(".") ||
    isAbsolute(moduleName)
  ) {
    return pathToFileURL(resolve(dirname(configPath), moduleName)).href;
  }
  return import.meta.resolve(
    moduleName,
    pathToFileURL(configPath).href,
  );
}

function packageContributions(moduleUrlValue: string): PluginContributions | null {
  let current = dirname(fileURLToPath(moduleUrlValue));
  for (;;) {
    const manifest = resolve(current, "package.json");
    if (existsSync(manifest)) {
      try {
        const parsed = JSON.parse(readFileSync(manifest, "utf8")) as unknown;
        if (parsed === null || typeof parsed !== "object") {
          return null;
        }
        return contributions(
          (parsed as Record<string, unknown>)["contributes"] ??
            emptyContributions(),
        );
      } catch {
        return null;
      }
    }
    const parent = dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

function definition(value: unknown, declared: PluginContributions): PluginDefinition | null {
  if (value === null || typeof value !== "object") {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record["id"] !== "string" ||
    typeof record["activate"] !== "function"
  ) {
    return null;
  }
  return {
    id: record["id"],
    contributes: declared,
    activate: record["activate"] as PluginDefinition["activate"],
  };
}

export async function loadPluginConfig(
  configPath: string,
  options: PluginConfigLoaderOptions = {},
): Promise<PluginConfigResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(configPath, "utf8")) as unknown;
  } catch {
    return {
      host: createDefaultPluginHost(),
      diagnostics: ["error: invalid plugin config"],
      usedDefault: true,
    };
  }
  const configEntries = entries(parsed);
  if (configEntries === null) {
    return {
      host: createDefaultPluginHost(),
      diagnostics: ["error: invalid plugin config"],
      usedDefault: true,
    };
  }

  const host = new PluginHost();
  const diagnostics: string[] = [];
  const importModule =
    options.importModule ??
    (async (specifier: string): Promise<unknown> => import(specifier));
  for (const entry of configEntries) {
    if (!entry.enabled) {
      continue;
    }
    let resolved: string;
    try {
      resolved = moduleUrl(configPath, entry.module);
    } catch {
      diagnostics.push(`error: plugin not found: ${entry.module}`);
      continue;
    }
    if (
      resolved.startsWith("file:") &&
      !existsSync(fileURLToPath(resolved))
    ) {
      diagnostics.push(`error: plugin not found: ${entry.module}`);
      continue;
    }
    let loaded: unknown;
    try {
      loaded = await importModule(resolved);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      diagnostics.push(
        `error: plugin failed to activate: ${entry.module} (${reason})`,
      );
      continue;
    }
    if (loaded === null || typeof loaded !== "object" || !("default" in loaded)) {
      diagnostics.push(
        `error: plugin has no default export: ${entry.module}`,
      );
      continue;
    }
    const declared = packageContributions(resolved);
    if (declared === null) {
      diagnostics.push(
        `error: plugin failed to activate: ${entry.module} (invalid package manifest)`,
      );
      continue;
    }
    const plugin = definition(loaded.default, declared);
    if (plugin === null) {
      diagnostics.push(
        `error: plugin has no default export: ${entry.module}`,
      );
      continue;
    }
    try {
      host.install(plugin, entry.options);
    } catch (error: unknown) {
      diagnostics.push(
        error instanceof Error ? error.message : String(error),
      );
    }
  }
  return { host, diagnostics, usedDefault: false };
}
