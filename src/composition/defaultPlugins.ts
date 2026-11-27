import { PluginHost } from "../plugin/PluginHost.js";
import { basicPlugin } from "../plugins/basic/index.js";
import { boxPlugin } from "../plugins/box/index.js";

export function createDefaultPluginHost(): PluginHost {
  const host = new PluginHost();
  host.install(basicPlugin);
  host.install(boxPlugin);
  return host;
}
