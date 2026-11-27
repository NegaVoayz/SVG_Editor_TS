import { PluginHost } from "../plugin/PluginHost.js";
import { basicPlugin } from "../plugins/basic/index.js";
import { boxPlugin } from "../plugins/box/index.js";
import { dirPlugin } from "../plugins/dir/index.js";
import { statsPlugin } from "../plugins/stats/index.js";

export function createDefaultPluginHost(): PluginHost {
  const host = new PluginHost();
  host.install(basicPlugin);
  host.install(boxPlugin);
  host.install(statsPlugin);
  host.install(dirPlugin);
  return host;
}
